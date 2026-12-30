// Persistance SQLite (node:sqlite natif, aucune dépendance externe).
// Schéma imposé par le cahier des charges :
//   sessions(id, poste, fiche_poste, profil_resume, niveau, type_entretien,
//            nb_questions_max, progression, statut, created_at)
//   echanges(id, session_id FK ON DELETE CASCADE, numero, question, reponse,
//            est_passee, feedback, score, created_at)
//   bilans(id, session_id FK ON DELETE CASCADE, points_forts,
//          axes_amelioration, recommandations, created_at)
// Les colonnes *_json / extra_json / finished_at sont des colonnes de
// compatibilité : elles conservent les objets existants (questions déjà
// générées, jobAnalysis, matching, config) pour ne rien casser côté API/UI.
// L'interface publique (list/get/create/update/newId + remove/bilan) est
// identique à l'ancien store JSON ; au premier démarrage, un éventuel
// backend/data/sessions.json est migré automatiquement (une seule fois).
// INTERVIEW_DATA_DIR permet aux tests d'isoler la base dans un dossier tmp.

import { DatabaseSync } from "node:sqlite";
import { accessSync, constants, existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));

// Résout un chemin relatif par rapport au cwd (racine backend/ en prod Render/Docker,
// jamais par rapport à un chemin absolu codé en dur).
function resolvePath(p) {
  return isAbsolute(p) ? p : resolve(process.cwd(), p);
}

const DATA_DIR = resolvePath(process.env.INTERVIEW_DATA_DIR || join(here, "..", "..", "data"));
let DB_FILE = resolvePath(process.env.SESSION_DB_PATH || join(DATA_DIR, "sessions.sqlite"));

// Le dossier parent exact du fichier SQLite doit exister avant DatabaseSync,
// sinon ERR_SQLITE_ERROR (errcode 14) notamment sur Render/Docker.
try {
  mkdirSync(dirname(DB_FILE), { recursive: true });
  accessSync(dirname(DB_FILE), constants.W_OK);
} catch {
  DB_FILE = "/tmp/sessions.sqlite";
  mkdirSync(dirname(DB_FILE), { recursive: true });
  console.warn(`[store] dossier SQLite non inscriptible, fallback sur ${DB_FILE}`);
}

let db;
try {
  db = new DatabaseSync(DB_FILE);
} catch (err) {
  // Dernier recours (Render/Docker en lecture seule, volume absent...) :
  // bascule sur /tmp pour que le serveur démarre toujours.
  const fallback = "/tmp/sessions.sqlite";
  console.warn(`[store] ouverture SQLite échouée (${err.message}), fallback sur ${fallback}`);
  DB_FILE = fallback;
  mkdirSync(dirname(DB_FILE), { recursive: true });
  db = new DatabaseSync(DB_FILE);
}
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  poste TEXT,
  fiche_poste TEXT,
  profil_resume TEXT,
  niveau TEXT,
  type_entretien TEXT,
  nb_questions_max INTEGER,
  langue TEXT DEFAULT 'fr',
  progression INTEGER NOT NULL DEFAULT 0,
  statut TEXT NOT NULL DEFAULT 'EN_COURS',
  created_at TEXT NOT NULL,
  finished_at TEXT,
  questions_json TEXT NOT NULL DEFAULT '[]',
  job_analysis_json TEXT,
  matching_json TEXT,
  extra_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS echanges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL,
  question TEXT NOT NULL,
  reponse TEXT,
  est_passee INTEGER NOT NULL DEFAULT 0,
  feedback TEXT,
  score INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, numero)
);
CREATE TABLE IF NOT EXISTS bilans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  points_forts TEXT,
  axes_amelioration TEXT,
  recommandations TEXT,
  ideal_examples TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_echanges_session ON echanges(session_id);
CREATE INDEX IF NOT EXISTS idx_bilans_session ON bilans(session_id);
`);

// Migration douce : base existante sans colonne langue -> ajout sans perte.
{
  const cols = db.prepare("PRAGMA table_info(sessions)").all().map((r) => r.name);
  if (!cols.includes("langue")) db.exec("ALTER TABLE sessions ADD COLUMN langue TEXT DEFAULT 'fr'");
  const bcols = db.prepare("PRAGMA table_info(bilans)").all().map((r) => r.name);
  if (!bcols.includes("ideal_examples")) db.exec("ALTER TABLE bilans ADD COLUMN ideal_examples TEXT DEFAULT '[]'");
}

const STATUT_TO_STATUS = { EN_COURS: "in_progress", TERMINEE: "completed" };
const STATUS_TO_STATUT = { in_progress: "EN_COURS", completed: "TERMINEE" };
const parseJson = (v, fallback) => { try { return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
const progressionOf = (s) => (s.questions?.length ? Math.round(((s.answers || []).length / s.questions.length) * 100) : 0);

function rowToSession(row) {
  const extra = parseJson(row.extra_json, {});
  const questions = parseJson(row.questions_json, []);
  const answers = [];
  for (const e of db.prepare("SELECT * FROM echanges WHERE session_id = ? ORDER BY numero").all(row.id)) {
    const fb = parseJson(e.feedback, {});
    if (e.reponse) {
      answers.push({
        questionId: questions[e.numero - 1]?.id || `q${e.numero}`,
        answer: e.reponse,
        evaluation: fb.evaluation || null,
        followUp: fb.followUp || null,
        followUpAnswer: fb.followUpAnswer || null,
        followUpEvaluation: fb.followUpEvaluation || null,
        answeredAt: e.created_at,
      });
    }
  }
  const session = {
    id: row.id,
    status: STATUT_TO_STATUS[row.statut] || "in_progress",
    statut: row.statut,
    createdAt: row.created_at,
    finishedAt: row.finished_at || null,
    restartCount: extra.restartCount || 0,
    questions,
    jobAnalysis: parseJson(row.job_analysis_json, null),
    matching: parseJson(row.matching_json, null),
    answers,
    skippedQuestions: extra.skippedQuestions || [],
    matchScore: extra.matchScore || null,
    config: extra.config || {},
    poste: row.poste || null,
    fichePoste: row.fiche_poste || null,
    profilResume: row.profil_resume || null,
    niveau: row.niveau || null,
    typeEntretien: row.type_entretien || null,
    nbQuestionsMax: row.nb_questions_max ?? null,
    langue: row.langue || extra.config?.langue || "fr",
    progression: row.progression ?? progressionOf({ questions, answers }),
  };
  return session;
}

function persistSession(s) {
  const statut = STATUS_TO_STATUT[s.status] || "EN_COURS";
  const cfg = s.config || {};
  db.prepare(`
    INSERT INTO sessions (id, poste, fiche_poste, profil_resume, niveau, type_entretien,
      nb_questions_max, langue, progression, statut, created_at, finished_at,
      questions_json, job_analysis_json, matching_json, extra_json)
    VALUES (@id,@poste,@fiche,@profil,@niveau,@type,@nbmax,@langue,@prog,@statut,@created,@finished,
      @questions,@job,@matching,@extra)
    ON CONFLICT(id) DO UPDATE SET poste=excluded.poste, fiche_poste=excluded.fiche_poste,
      profil_resume=excluded.profil_resume, niveau=excluded.niveau,
      type_entretien=excluded.type_entretien, nb_questions_max=excluded.nb_questions_max,
      langue=excluded.langue,
      progression=excluded.progression, statut=excluded.statut,
      finished_at=excluded.finished_at, questions_json=excluded.questions_json,
      job_analysis_json=excluded.job_analysis_json, matching_json=excluded.matching_json,
      extra_json=excluded.extra_json
  `).run({
    id: s.id,
    poste: s.poste || cfg.poste || s.jobAnalysis?.title || null,
    fiche: s.fichePoste || cfg.fichePoste || null,
    profil: s.profilResume || cfg.profilResume || (s.matching?.summary ? String(s.matching.summary) : null),
    niveau: s.niveau || cfg.niveau || null,
    type: s.typeEntretien || cfg.typeEntretien || cfg.type || null,
    nbmax: s.nbQuestionsMax ?? cfg.nbQuestions ?? s.questions?.length ?? null,
    langue: s.langue || cfg.langue || "fr",
    prog: progressionOf(s),
    statut,
    created: s.createdAt,
    finished: s.finishedAt || null,
    questions: JSON.stringify(s.questions || []),
    job: s.jobAnalysis ? JSON.stringify(s.jobAnalysis) : null,
    matching: s.matching ? JSON.stringify(s.matching) : null,
    extra: JSON.stringify({
      restartCount: s.restartCount || 0,
      skippedQuestions: s.skippedQuestions || [],
      matchScore: s.matchScore || null,
      config: cfg,
    }),
  });

  // Réécrire les échanges de cette session (numero = ordre de la question).
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM echanges WHERE session_id = ?").run(s.id);
    const ins = db.prepare(`
      INSERT INTO echanges (session_id, numero, question, reponse, est_passee, feedback, score, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const byId = new Map((s.answers || []).map((a) => [a.questionId, a]));
    (s.questions || []).forEach((q, i) => {
      const a = byId.get(q.id);
      const skipped = (s.skippedQuestions || []).includes(q.id) && !a;
      const feedback = (a || skipped)
        ? JSON.stringify({
            evaluation: a?.evaluation || null,
            followUp: a?.followUp || null,
            followUpAnswer: a?.followUpAnswer || null,
            followUpEvaluation: a?.followUpEvaluation || null,
            skipped: Boolean(skipped),
          })
        : null;
      ins.run(s.id, i + 1, q.question, a?.answer || null, skipped ? 1 : 0, feedback,
        a?.evaluation?.overallScore ?? null, a?.answeredAt || s.createdAt);
    });
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// Migration unique depuis l'ancien sessions.json (si la base est vide).
(function migrateLegacyJson() {
  const count = db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n;
  if (count > 0) return;
  const legacy = join(DATA_DIR, "sessions.json");
  if (!existsSync(legacy)) return;
  try {
    const parsed = JSON.parse(readFileSync(legacy, "utf8"));
    if (!Array.isArray(parsed)) return;
    for (const s of parsed) {
      if (s?.id && s?.questions) persistSession({ config: {}, answers: [], skippedQuestions: [], ...s });
    }
  } catch { /* ancien fichier illisible : ne pas empêcher le démarrage */ }
})();

// Jeu de démonstration : inséré UNIQUEMENT si la table sessions est totalement vide.
// IDs fixes + garde « table vide » => aucun doublon possible au démarrage ni au rechargement.
function seedDemoSessionsIfEmpty() {
  const n = db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n;
  if (n > 0) return;
  const questions = [
    { id: "demo-q1", category: "hr", question: "Parlez-moi de vous et de votre parcours.", rationale: "Ouverture classique.", evidence: {}, source: "deterministic", isFollowUp: false },
    { id: "demo-q2", category: "technical", question: "Détaillez votre expérience React et TypeScript.", rationale: "Fond technique.", evidence: { skill: "React" }, source: "deterministic", isFollowUp: false },
    { id: "demo-q3", category: "behavioral", question: "Décrivez un projet difficile mené en équipe.", rationale: "STAR.", evidence: {}, source: "deterministic", isFollowUp: false },
  ];
  const matching = {
    scorePercent: 47, summary: "3 compétences détectées sur 6 mentionnées dans le CV", candidateName: "Jane Doe",
    technical: [{ name: "React", status: "matched", level: "mandatory" }],
    soft: [{ name: "Communication", status: "matched", level: "optional" }],
    relevantExperience: [], educationEvidence: [], qualifications: [],
  };
  const jobAnalysis = { title: "Frontend Developer", company: "Beta Studio (demo)" };
  const ev = (score) => ({
    overallScore: score, band: "Répétition solide", source: "deterministic",
    disclaimer: "Score indicatif issu du seul texte de la réponse.",
    criteria: {}, strengths: ["Répond directement à la question."], weaknesses: [], suggestions: [], improvedExample: "", followUp: null,
  });
  const base = {
    restartCount: 0, skippedQuestions: [], questions, jobAnalysis, matching,
    config: { langue: "fr", niveau: "Confirmé", typeEntretien: "Mixte", nbQuestions: 3, poste: "Frontend Developer", fichePoste: "Développeur Frontend React TypeScript (démo)", cvText: "", useLlm: false, dynamicLlm: false },
    poste: "Frontend Developer", fichePoste: "Développeur Frontend React TypeScript (démo)",
    niveau: "Confirmé", typeEntretien: "Mixte", nbQuestionsMax: 3, langue: "fr", profilResume: null,
  };
  const now = Date.now();
  persistSession({
    ...base, id: "demo-seed-en-cours", status: "in_progress", statut: "EN_COURS",
    createdAt: new Date(now - 86400000).toISOString(), finishedAt: null,
    answers: [{ questionId: "demo-q1", answer: "Je suis développeuse frontend avec 3 ans d'expérience React.", evaluation: ev(64), followUp: null, followUpAnswer: null, followUpEvaluation: null, answeredAt: new Date(now - 86000000).toISOString() }],
  });
  persistSession({
    ...base, id: "demo-seed-terminee", status: "completed", statut: "TERMINEE",
    createdAt: new Date(now - 2 * 86400000).toISOString(), finishedAt: new Date(now - 172000000).toISOString(),
    answers: [
      { questionId: "demo-q1", answer: "Parcours frontend React et TypeScript, 3 ans d'expérience.", evaluation: ev(72), followUp: null, followUpAnswer: null, followUpEvaluation: null, answeredAt: new Date(now - 172800000).toISOString() },
      { questionId: "demo-q2", answer: "J'ai construit des interfaces React avec des tests et des API REST.", evaluation: ev(68), followUp: null, followUpAnswer: null, followUpEvaluation: null, answeredAt: new Date(now - 172700000).toISOString() },
      { questionId: "demo-q3", answer: "En équipe, j'ai décomposé un projet difficile puis livré à temps.", evaluation: ev(61), followUp: null, followUpAnswer: null, followUpEvaluation: null, answeredAt: new Date(now - 172600000).toISOString() },
    ],
  });
}
seedDemoSessionsIfEmpty();

export const sessionStore = {
  list() {
    return db.prepare("SELECT * FROM sessions ORDER BY created_at DESC").all().map(rowToSession);
  },
  get(id) {
    const row = db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
    return row ? rowToSession(row) : null;
  },
  create(session) {
    persistSession(session);
    return session;
  },
  update(id, mutate) {
    const current = this.get(id);
    if (!current) return null;
    const updated = mutate(structuredClone(current));
    persistSession(updated);
    return updated;
  },
  remove(id) {
    // ON DELETE CASCADE efface echanges + bilans liés.
    const info = db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    return info.changes > 0;
  },
  newId() {
    return randomUUID();
  },
  /** Enregistre (remplace) le bilan d'une session. Listes stockées en JSON. */
  saveBilan(sessionId, bilan) {
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM bilans WHERE session_id = ?").run(sessionId);
      db.prepare("INSERT INTO bilans (session_id, points_forts, axes_amelioration, recommandations, ideal_examples, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(sessionId, JSON.stringify(bilan.pointsForts || []), JSON.stringify(bilan.axesAmelioration || []),
          JSON.stringify(bilan.recommandations || []),
          JSON.stringify(Array.isArray(bilan.idealExamples) ? bilan.idealExamples
            : Object.entries(bilan.idealExamples || {}).map(([questionId, exemple]) => ({ questionId, exemple }))),
          bilan.date || new Date().toISOString());
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    return this.getBilan(sessionId);
  },
  getBilan(sessionId) {
    const row = db.prepare("SELECT * FROM bilans WHERE session_id = ? ORDER BY id DESC LIMIT 1").get(sessionId);
    if (!row) return null;
    const asList = (v) => { const p = parseJson(v, null); return Array.isArray(p) ? p : (v ? [v] : []); };
    return {
      sessionId,
      pointsForts: asList(row.points_forts),
      axesAmelioration: asList(row.axes_amelioration),
      recommandations: asList(row.recommandations),
      idealExamples: parseJson(row.ideal_examples, []),
      date: row.created_at,
    };
  },
};

export { db as sqliteDb };
