// Deterministic answer evaluation from text signals in the candidate's OWN
// answer. It never judges real-world competence: every score is an indicative
// rehearsal signal with an explanation, a normalized quote/observation, and a
// disclaimer attached. No experience is invented — suggestions use placeholders.

import { SKILL_CATALOG } from "./skillCatalog.js";
import { containsTerm } from "./textEvidence.js";

const STOPWORDS = new Set(("the a an and or but if then else of at by for with about into through after over between out against during without before under around among to from in on is are was were be been being have has had do does did will would could should may might must shall can i you he she it we they me him her us them my your his its our their this that these those there here what when where which who whom why how all any both each few more most other some such no nor not only own same so than too very just as well because also really often when while".split(" ")));

const STAR = {
  situation: /\b(when|at the time|during|in my previous|previously|the project|the situation|context|quand|lorsque|au moment|pendant|dans mon précédent|le projet|la situation|contexte)\b/i,
  task: /\b(my (role|task|responsibility)|i was responsible|i had to|the goal|we needed|my job|mon (rôle|role|objectif|tâche)|je devais|je devais|on devait|ma mission|l'objectif)\b/i,
  action: /\b(i (built|developed|designed|implemented|created|led|managed|coded|wrote|fixed|improved|decided)|so i|then i|step by step|j'ai (construit|développé|conçu|implémenté|créé|dirigé|géré|codé|écrit|corrigé|amélioré|décidé)|je me suis|étape par étape|en premier|ensuite,? j'ai)\b/i,
  result: /\b(result|outcome|improved|increased|reduced|achieved|delivered|learned|allowed|saved|%|percent|résultat|amélioré|augmenté|réduit|obtenu|livré|appris|permis|économisé|déclics?|impact)\b/i,
};
const CONNECTORS = /\b(first|then|next|finally|because|therefore|consequently|however|for example|in particular|as a result|d'abord|ensuite|enfin|parce que|donc|par conséquent|cependant|par exemple|en particulier|en conséquence)\b/gi;
const ACTION_VERBS = /\b(built|developed|designed|implemented|created|led|managed|fixed|improved|launched|delivered|wrote|coded|tested|deployed|analyzed|analysed|reduced|increased|construit|développé|conçu|implémenté|créé|dirigé|géré|corrigé|amélioré|lancé|livré|écrit|codé|testé|déployé|analysé|réduit|augmenté|mis en place|refactoré)\b/gi;
const NUMBER_RE = /\b(\d+([.,]\d+)?\s*(%|percent|users|clients|days|months|years|hours)?)\b/g;

export function tokenize(text) {
  return (text.toLowerCase().match(/[a-zà-ÿ][a-zà-ÿ'\-]+/g) || []).filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
const sentencesOf = (text) => (text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).map((s) => s.trim()).filter(Boolean);
const wordsOf = (text) => text.trim().split(/\s+/).filter(Boolean).length;

function overlapRatio(aTokens, bTokens) {
  if (!bTokens.length) return 0;
  const a = new Set(aTokens);
  const hit = new Set(bTokens.filter((t) => a.has(t)));
  return hit.size / new Set(bTokens).size;
}

function skillsMentioned(text) {
  return SKILL_CATALOG.filter((s) => s.aliases.some((al) => containsTerm(text, al))).map((s) => s.name);
}

/**
 * @param {{id:string,category:string,question:string,rationale?:string,evidence?:object}} question
 * @param {string} answer candidate's own words
 * @param {{jobAnalysis?:object, matching?:object}} context Day-2 outputs (for alignment + honesty checks)
 */
export function evaluateAnswer(question, answer, context = {}) {
  const text = (answer || "").trim();
  const { jobAnalysis = {}, matching = {} } = context;
  const aTokens = tokenize(text);
  const qTokens = tokenize(question.question || "");
  const words = wordsOf(text);
  const sentences = sentencesOf(text);

  const strengths = [];
  const weaknesses = [];
  const suggestions = [];
  const criteria = {};

  // ---------- Relevance ----------
  const overlap = overlapRatio(aTokens, qTokens);
  let relevance = clamp(8 + overlap * 320 + (words >= 40 ? 18 : words >= 20 ? 10 : 0));
  if (words < 8) relevance = Math.min(relevance, 15);
  criteria.relevance = {
    score: relevance,
    explanation: `Recouvrement avec les termes clés de la question : ${Math.round(overlap * 100)} % des termes distincts apparaissent dans votre réponse (${words} mots).`,
  };
  if (relevance >= 65) strengths.push("Répond directement à la question posée.");
  else if (relevance < 50) { weaknesses.push("La réponse ne répond que très indirectement à la question."); suggestions.push("Commencez par répondre exactement à la question (nommez la compétence/le sujet dès la première phrase), puis donnez votre exemple."); }

  // ---------- Clarity & structure ----------
  const connectors = (text.match(CONNECTORS) || []).length;
  const avgSentenceWords = sentences.length ? words / sentences.length : words;
  const paragraphs = text.split(/\n{2,}/).filter(Boolean).length;
  let clarity = 25;
  if (sentences.length >= 3) clarity += 25; else if (sentences.length === 2) clarity += 12;
  clarity += Math.min(25, connectors * 6);
  if (paragraphs >= 2) clarity += 8;
  if (avgSentenceWords > 45) clarity -= 25; else if (avgSentenceWords > 32) clarity -= 10;
  clarity = clamp(clarity);
  criteria.clarity = {
    score: clarity,
    explanation: `${sentences.length} phrase(s), ${Math.round(avgSentenceWords)} mots en moyenne, ${connectors} connecteur(s) de structure (d’abord/ensuite/parce que…). Des phrases plus courtes et des transitions rendent généralement le propos plus clair.`,
  };
  if (clarity >= 70) strengths.push("Expression claire et structurée (transitions présentes).");
  else if (clarity < 50) { weaknesses.push("La réponse est difficile à suivre dans sa structure."); suggestions.push("Utilisez des transitions — « D’abord…, ensuite…, enfin… » — et une idée par phrase."); }

  // ---------- Completeness ----------
  let completeness = words < 15 ? 10 : words < 50 ? 35 : words < 120 ? 60 : words < 220 ? 80 : 92;
  const missingStar = [];
  if (["behavioral", "projects"].includes(question.category)) {
    for (const [part, re] of Object.entries(STAR)) if (!re.test(text)) missingStar.push(part);
    completeness -= missingStar.length * 9;
  }
  if (/\bexample\b/i.test(question.question) && !/\b(for example|for instance|when|project|at .+ i)\b/i.test(text)) completeness -= 12;
  if (/\bwhy\b|pourquoi/i.test(question.question) && !/\bbecause\b|parce que/i.test(text)) completeness -= 8;
  completeness = clamp(completeness);
  criteria.completeness = {
    score: completeness,
    explanation: missingStar.length && ["behavioral", "projects"].includes(question.category)
      ? `Les réponses comportementales/projet sont plus fortes avec Situation–Tâche–Action–Résultat ; la vôtre n’a pas de signal clair pour : ${missingStar.join(", ")}.`
      : `Signal de longueur/profondeur : ${words} mots${/\bexample\b|exemple/i.test(question.question) ? " pour une question demandant un exemple" : ""}.`,
  };
  if (completeness >= 70) strengths.push("La réponse est suffisamment développée dans sa longueur et ses éléments.");
  else if (completeness < 55) { weaknesses.push("La réponse est trop courte — des éléments clés manquent."); suggestions.push(missingStar.length ? `Ajoutez l’élément STAR manquant : ${missingStar.join(", ")}.` : "Étoffez la réponse : contexte, ce que VOUS avez fait, et le résultat."); }

  // ---------- Technical accuracy (technical questions only) ----------
  let technical = null;
  const skillAsked = question.evidence?.skill?.split(",").map((s) => s.trim()).filter(Boolean) || [];
  const mentionedSkills = skillsMentioned(text);
  const expectedNames = new Set([...skillAsked, ...(matching.technical || []).filter((r) => r.status === "matched").map((r) => r.name)]);
  if (question.category === "technical") {
    const hits = mentionedSkills.filter((n) => expectedNames.has(n));
    const askedHits = mentionedSkills.filter((n) => skillAsked.includes(n));
    technical = clamp(15 + askedHits.length * 35 + Math.max(0, hits.length - askedHits.length) * 10 + (words >= 50 ? 12 : 0));
    // Honesty cross-check: claiming experience with a skill the CV marks missing.
    const missingNames = new Set((matching.technical || []).filter((r) => r.status === "missing").map((r) => r.name));
    const inflatedClaims = skillAsked.filter((s) => missingNames.has(s) && new RegExp(`(experience|worked|years?|used|using|expérience|utilise?|utiliser|utilisé|travaillé)\\s+(with\\s+|avec\\s+)?${s}`, "i").test(text));
    if (inflatedClaims.length) {
      technical = Math.min(technical, 40);
      weaknesses.push(`Vous revendiquez une expérience avec ${inflatedClaims.join(", ")}, mais votre CV ne la mentionne pas — les recruteurs vérifient le CV.`);
      suggestions.push(`Pour ${inflatedClaims.join(", ")} : soyez honnête sur votre niveau actuel et décrivez comment vous êtes en train de l’apprendre, plutôt que de revendiquer une expérience.`);
    } else if (hits.length >= 2) strengths.push(`Utilise un vocabulaire technique pertinent (${hits.slice(0, 3).join(", ")}) aligné avec la question et le CV.`);
    else if (hits.length === 0) { weaknesses.push("Aucun terme technique du domaine de la question n’apparaît dans la réponse."); suggestions.push("Nommez concrètement les outils/méthodes et expliquez comment vous les avez appliqués."); }
    criteria.technicalAccuracy = {
      score: technical,
      explanation: hits.length ? `Termes techniques alignés avec la question/votre CV : ${hits.join(", ")}.` : "Impossible de relier la réponse au sujet technique demandé (via le texte de la question et les compétences de votre CV).",
    };
  }

  // ---------- Concrete examples ----------
  const numbers = (text.match(NUMBER_RE) || []).length;
  const verbs = (text.match(ACTION_VERBS) || []).length;
  const exampleScore = clamp(20 + Math.min(35, numbers * 12) + Math.min(30, verbs * 7) + (/\b(for example|for instance|par exemple|in my project|dans mon projet|sur mon projet|at .{2,30} i|chez .{2,30} j')\b/i.test(text) ? 15 : 0));
  criteria.examples = {
    score: exampleScore,
    explanation: `${numbers} nombre(s) concret(s), ${verbs} verbe(s) d’action au passé${/\b(for example|for instance|par exemple)\b/i.test(text) ? ", exemple explicite" : ""}${/\b(for example|for instance|par exemple)\b/i.test(text) ? "" : ", aucun exemple explicite"}.`,
  };
  if (exampleScore >= 65) strengths.push("Appuie les affirmations sur des actions et des chiffres concrets.");
  else if (exampleScore < 45) { weaknesses.push("Affirmations générales — aucun exemple concret, action ou résultat donné."); suggestions.push("Ancrez la réponse dans UN exemple réel : ce que vous avez fait (verbe d’action) et un résultat mesurable/vérifiable si vous en avez un."); }

  // ---------- Alignment with job requirements ----------
  const jdSkillNames = [...(jobAnalysis.technicalSkills || []), ...(jobAnalysis.softSkills || [])].map((s) => s.name);
  const aligned = mentionedSkills.filter((n) => jdSkillNames.includes(n));
  const alignment = clamp(jdSkillNames.length ? Math.min(95, 25 + aligned.length * 18) : 40 + Math.min(30, overlap * 120));
  criteria.alignment = {
    score: alignment,
    explanation: jdSkillNames.length
      ? `Votre réponse mentionne ${aligned.length ? aligned.join(", ") : "aucune"} des ${jdSkillNames.length} compétences détectées dans l’offre (${jdSkillNames.slice(0, 6).join(", ")}…).`
      : "Aucune compétence détectée automatiquement dans l’offre : l’alignement se base alors sur le recouvrement avec la question.",
  };
  if (alignment >= 70 && jdSkillNames.length) strengths.push("Relie explicitement la réponse aux compétences exigées par ce poste.")
  else if (alignment < 45 && jdSkillNames.length) { weaknesses.push("La réponse ne se relie pas aux exigences énoncées de l’offre."); suggestions.push("Reliez votre exemple au poste : « …c’est exactement ce que ce poste exige lorsque … »."); }

  // ---------- Overall (indicative) ----------
  const weights = { relevance: 0.25, clarity: 0.15, completeness: 0.2, examples: 0.1, alignment: 0.15, technicalAccuracy: technical === null ? 0 : 0.15 };
  let total = 0, wSum = 0;
  for (const [k, w] of Object.entries(weights)) { if (w) { total += criteria[k].score * w; wSum += w; } }
  const overall = clamp(total / wSum);
  const band = overall < 40 ? "En préparation" : overall < 60 ? "En progrès" : overall < 80 ? "Répétition solide" : "Excellente répétition";

  if (!strengths.length) strengths.push("Vous avez tenté une réponse — utilisez les suggestions ci-dessous pour renforcer ce même contenu.");
  // weaknesses may legitimately be empty (solid answer) — report/UI handle that explicitly.

  return {
    overallScore: overall,
    band,
    disclaimer: "Score indicatif dérivé des seuls signaux textuels de cette réponse (recouvrement, structure, éléments présents). Ce n’est PAS une mesure objective d’employabilité ni de compétence réelle.",
    criteria,
    strengths: [...new Set(strengths)],
    weaknesses: [...new Set(weaknesses)],
    suggestions: [...new Set(suggestions)],
    improvedExample: buildImprovedExample(question, text, sentences, missingStar),
    followUp: buildFollowUp(question, criteria, missingStar, skillAsked),
  };
}

/** Structure suggestion built ONLY from the candidate's own sentences + explicit placeholders. */
function buildImprovedExample(question, text, sentences, missingStar) {
  const pick = (re) => sentences.find((s) => re.test(s));
  const first = sentences[0] || "";
  const lines = ["Structure suggérée pour renforcer VOTRE réponse — les éléments entre [...] doivent être remplacés par vos faits réels ; rien ci-dessous n’invente d’expérience pour vous :"];
  if (["behavioral", "projects"].includes(question.category)) {
    lines.push(`1. Situation — contexte : ${pick(STAR.situation) ? `« ${truncate(pick(STAR.situation))} » (issu de votre réponse)` : "[ajoutez le contexte : quand cela s’est passé, où]"}`);
    lines.push(`2. Tâche — votre objectif/responsabilité : ${pick(STAR.task) ? `« ${truncate(pick(STAR.task))} »` : "[ajoutez ce dont vous étiez responsable]"}`);
    lines.push(`3. Action — ce que vous avez personnellement fait : ${pick(STAR.action) ? `« ${truncate(pick(STAR.action))} »` : "[ajoutez 2–3 actions concrètes menées]"}`);
    lines.push(`4. Résultat : ${pick(STAR.result) ? `« ${truncate(pick(STAR.result))} »` : "[ajoutez le résultat mesurable ou observable — uniquement si vrai]"}`);
  } else if (question.category === "technical") {
    const skill = question.evidence?.skill || "le sujet";
    const skillSentence = sentences.find((s) => skill.split(",").some((k) => containsTerm(s, k.trim())));
    lines.push(`1. Réponse directe sur ${skill} : ${skillSentence ? `« ${truncate(skillSentence)} »` : "[énoncez d’abord votre réponse en une phrase]"}`);
    lines.push("2. Application concrète : [une tâche/un projet réel de VOTRE expérience — si vous ne l’avez pas encore utilisé, dites-le honnêtement et expliquez comment vous l’apprenez]");
    lines.push(`3. Résultat/limites : ${pick(STAR.result) ? `« ${truncate(pick(STAR.result))} »` : "[ajoutez le résultat ou ce que vous feriez différemment]"}`);
  } else {
    lines.push(`1. Phrase d’accroche (issue de votre réponse) : ${first ? `« ${truncate(first)} »` : "[répondez directement en une phrase]"}`);
    lines.push("2. Preuve : [un exemple concret de votre CV/projets — action + résultat]");
    lines.push("3. Lien avec ce poste : [reliez cette preuve à une exigence de l’offre]");
  }
  if (missingStar?.length && ["behavioral", "projects"].includes(question.category)) {
    lines.push(`Remarque : votre brouillon n’avait aucun signal clair pour ${missingStar.join(", ")} — les éléments entre crochets indiquent exactement où les ajouter.`);
  }
  return lines.join("\n");
}

function buildFollowUp(question, criteria, missingStar, skillAsked) {
  if (criteria.relevance.score < 50) {
    return `Je reformule plus directement : ${question.question}`;
  }
  if (["behavioral", "projects"].includes(question.category) && (criteria.examples.score < 50 || missingStar.length >= 2)) {
    return `Pouvez-vous donner un exemple concret ? Détaillez ce qui s’est passé, ce que VOUS avez fait étape par étape, et le résultat final.${missingStar.length ? ` (Votre première réponse ne précisait pas : ${missingStar.join(", ")}.)` : ""}`;
  }
  if (question.category === "technical" && criteria.technicalAccuracy && criteria.technicalAccuracy.score < 55) {
    return `Pouvez-vous être plus précis sur ${skillAsked[0] || "l’aspect technique"} ? Quel outil ou quelle méthode avez-vous utilisé, sur quelle tâche, et comment avez-vous vérifié le résultat ?`;
  }
  if (criteria.completeness.score < 50) {
    return "Pouvez-vous développer un peu plus ? Quel était le contexte, qu’avez-vous fait exactement, et quel a été le résultat ?";
  }
  return null;
}

function truncate(s, n = 160) {
  const t = (s || "").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}
