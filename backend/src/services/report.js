// Aggregates a finished/in-progress session into the final preparation report.
// Everything is derived from stored questions, answers, evaluations, and the
// Day-2 matching/job analysis saved with the session.

export function summarizeSession(session) {
  const answers = session.answers || [];
  const byId = new Map(session.questions.map((q) => [q.id, q]));
  const evaluated = answers.filter((a) => a.evaluation);
  const overall = evaluated.length
    ? Math.round(evaluated.reduce((s, a) => s + a.evaluation.overallScore, 0) / evaluated.length)
    : null;

  const byCategory = {};
  for (const a of evaluated) {
    const cat = byId.get(a.questionId)?.category || "other";
    (byCategory[cat] ||= []).push(a.evaluation.overallScore);
  }
  const categoryAverages = Object.fromEntries(
    Object.entries(byCategory).map(([k, v]) => [k, Math.round(v.reduce((s, n) => s + n, 0) / v.length)])
  );

  const criteriaTotals = {};
  const criteriaCounts = {};
  const weaknessFreq = {};
  const strengthsAll = [];
  for (const a of evaluated) {
    for (const [k, c] of Object.entries(a.evaluation.criteria || {})) {
      criteriaTotals[k] = (criteriaTotals[k] || 0) + c.score;
      criteriaCounts[k] = (criteriaCounts[k] || 0) + 1;
    }
    for (const w of a.evaluation.weaknesses || []) weaknessFreq[w] = (weaknessFreq[w] || 0) + 1;
    strengthsAll.push(...(a.evaluation.strengths || []));
  }
  const criteriaAverages = Object.fromEntries(
    Object.keys(criteriaTotals).map((k) => [k, Math.round(criteriaTotals[k] / criteriaCounts[k])])
  );

  return {
    totalQuestions: session.questions.length,
    answeredCount: answers.length,
    evaluatedCount: evaluated.length,
    overallIndicativeScore: overall,
    categoryAverages,
    criteriaAverages,
    topWeaknesses: Object.entries(weaknessFreq).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([text, count]) => ({ text, count })),
    mainStrengths: [...new Set(strengthsAll)].slice(0, 8),
  };
}

const CRITERIA_TIPS = {
  relevance: "Répondez exactement à la question dès la première phrase (nommez le sujet/la compétence), puis développez.",
  clarity: "Travaillez les transitions : « D’abord… ensuite… enfin… », une idée par phrase, et relisez vos réponses à voix haute.",
  completeness: "Étoffez les réponses trop courtes : contexte → vos actions → résultat (méthode STAR pour les questions comportementales/projet).",
  technicalAccuracy: "Préparez une profondeur technique vérifiable et cohérente avec votre CV : outils, tâches, vérifications. Ne revendiquez jamais une compétence absente de votre CV.",
  examples: "Joignez un exemple concret et réel à chaque affirmation — verbes d’action + un résultat précis et honnête.",
  alignment: "Concluez chaque réponse en reliant votre exemple à une exigence explicite de la fiche de poste.",
};


/** Exemple de réponse idéale (repli déterministe) : modèle court ancré dans les preuves du CV,
 *  sans inventer d'expérience. Utilisé si le LLM n'a pas généré d'exemples personnalisés. */
export function buildIdealExample(question, session, record) {
  const matching = session.matching || {};
  const skill = question.evidence?.skill || "";
  const cvEvidence = question.evidence?.cv || question.evidence?.job || "";
  const matchedNames = [...(matching.technical || []), ...(matching.soft || [])]
    .filter((r) => r.status === "matched").map((r) => r.name).slice(0, 3);
  const expSnippet = (matching.relevantExperience || [])[0]?.text;
  const preuve = cvEvidence ? ` (preuve : « ${truncate(cvEvidence, 90)} »)` : expSnippet ? ` (appuyez-vous sur : « ${truncate(expSnippet, 90)} »)` : "";
  const poste = session.poste || session.jobAnalysis?.title || "ce poste";
  switch (question.category) {
    case "technical":
      return `Pour ${skill || "ce sujet technique"}, décrivez un cas réel où vous l'avez appliqué${preuve} : l'objectif, la méthode et l'outil choisis, la difficulté rencontrée et comment vous l'avez vérifiée, puis le résultat mesurable. Terminez en reliant ce résultat à une exigence de l'offre pour ${poste}.`;
    case "behavioral":
    case "projects":
      return `Structure STAR ancrée dans une situation réelle${preuve} : le contexte en une phrase, votre responsabilité précise, vos actions concrètes (2-3 verbes d'action), puis le résultat observable ou mesurable. Évitez les généralités : un seul exemple vaut mieux que trois affirmations.`;
    case "hr":
      return `Présentez votre parcours en reliant chaque étape à ${poste}${matchedNames.length ? ` : formation, puis vos expériences en ${matchedNames.join(", ")}` : ""}. Concluez sur ce qui vous attire dans cette entreprise précise${preuve} et donnez un exemple concret de résultat.`;
    case "role":
      return `Reformulez la responsabilité visée puis montrez, preuves du CV à l'appui${preuve}, comment une expérience comparable vous y a préparé${matchedNames.length ? ` (atouts transposables : ${matchedNames.join(", ")})` : ""}. Terminez par ce que vous feriez concrètement lors de vos premières semaines sur ${poste}.`;
    default:
      return `Répondez directement en une phrase, donnez un exemple concret tiré de votre expérience${preuve} (action puis résultat), et reliez-le à ${poste}.`;
  }
}

function idealExamplesMap(session) {
  const byId = new Map((session.answers || []).map((a) => [a.questionId, a]));
  const out = {};
  for (const q of session.questions) out[q.id] = buildIdealExample(q, session, byId.get(q.id) || null);
  return out;
}

/** Bilan structuré en 3 blocs (FR) — généré même en bilan partiel (arrêt anticipé). */
export function buildBilan(session) {
  const report = buildReport(session);
  return {
    pointsForts: report.mainStrengths.length ? report.mainStrengths : ["Aucun point fort détecté pour l’instant — répondez à davantage de questions pour alimenter le bilan."],
    axesAmelioration: report.areasToImprove.length ? report.areasToImprove : ["Aucun axe récurrent détecté dans les réponses évaluées."],
    recommandations: report.recommendations,
    idealExamples: idealExamplesMap(session),
    date: report.generatedAt,
    partiel: (session.answers || []).length < session.questions.length,
  };
}

export function buildReport(session) {
  const summary = summarizeSession(session);
  const job = session.jobAnalysis || {};
  const matching = session.matching || {};
  const answerByQ = new Map((session.answers || []).map((a) => [a.questionId, a]));

  const recommendations = [];
  const missingMandatory = [
    ...((matching.technical || []).filter((r) => r.status === "missing" && r.level === "mandatory").map((r) => r.name)),
    ...((matching.soft || []).filter((r) => r.status === "missing" && r.level === "mandatory").map((r) => r.name)),
  ];
  if (missingMandatory.length) {
    recommendations.push(`Comblez les preuves manquantes dans le CV pour les exigences obligatoires : ${missingMandatory.join(", ")}. Ajoutez uniquement des éléments véridiques si vous les avez, sinon préparez un plan d’apprentissage honnête pour l’entretien — ne revendiquez pas une expérience que vous n’avez pas.`);
  }
  const CRITERIA_FR = { relevance: "Pertinence", clarity: "Clarté", completeness: "Complétude", technicalAccuracy: "Exactitude technique", examples: "Exemples concrets", alignment: "Alignement avec le poste" };
  for (const [k, avg] of Object.entries(summary.criteriaAverages).sort((a, b) => a[1] - b[1])) {
    if (avg < 60 && CRITERIA_TIPS[k]) recommendations.push(`${CRITERIA_FR[k] || k} : moyenne ${avg}/100. ${CRITERIA_TIPS[k]}`);
  }
  const unanswered = session.questions.filter((q) => !answerByQ.has(q.id));
  if (unanswered.length) recommendations.push(`Entraînez-vous sur les ${unanswered.length} question(s) passée(s) ou sans réponse : ${unanswered.slice(0, 3).map((q) => `“${truncate(q.question, 80)}”`).join(" · ")}${unanswered.length > 3 ? " …" : ""}`);

  if (!recommendations.length) recommendations.push("Toutes les réponses entraîées ont obtenu de bons signaux textuels. Refaites la simulation à voix haute, avec chronomètre, pour travailler l’oral — ces scores ne mesurent pas la performance orale.");

  return {
    generatedAt: new Date().toISOString(),
    disclaimer: "Ce bilan est une aide à la préparation. Les scores sont des signaux indicatifs issus du seul texte des réponses, PAS des mesures objectives d’employabilité ni de compétence. « Manquant / non mentionné » signifie uniquement que le texte du CV fourni ne le montre pas.",
    bilan: {
      pointsForts: summary.mainStrengths,
      axesAmelioration: summary.topWeaknesses.map((w) => w.text),
      recommandations: recommendations,
      idealExamples: idealExamplesMap(session),
      date: new Date().toISOString(),
      partiel: (session.answers || []).length < session.questions.length,
    },
    configuration: {
      langue: session.langue || session.config?.langue || "fr",
      poste: session.poste || job.title || null,
      niveau: session.niveau || session.config?.niveau || null,
      typeEntretien: session.typeEntretien || session.config?.typeEntretien || null,
      nbQuestionsMax: session.nbQuestionsMax ?? session.config?.nbQuestions ?? session.questions.length,
      progression: session.progression ?? null,
      statut: session.statut || null,
      skipped: session.skippedQuestions || [],
    },
    candidateProfile: {
      name: matching.candidateName || null,
      educationEvidence: matching.educationEvidence || [],
      relevantExperience: (matching.relevantExperience || []).map((e) => e.text),
    },
    targetJob: {
      title: job.title || null,
      company: job.company || null,
      yearsRequired: job.yearsRequired ?? null,
      responsibilities: job.responsibilities || [],
    },
    matching: {
      scorePercent: matching.scorePercent ?? null,
      summary: matching.summary || null,
      matched: [...(matching.technical || []), ...(matching.soft || [])].filter((r) => r.status === "matched").map((r) => r.name),
      missing: [...(matching.technical || []), ...(matching.soft || [])].filter((r) => r.status === "missing").map((r) => ({ name: r.name, level: r.level })),
    },
    interview: session.questions.map((q) => {
      const a = answerByQ.get(q.id);
      return {
        question: q,
        answer: a?.answer || null,
        idealExample: buildIdealExample(q, session, a || null),
        evaluation: a?.evaluation || null,
        followUp: a?.followUp
          ? { question: a.followUp.question, answer: a.followUpAnswer || null, evaluation: a.followUpEvaluation || null }
          : null,
      };
    }),
    summary,
    mainStrengths: summary.mainStrengths,
    areasToImprove: summary.topWeaknesses.map((w) => w.text),
    recommendations,
    session: { id: session.id, status: session.status, createdAt: session.createdAt, finishedAt: session.finishedAt || null },
  };
}

function truncate(s, n) {
  const t = (s || "").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}

// ---- Export Markdown multilingue : titres/labels + contenus déterministes connus traduits ----
// Les contenus produits par le LLM sont déjà rédigés dans la langue de la session
// (règle stricte dans les prompts) ; les chaînes déterministes FR ci-dessous sont
// traduites par correspondance exacte pour l'export.
const MD_LANG = {
  fr: { title: "Bilan d’entretien", date: "Date", statut: "Statut", done: "Entretien terminé", partial: "Bilan partiel (entretien arrêté avant la fin)", niveau: "Niveau", type: "Type", prog: "Progression", answered: "questions répondues", score: "Score indicatif", pointsForts: "Points forts", axes: "Axes à travailler", recos: "Recommandations", details: "Détail des échanges", question: "Question", passed: "Question passée (sans réponse).", noAnswer: "Sans réponse.", relance: "Relance IA", ideal: "Exemple de réponse attendue", footer: "*Scores indicatifs issus des seuls signaux textuels des réponses — pas des mesures d’employabilité.*" },
  en: { title: "Interview report", date: "Date", statut: "Status", done: "Interview completed", partial: "Partial report (interview stopped early)", niveau: "Level", type: "Type", prog: "Progress", answered: "questions answered", score: "Indicative score", pointsForts: "Strengths", axes: "Areas to work on", recos: "Recommendations", details: "Exchange details", question: "Question", passed: "Question skipped (no answer).", noAnswer: "No answer.", relance: "AI follow-up", ideal: "Example of an ideal answer", footer: "*Indicative scores from answer text signals only — not measures of employability.*" },
  de: { title: "Gesprächsbericht", date: "Datum", statut: "Status", done: "Gespräch abgeschlossen", partial: "Teilbericht (Gespräch vorzeitig gestoppt)", niveau: "Niveau", type: "Art", prog: "Fortschritt", answered: "Fragen beantwortet", score: "Indikativer Score", pointsForts: "Stärken", axes: "Zu bearbeitende Bereiche", recos: "Empfehlungen", details: "Details der Austausche", question: "Frage", passed: "Frage übersprungen (ohne Antwort).", noAnswer: "Keine Antwort.", relance: "KI-Nachfrage", ideal: "Beispiel für eine ideale Antwort", footer: "*Indikative Scores nur aus Textsignalen der Antworten — keine Maßstäbe für Beschäftigungsfähigkeit.*" },
  ar: { title: "تقرير المقابلة", date: "التاريخ", statut: "الحالة", done: "اكتملت المقابلة", partial: "تقرير جزئي (أُوقفت المقابلة مبكراً)", niveau: "المستوى", type: "النوع", prog: "التقدم", answered: "أسئلة مُجاب عنها", score: "الدرجة الإرشادية", pointsForts: "نقاط القوة", axes: "نقاط للعمل عليها", recos: "التوصيات", details: "تفاصيل التبادلات", question: "السؤال", passed: "سؤال مُتخطى (دون إجابة).", noAnswer: "دون إجابة.", relance: "متابعة ذكية", ideal: "مثال على إجابة مثالية", footer: "*درجات إرشادية من إشارات نصية فقط — ليست مقاييس للتوظيف.*" },
};
const TIP_I18N = {
  relevance: { en: "Answer the exact question in your first sentence (name the topic/skill), then support it.", de: "Beantworten Sie die genaue Frage im ersten Satz (Thema/Fähigkeit nennen) und begründen Sie dann.", ar: "أجب عن السؤال الدقيق في جملتك الأولى (اذكر الموضوع/المهارة) ثم ادعمه." },
  clarity: { en: "Practice signposting: “First… then… finally…”, one idea per sentence, and read answers aloud.", de: "Arbeiten Sie mit Übergängen: „Zuerst… dann… schließlich…“, eine Idee pro Satz, und lesen Sie Antworten laut vor.", ar: "تدرّب على الروابط: «أولاً… ثم… أخيراً…»، فكرة واحدة في كل جملة، واقرأ إجاباتك بصوت عالٍ." },
  completeness: { en: "Lengthen thin answers with context → your actions → outcome (STAR for behavioral/project questions).", de: "Erzählen Sie kurze Antworten weiter aus: Kontext → Ihre Handlungen → Ergebnis (STAR).", ar: "أطل الإجابات القصيرة: السياق ← أفعالك ← النتيجة (STAR)." },
  technicalAccuracy: { en: "Prepare verified, CV-consistent technical depth: tools, tasks, verification. Never claim skills absent from your CV.", de: "Bereiten Sie verifizierbare, zum Lebenslauf passende Tiefe vor: Werkzeuge, Aufgaben, Prüfungen. Behaupten Sie keine fehlenden Fähigkeiten.", ar: "حضّر عمقاً تقنياً موثّقاً ومتسقاً مع سيرتك: أدوات ومهام وتحقق. لا تدّعِ مهارات غائبة عن سيرتك." },
  examples: { en: "Attach one concrete, real example to each claim — action verbs plus a truthful outcome.", de: "Verknüpfen Sie jede Aussage mit einem konkreten Beispiel — Aktionsverben plus ehrliches Ergebnis.", ar: "اربط كل ادعاء بمثال ملموس وحقيقي — أفعال عمل ونتيجة صادقة." },
  alignment: { en: "Close each answer by linking your example to a requirement in the job description.", de: "Schließen Sie jede Antwort mit der Verbindung Ihres Beispiels zu einer Anforderung der Stellenbeschreibung.", ar: "اختم كل إجابة بربط مثالك بمتطلب في وصف الوظيفة." },
};
const CRIT_NAMES_I18N = {
  relevance: { fr: "Pertinence", en: "Relevance", de: "Relevanz", ar: "الصلة" },
  clarity: { fr: "Clarté", en: "Klarheit", de: "Klarheit", ar: "الوضوح" },
  completeness: { fr: "Complétude", en: "Completeness", de: "Vollständigkeit", ar: "الاكتمال" },
  technicalAccuracy: { fr: "Exactitude technique", en: "Technical accuracy", de: "Technische Genauigkeit", ar: "الدقة التقنية" },
  examples: { fr: "Exemples concrets", en: "Concrete examples", de: "Konkrete Beispiele", ar: "أمثلة ملموسة" },
  alignment: { fr: "Alignement avec le poste", en: "Alignment with the job", de: "Ausrichtung auf die Stelle", ar: "التوافق مع الوظيفة" },
};
const PHRASE_I18N = {
  "Répond directement à la question posée.": { en: "Directly addresses the question being asked.", de: "Beantwortet die gestellte Frage direkt.", ar: "يجيب مباشرة عن السؤال المطروح." },
  "Expression claire et structurée (transitions présentes).": { en: "Clear, structured expression (signposting present).", de: "Klare, strukturierte Ausdrucksweise (Übergänge vorhanden).", ar: "تعبير واضح ومنظم (روابط موجودة)." },
  "La réponse est suffisamment développée dans sa longueur et ses éléments.": { en: "The answer is developed enough in length and elements.", de: "Die Antwort ist in Länge und Elementen ausreichend entwickelt.", ar: "الإجابة مطوّرة بما يكفي طولاً وعناصر." },
  "Appuie les affirmations sur des actions et des chiffres concrets.": { en: "Supports claims with concrete actions and numbers.", de: "Untermauert Aussagen mit konkreten Handlungen und Zahlen.", ar: "يدعم الادعاءات بأفعال وأرقام ملموسة." },
  "Relie explicitement la réponse aux compétences exigées par ce poste.": { en: "Explicitly connects to skills required by this job.", de: "Stellt einen expliziten Bezug zu den gefragten Fähigkeiten her.", ar: "يربط صراحة بالمهارات المطلوبة لهذه الوظيفة." },
  "La réponse ne répond que très indirectement à la question.": { en: "The answer only loosely relates to what was asked.", de: "Die Antwort bezieht sich nur lose auf die Frage.", ar: "ترتبط الإجابة بما طُلب ارتباطاً فضفاضاً فقط." },
  "La réponse est difficile à suivre dans sa structure.": { en: "The answer is hard to follow structurally.", de: "Die Antwort ist strukturell schwer zu folgen.", ar: "يصعب تتبّع بنية الإجابة." },
  "La réponse est trop courte — des éléments clés manquent.": { en: "The answer is too thin — key elements are missing.", de: "Die Antwort ist zu dünn — Schlüsselelemente fehlen.", ar: "الإجابة قصيرة جداً — عناصر أساسية ناقصة." },
  "Affirmations générales — aucun exemple concret, action ou résultat donné.": { en: "Generic claims — no concrete example, action or result.", de: "Allgemeine Behauptungen — kein konkretes Beispiel, keine Handlung, kein Ergebnis.", ar: "ادعاءات عامة — لا مثال ملموس ولا فعل ولا نتيجة." },
  "La réponse ne se relie pas aux exigences énoncées de l’offre.": { en: "The answer does not connect to the job’s stated requirements.", de: "Die Antwort knüpft nicht an die Anforderungen der Anzeige an.", ar: "لا ترتبط الإجابة بمتطلبات العرض المعلنة." },
  "Aucun terme technique du domaine de la question n’apparaît dans la réponse.": { en: "No technical terms from the question area appear in the answer.", de: "Keine Fachbegriffe aus dem Themenbereich erscheinen in der Antwort.", ar: "لا تظهر في الإجابة مصطلحات تقنية من مجال السؤال." },
};
function translateBilanLine(text, langue) {
  if (!langue || langue === "fr" || typeof text !== "string") return text;
  if (PHRASE_I18N[text]?.[langue]) return PHRASE_I18N[text][langue];
  let out = text;
  for (const [critKey, tipFr] of Object.entries(CRITERIA_TIPS)) {
    if (out.includes(tipFr) && TIP_I18N[critKey]?.[langue]) out = out.replace(tipFr, TIP_I18N[critKey][langue]);
    const frName = CRIT_NAMES_I18N[critKey]?.fr;
    if (frName && out.startsWith(frName) && CRIT_NAMES_I18N[critKey]?.[langue]) out = CRIT_NAMES_I18N[critKey][langue] + out.slice(frName.length);
  }
  return out;
}

/** Rapport Markdown téléchargeable dans la langue de la session : bilan 3 blocs + date + échanges. */
export function buildMarkdownReport(session, bilan, langue) {
  const lang = ["fr", "en", "de", "ar"].includes(langue) ? langue : (session.langue || "fr");
  const L = MD_LANG[lang] || MD_LANG.fr;
  const tr = (x) => translateBilanLine(x, lang);
  const b = bilan || buildBilan(session);
  const job = session.jobAnalysis || {};
  const summary = summarizeSession(session);
  const answerByQ = new Map((session.answers || []).map((a) => [a.questionId, a]));
  const skipped = new Set(session.skippedQuestions || []);
  const lines = [
    `# ${L.title} — ${session.poste || job.title || "Session"}`,
    "",
    `- **${L.date} :** ${new Date(b.date || session.finishedAt || session.createdAt).toLocaleString(lang === "ar" ? "ar" : lang)}`,
    `- **${L.statut} :** ${b.partiel ? L.partial : L.done}`,
    `- **${L.niveau} :** ${session.niveau || session.config?.niveau || "—"} · **${L.type} :** ${session.typeEntretien || session.config?.typeEntretien || "—"}`,
    `- **${L.prog} :** ${summary.answeredCount}/${summary.totalQuestions} ${L.answered}`,
    summary.overallIndicativeScore != null ? `- **${L.score} :** ${summary.overallIndicativeScore}/100` : "",
    "",
    `## ${L.pointsForts}`,
    ...(b.pointsForts.length ? b.pointsForts.map((x) => `- ${tr(x)}`) : ["- —"]),
    "",
    `## ${L.axes}`,
    ...(b.axesAmelioration.length ? b.axesAmelioration.map((x) => `- ${tr(x)}`) : ["- —"]),
    "",
    `## ${L.recos}`,
    ...(b.recommandations.length ? b.recommandations.map((x) => `- ${tr(x)}`) : ["- —"]),
    "",
    `## ${L.details}`,
    "",
  ].filter((l) => l !== "");
  session.questions.forEach((q, i) => {
    const a = answerByQ.get(q.id);
    lines.push(`### ${L.question} ${i + 1}${q.source === "llm" ? " (IA)" : ""}${q.isFollowUp ? ` — ${L.relance}` : ""}`);
    lines.push("");
    lines.push(`**Q :** ${q.question}`);
    lines.push("");
    const idealMap = Array.isArray(b.idealExamples)
      ? Object.fromEntries(b.idealExamples.filter((e) => e?.questionId).map((e) => [e.questionId, e.exemple]))
      : (b.idealExamples || {});
    const idealTxt = idealMap[q.id] || buildIdealExample(q, session, a || null);
    if (idealTxt) lines.push(`**${L.ideal} :** ${idealTxt}`, "");
    if (a?.answer) {
      lines.push(`**R :** ${a.answer}`);
      lines.push("");
      if (a.evaluation) {
        lines.push(`**${L.score} :** ${a.evaluation.overallScore}/100 — ${a.evaluation.band}`);
        lines.push("");
        if (a.followUp?.question) lines.push("", `**${L.relance} :** ${a.followUp.question}`, a.followUpAnswer ? `\n**R (${L.relance}) :** ${a.followUpAnswer}` : "");
      }
    } else if (skipped.has(q.id)) {
      lines.push(`**${L.passed}**`, "");
    } else {
      lines.push(`**${L.noAnswer}**`, "");
    }
  });
  lines.push("---", L.footer);
  return lines.join("\n");
}
