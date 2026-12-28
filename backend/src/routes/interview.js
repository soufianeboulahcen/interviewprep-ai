import { Router } from "express";
import { sessionStore } from "../services/store.js";
import { evaluateAnswer } from "../services/evaluation.js";
import { buildReport, buildBilan, buildMarkdownReport, summarizeSession } from "../services/report.js";
import { streamReportPdf } from "../services/reportPdf.js";
import { generateNextQuestion, evaluateAnswerWithLlm, evaluateMatchWithLlm, generateHint, generateIdealExamples } from "../services/llmInterview.js";
import { isLlmConfigured } from "../services/chatProvider.js";
import { SUPPORTED_LANGUES, normalizeLangue } from "../services/promptGuard.js";
import { HttpError } from "../utils/httpError.js";

export const interviewRouter = Router();

const NIVEAUX = ["Junior", "Confirmé", "Senior"];
const TYPES = ["Technique", "RH", "Mixte"];

function getOr404(id) {
  const s = sessionStore.get(id);
  if (!s) throw new HttpError(404, `Session d’entretien introuvable : ${id}`);
  return s;
}
const withSummary = (s) => ({ ...s, summary: summarizeSession(s) });
const publicListItem = (s) => ({
  id: s.id, status: s.status, statut: s.statut || (s.status === "completed" ? "TERMINEE" : "EN_COURS"),
  createdAt: s.createdAt, finishedAt: s.finishedAt || null,
  questionCount: s.questions.length, answeredCount: (s.answers || []).length,
  skippedCount: (s.skippedQuestions || []).length,
  title: s.jobAnalysis?.title || s.poste || null, company: s.jobAnalysis?.company || null,
  poste: s.poste || s.jobAnalysis?.title || null,
  niveau: s.niveau || s.config?.niveau || null,
  typeEntretien: s.typeEntretien || s.config?.typeEntretien || null,
  nbQuestionsMax: s.nbQuestionsMax ?? s.config?.nbQuestions ?? s.questions.length,
  langue: s.langue || s.config?.langue || "fr",
  progression: s.progression ?? 0,
  summary: summarizeSession(s),
});

/** Normalise/valide la configuration (niveau, type, nb de questions, options IA).
 *  Défaut produit : 5 questions dès qu'une configuration est envoyée sans
 *  nbQuestions (le formulaire UI envoie toujours la config). Sans config
 *  du tout (clients API hérités), on conserve toutes les questions fournies. */
function normalizeConfig(raw, questionsLength) {
  const hasConfig = raw && typeof raw === "object" && !Array.isArray(raw);
  const c = hasConfig ? raw : {};
  const langueRaw = c.langue || c.language || null;
  if (langueRaw !== null && !SUPPORTED_LANGUES.includes(langueRaw)) throw new HttpError(400, `Langue invalide : choisissez parmi ${SUPPORTED_LANGUES.join(", ")}.`);
  const langue = langueRaw || (hasConfig ? "fr" : "fr");
  const niveau = c.niveau || c.level || null;
  const typeEntretien = c.typeEntretien || c.type || null;
  const nbRaw = c.nbQuestions ?? c.nbQuestionsMax ?? null;
  if (niveau !== null && !NIVEAUX.includes(niveau)) throw new HttpError(400, `Niveau invalide : choisissez parmi ${NIVEAUX.join(", ")}.`);
  if (typeEntretien !== null && !TYPES.includes(typeEntretien)) throw new HttpError(400, `Type d’entretien invalide : choisissez parmi ${TYPES.join(", ")}.`);
  let nbQuestions = null;
  if (nbRaw !== null && nbRaw !== undefined && nbRaw !== "") {
    nbQuestions = Number(nbRaw);
    if (!Number.isInteger(nbQuestions) || nbQuestions < 1 || nbQuestions > 60) {
      throw new HttpError(400, "Nombre de questions invalide (entier entre 1 et 60).");
    }
  }
  const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return {
    langue,
    niveau,
    typeEntretien,
    nbQuestions: nbQuestions ?? (hasConfig ? 5 : null),
    poste: str(c.poste, 200),
    fichePoste: str(c.fichePoste || c.description, 12000),
    profilResume: str(c.profilResume, 2000),
    cvText: str(c.cvText, 8000),
    useLlm: c.useLlm === true,
    dynamicLlm: c.dynamicLlm === true,
  };
}

async function maybeEvaluate(question, answer, session) {
  const cfg = session.config || {};
  if (cfg.useLlm && isLlmConfigured()) {
    // Erreurs provider / JSON invalide : propagées telles quelles (502 claire,
    // réessayable côté UI sans perte du brouillon — rien n’est sauvegardé).
    return evaluateAnswerWithLlm(question, answer, { session, langue: session.langue || cfg.langue || "fr" });
  }
  const ev = evaluateAnswer(question, answer, { jobAnalysis: session.jobAnalysis || {}, matching: session.matching || {} });
  return { ...ev, source: cfg.useLlm ? "deterministic-fallback" : "deterministic" };
}

function finalizeSession(id, { partial = false } = {}) {
  const updated = sessionStore.update(id, (s) => {
    s.status = "completed";
    s.finishedAt = new Date().toISOString();
    return s;
  });
  if (!updated) throw new HttpError(404, `Session d’entretien introuvable : ${id}`);
  const bilan = buildBilan(updated);
  sessionStore.saveBilan(id, bilan);
  return { session: updated, bilan };
}

/** POST /api/interview/sessions { questions, jobAnalysis?, matching?, config? }
 *  Avec useLlm + provider configuré : score d'adéquation CV/Poste évalué par le LLM
 *  dès la création (en parallèle de la 1re question). Tout échec LLM retombe sur
 *  le matching déterministe déjà fourni — la création ne bloque jamais. */
interviewRouter.post("/sessions", async (req, res, next) => {
  try {
    const { questions, jobAnalysis, matching } = req.body ?? {};
    if (jobAnalysis !== undefined && (typeof jobAnalysis !== "object" || jobAnalysis === null || Array.isArray(jobAnalysis))) throw new HttpError(400, "jobAnalysis doit être un objet.");
    if (matching !== undefined && (typeof matching !== "object" || matching === null || Array.isArray(matching))) throw new HttpError(400, "matching doit être un objet.");
    if (!Array.isArray(questions) || !questions.length) throw new HttpError(400, "questions est requis (liste non vide générée par l’analyse).");
    if (questions.length > 60) throw new HttpError(400, "60 questions maximum par session.");
    const bad = questions.findIndex((q) => typeof q?.question !== "string" || !q.question.trim() || typeof q?.category !== "string");
    if (bad !== -1) throw new HttpError(400, `La question n°${bad + 1} doit avoir un texte non vide et une catégorie.`);
    const config = normalizeConfig(req.body?.config, questions.length);
    // ACL : un poste peut aussi venir du corps racine (compat formulaires).
    if (!config.poste && typeof req.body?.poste === "string") config.poste = req.body.poste.trim().slice(0, 200);
    const selected = config.nbQuestions ? questions.slice(0, config.nbQuestions) : questions;
    const session = {
      id: sessionStore.newId(),
      status: "in_progress",
      statut: "EN_COURS",
      createdAt: new Date().toISOString(),
      finishedAt: null,
      restartCount: 0,
      questions: selected.map((q, i) => ({
        id: q.id || `q${i + 1}`, category: q.category, question: q.question.trim(),
        rationale: q.rationale || "", evidence: q.evidence || {},
        source: q.source || "deterministic", isFollowUp: q.isFollowUp === true,
      })),
      jobAnalysis: jobAnalysis || null,
      matching: matching || null,
      answers: [],
      skippedQuestions: [],
      config,
      poste: config.poste || jobAnalysis?.title || null,
      fichePoste: config.fichePoste || null,
      langue: config.langue,
      niveau: config.niveau,
      typeEntretien: config.typeEntretien,
      nbQuestionsMax: config.nbQuestions || selected.length,
    };
    if (config.useLlm && isLlmConfigured() && (config.cvText || config.fichePoste)) {
      try {
        session.matchScore = await evaluateMatchWithLlm({ session, langue: config.langue });
      } catch { session.matchScore = null; /* repli : matching déterministe de la session */ }
    }
    sessionStore.create(session);
    res.status(201).json(withSummary({ ...session, progression: 0 }));
  } catch (e) { next(e); }
});

/** GET /api/interview/sessions — historique (reprendre une session EN_COURS sans perte). */
interviewRouter.get("/sessions", (req, res) => {
  res.json({ sessions: sessionStore.list().map(publicListItem) });
});

/** GET /api/interview/sessions/:id */
interviewRouter.get("/sessions/:id", (req, res, next) => {
  try { res.json(withSummary(getOr404(req.params.id))); } catch (e) { next(e); }
});

/** POST /api/interview/sessions/purge-demo — supprime les sessions de démonstration/test
 *  en double (entreprise « (demo) », seeds demo-seed-*). Les vraies sessions sont conservées. */
interviewRouter.post("/sessions/purge-demo", (req, res, next) => {
  try {
    const isDemo = (s) =>
      String(s.id || "").startsWith("demo-seed") ||
      String(s.jobAnalysis?.company || s.company || "").includes("(demo)") ||
      String(s.poste || s.jobAnalysis?.title || "").includes("(demo)");
    const victims = sessionStore.list().filter(isDemo);
    for (const v of victims) sessionStore.remove(v.id); // cascade SQLite
    res.json({ deleted: victims.length, ids: victims.map((v) => v.id) });
  } catch (e) { next(e); }
});

/** DELETE /api/interview/sessions/:id — cascade SQLite (échanges + bilan). */
interviewRouter.delete("/sessions/:id", (req, res, next) => {
  try {
    if (!sessionStore.remove(req.params.id)) throw new HttpError(404, `Session d’entretien introuvable : ${req.params.id}`);
    res.json({ deleted: true, id: req.params.id });
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/answers { questionId, answer } — feedback immédiat. */
interviewRouter.post("/sessions/:id/answers", async (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const { questionId, answer } = req.body ?? {};
    if (typeof answer !== "string" || !answer.trim()) throw new HttpError(400, "La réponse est requise (texte non vide).");
    if (answer.length > 10000) throw new HttpError(400, "Réponse trop longue (10 000 caractères maximum).");
    const question = session.questions.find((q) => q.id === questionId);
    if (!question) throw new HttpError(404, `Question introuvable dans cette session : ${questionId}`);
    const evaluation = await maybeEvaluate(question, answer, session);
    const updated = sessionStore.update(session.id, (s) => {
      const existing = (s.answers || []).find((a) => a.questionId === questionId);
      s.answers = (s.answers || []).filter((a) => a.questionId !== questionId);
      s.answers.push({
        questionId,
        answer: answer.trim(),
        evaluation,
        followUp: evaluation.followUp ? { question: evaluation.followUp, relance: true } : null,
        followUpAnswer: existing?.followUpAnswer || null,
        followUpEvaluation: existing?.followUpEvaluation || null,
        answeredAt: new Date().toISOString(),
      });
      s.skippedQuestions = (s.skippedQuestions || []).filter((id) => id !== questionId);
      if (s.status === "completed") s.status = "in_progress"; // une modification rouvre la session
      return s;
    });
    res.json(withSummary(updated));
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/followup-answers { questionId, answer } */
interviewRouter.post("/sessions/:id/followup-answers", async (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const { questionId, answer } = req.body ?? {};
    if (typeof answer !== "string" || !answer.trim()) throw new HttpError(400, "La réponse à la relance est requise (texte non vide).");
    const record = (session.answers || []).find((a) => a.questionId === questionId);
    if (!record?.followUp) throw new HttpError(409, "Aucune relance en attente pour cette question (répondez d’abord à la question principale).");
    const pseudoQ = { ...session.questions.find((q) => q.id === questionId), question: record.followUp.question };
    const evaluation = await maybeEvaluate(pseudoQ, answer, session);
    const updated = sessionStore.update(session.id, (s) => {
      const rec = s.answers.find((a) => a.questionId === questionId);
      rec.followUpAnswer = answer.trim();
      rec.followUpEvaluation = evaluation;
      return s;
    });
    res.json(withSummary(updated));
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/skip { questionId? } — passer la question. */
interviewRouter.post("/sessions/:id/skip", (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const done = new Set([...(session.answers || []).map((a) => a.questionId), ...(session.skippedQuestions || [])]);
    const targetId = typeof req.body?.questionId === "string" && req.body.questionId
      ? req.body.questionId
      : session.questions.find((q) => !done.has(q.id))?.id;
    if (!targetId) throw new HttpError(409, "Aucune question à passer (toutes sont déjà répondues ou passées).");
    if ((session.answers || []).some((a) => a.questionId === targetId)) throw new HttpError(400, "Cette question a déjà une réponse : elle ne peut pas être passée.");
    if ((session.skippedQuestions || []).includes(targetId)) throw new HttpError(409, "Cette question a déjà été passée.");
    const updated = sessionStore.update(session.id, (s) => {
      s.skippedQuestions = [...new Set([...(s.skippedQuestions || []), targetId])];
      return s;
    });
    const restants = updated.questions.filter((q) => !updated.answers.some((a) => a.questionId === q.id) && !updated.skippedQuestions.includes(q.id));
    res.json({ ...withSummary(updated), nextQuestionId: restants[0]?.id || null });
  } catch (e) { next(e); }
});

/**
 * POST /api/interview/sessions/:id/next-question { questionId?, cvText?, fichePoste? }
 * Génère via LLM la question suivante (ou une relance si la réponse du candidat
 * est courte/imprécise). Avec questionId : remplace la question courante non
 * répondue dans son emplacement. Sans : ajoute une question si le plafond
 * (nbQuestionsMax) n’est pas atteint. JSON LLM validé côté serveur ;
 * en cas d’échec → 502 claire, session inchangée (réessai sans perte).
 */
interviewRouter.post("/sessions/:id/next-question", async (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    if (!isLlmConfigured()) {
      throw new HttpError(503, "Le fournisseur IA n’est pas configuré côté serveur (GROQ_API_KEY manquante dans backend/.env).", ["llm_not_configured"]);
    }
    const cvText = typeof req.body?.cvText === "string" ? req.body.cvText.slice(0, 8000) : undefined;
    const fichePoste = typeof req.body?.fichePoste === "string" ? req.body.fichePoste.slice(0, 12000) : undefined;
    const langueBody = typeof req.body?.langue === "string" ? req.body.langue : null;
    if (langueBody !== null && !SUPPORTED_LANGUES.includes(langueBody)) throw new HttpError(400, `Langue invalide : choisissez parmi ${SUPPORTED_LANGUES.join(", ")}.`);
    const generated = await generateNextQuestion({ session, cvText, fichePoste, langue: langueBody || session.langue || "fr" });
    const replaceId = typeof req.body?.questionId === "string" && req.body.questionId ? req.body.questionId : null;
    let resultId = null;
    const updated = sessionStore.update(session.id, (s) => {
      if (replaceId) {
        const idx = s.questions.findIndex((q) => q.id === replaceId);
        if (idx === -1) throw new HttpError(404, `Question introuvable dans cette session : ${replaceId}`);
        if ((s.answers || []).some((a) => a.questionId === replaceId)) throw new HttpError(409, "Cette question a déjà une réponse : impossible de la remplacer par une question IA.");
        s.questions[idx] = { ...s.questions[idx], ...generated, id: replaceId, evidence: s.questions[idx].evidence || {} };
        resultId = replaceId;
      } else {
        const max = s.nbQuestionsMax ?? s.config?.nbQuestions ?? null;
        if (max !== null && s.questions.length >= max) throw new HttpError(409, `Nombre maximum de questions atteint (${max}). Augmentez le nombre de questions ou remplacez la question courante.`);
        if (s.questions.length >= 60) throw new HttpError(409, "Limite de 60 questions par session atteinte.");
        resultId = `q${s.questions.length + 1}-llm`;
        s.questions.push({ id: resultId, evidence: {}, ...generated });
      }
      return s;
    });
    res.json({ ...withSummary(updated), generatedQuestionId: resultId });
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/finish — termine + enregistre le bilan. */
interviewRouter.post("/sessions/:id/finish", (req, res, next) => {
  try {
    const { session, bilan } = finalizeSession(req.params.id);
    res.json({ ...withSummary(session), bilan });
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/stop — arrêt anticipé → bilan partiel. */
interviewRouter.post("/sessions/:id/stop", (req, res, next) => {
  try {
    const { session, bilan } = finalizeSession(req.params.id, { partial: true });
    res.json({ ...withSummary(session), bilan });
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/restart */
interviewRouter.post("/sessions/:id/restart", (req, res, next) => {
  try {
    const updated = sessionStore.update(req.params.id, (s) => {
      s.answers = [];
      s.skippedQuestions = [];
      s.status = "in_progress";
      s.finishedAt = null;
      s.restartCount = (s.restartCount || 0) + 1;
      return s;
    });
    if (!updated) throw new HttpError(404, `Session d’entretien introuvable : ${req.params.id}`);
    res.json(withSummary(updated));
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/indice { questionId?, draft?, langue? }
 *  Coup de pouce IA : 2-3 pistes de structure, jamais la réponse complète.
 *  Anti-injection : CV/fiche encapsulés dans <candidat_data> (promptGuard).
 *  JSON LLM validé ; échec -> 502 réessayable, session inchangée. */
interviewRouter.post("/sessions/:id/indice", async (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    if (!isLlmConfigured()) {
      throw new HttpError(503, "Le fournisseur IA n’est pas configuré côté serveur (GROQ_API_KEY manquante dans backend/.env).", ["llm_not_configured"]);
    }
    const langueBody = typeof req.body?.langue === "string" ? req.body.langue : null;
    if (langueBody !== null && !SUPPORTED_LANGUES.includes(langueBody)) throw new HttpError(400, `Langue invalide : choisissez parmi ${SUPPORTED_LANGUES.join(", ")}.`);
    const done = new Set((session.answers || []).map((a) => a.questionId));
    const questionId = typeof req.body?.questionId === "string" && req.body.questionId
      ? req.body.questionId
      : (session.questions.find((q) => !done.has(q.id)) || session.questions[0])?.id;
    const question = session.questions.find((q) => q.id === questionId);
    if (!question) throw new HttpError(404, `Question introuvable dans cette session : ${questionId}`);
    const draft = typeof req.body?.draft === "string" ? req.body.draft.slice(0, 1500) : "";
    const indice = await generateHint({ session, question, draft, langue: langueBody || session.langue || "fr" });
    res.json({ indice, questionId: question.id, langue: indice.langue });
  } catch (e) { next(e); }
});

/** POST /api/interview/sessions/:id/bilan { langue? }
 *  (Re)génère le bilan + les exemples de réponses idéales personnalisées.
 *  LLM si configuré (JSON validé, 502 réessayable sinon), sinon exemples
 *  déterministes ancrés dans les preuves du CV. Persiste en bilans. */
interviewRouter.post("/sessions/:id/bilan", async (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const langueBody = typeof req.body?.langue === "string" ? req.body.langue : null;
    if (langueBody !== null && !SUPPORTED_LANGUES.includes(langueBody)) throw new HttpError(400, `Langue invalide : choisissez parmi ${SUPPORTED_LANGUES.join(", ")}.`);
    const langue = langueBody || session.langue || "fr";
    const bilan = buildBilan(session);
    const cfg = session.config || {};
    if (cfg.useLlm && isLlmConfigured()) {
      const gen = await generateIdealExamples({ session, langue }); // 502 si JSON invalide : rien n'est écrasé
      bilan.idealExamples = gen.exemples;
    }
    const saved = sessionStore.saveBilan(session.id, bilan);
    res.json({ bilan: saved, langue });
  } catch (e) { next(e); }
});

/** GET /api/interview/sessions/:id/bilan — bilan 3 blocs (points forts / axes / recommandations) + date. */
interviewRouter.get("/sessions/:id/bilan", (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    let bilan = sessionStore.getBilan(session.id);
    if (!bilan) bilan = sessionStore.saveBilan(session.id, buildBilan(session));
    res.json({ bilan, langue: session.langue || "fr" });
  } catch (e) { next(e); }
});

/** GET /api/interview/sessions/:id/report (JSON) */
interviewRouter.get("/sessions/:id/report", (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const report = buildReport(session);
    const stored = sessionStore.getBilan(session.id);
    if (stored) {
      const byId = {};
      for (const e of stored.idealExamples || []) if (e?.questionId) byId[e.questionId] = e.exemple;
      if (Object.keys(byId).length) {
        report.bilan.idealExamples = byId;
        for (const entry of report.interview) {
          if (byId[entry.question.id]) entry.idealExample = byId[entry.question.id];
        }
      }
    }
    res.json(report);
  } catch (e) { next(e); }
});

/** GET /api/interview/sessions/:id/report.md — bilan exportable en Markdown. */
interviewRouter.get("/sessions/:id/report.md", (req, res, next) => {
  try {
    const session = getOr404(req.params.id);
    const md = buildMarkdownReport(session, sessionStore.getBilan(session.id) || buildBilan(session), session.langue || "fr");
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="bilan-entretien-${session.id.slice(0, 8)}.md"`);
    res.send(md);
  } catch (e) { next(e); }
});

/** GET /api/interview/sessions/:id/report.pdf (téléchargement) */
interviewRouter.get("/sessions/:id/report.pdf", async (req, res, next) => {
  try { await streamReportPdf(res, getOr404(req.params.id)); } catch (e) { next(e); }
});
