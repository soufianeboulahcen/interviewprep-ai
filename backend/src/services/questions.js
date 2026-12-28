// Personalized question generation from REAL inputs only:
// every question cites its source (a CV line, a JD requirement, or a
// responsibility) in `rationale`/`evidence`. Nothing about the candidate
// is asserted unless the CV text shows it.

let counter = 0;
function q(category, question, rationale, evidence = {}) {
  counter += 1;
  return { id: `q${counter}`, category, question, rationale, evidence };
}

const CATEGORIES = {
  hr: "RH",
  technical: "Technique",
  behavioral: "Comportemental",
  projects: "Projets & expérience",
  role: "Propre au poste",
};

export function generateQuestions(job, matching) {
  counter = 0;
  const questions = [];
  const role = job.title || "this position";
  const company = job.company ? ` chez ${job.company}` : "";
  const name = matching.candidateName;

  const matchedTech = matching.technical.filter((r) => r.status === "matched");
  const missingTechMandatory = matching.technical.filter((r) => r.status === "missing" && r.level === "mandatory");
  const matchedSoft = matching.soft.filter((r) => r.status === "matched");
  const missingSoft = matching.soft.filter((r) => r.status === "missing");

  // ---------- HR ----------
  questions.push(q("hr",
    `Parlez-moi de vous${name ? `, ${name.split(" ")[0]}` : ""} — et expliquez pourquoi le poste de ${role}${company} vous intéresse.`,
    `Question d’ouverture classique, adaptée au poste visé${job.title ? ` (« ${job.title} »)` : ""}${job.company ? ` chez ${job.company}` : ""}.`,
    { job: job.title ? `Poste visé : ${job.title}` : undefined }));

  questions.push(q("hr",
    `Qu’est-ce qui vous attire le plus dans ce poste de ${role}, et que savez-vous de ${job.company || "l’entreprise"}`,
    "Les recruteurs vérifient tôt la motivation et la connaissance de l’entreprise. Reliez votre réponse à des exigences concrètes de l’offre.",
    { job: job.responsibilities[0] }));

  questions.push(q("hr",
    "Où vous voyez-vous professionnellement dans 2 à 3 ans, et comment ce poste s’inscrit-il dans ce parcours ?",
    "Teste le réalisme de vos ambitions et le risque de départ pour ce poste précis.",
    {}));

  // ---------- Technical (matched skills = proven evidence; missing = honest gap prep) ----------
  for (const r of matchedTech.slice(0, 4)) {
    questions.push(q("technical",
      `Votre CV mentionne ${r.name} — détaillez le travail le plus significatif que vous avez accompli avec cet outil. Qu’est-ce qui a été difficile, et qu’avez-vous appris ?`,
      `Votre CV mentionne ${r.name}, exigence de l’offre. Attendez-vous à des questions de fond, pas seulement des définitions.`,
      { cv: r.cvEvidence, job: r.jobEvidence, skill: r.name }));
  }
  for (const r of missingTechMandatory.slice(0, 3)) {
    questions.push(q("technical",
      `Cette offre exige ${r.name}, mais ce n’est pas mentionné dans votre CV. Comment aborderiez-vous une première tâche réelle avec ${r.name}, et comment comblez-vous cette lacune ?`,
      `${r.name} est une exigence obligatoire de l’offre (« ${truncate(r.jobEvidence, 120)} ») absente de votre CV. Préparez un plan honnête et concret — ne revendiquez pas une expérience que vous n’avez pas.`,
      { job: r.jobEvidence, skill: r.name }));
  }
  if (!matchedTech.length && !missingTechMandatory.length) {
    questions.push(q("technical",
      `Quelles compétences techniques de votre CV sont les plus pertinentes pour un poste de ${role} ? Donnez un exemple concret pour chacune.`,
      "Aucune compétence technique n’a été rapprochée automatiquement de l’offre ; appuyez-vous sur vos éléments les plus forts du CV.",
      {}));
  }

  // ---------- Behavioral ----------
  const behPrompts = {
    "Teamwork": "Décrivez un moment où vous avez dû collaborer étroitement pour livrer quelque chose de difficile. Quel était votre rôle, et quel a été le résultat ?",
    "Communication": "Donnez un exemple : expliquez une idée technique complexe à un public non technique. Comment vous êtes-vous adapté ?",
    "Leadership": "Racontez un moment où vous avez dirigé ou accompagné quelqu’un, ou pris en charge un travail sans qu’on vous le demande.",
    "Problem Solving": "Détaillez le problème le plus difficile que vous avez résolu récemment : comment l’avez-vous décomposé, et comment avez-vous su que la solution fonctionnait ?",
    "Adaptability": "Décrivez un moment où vos priorités ou vos outils ont changé brutalement. Comment vous êtes-vous adapté, et par quoi avez-vous commencé ?",
    "Conflict Resolution": "Racontez un désaccord avec un collègue ou une partie prenante. Comment l’avez-vous résolu ?",
  };
  for (const r of matchedSoft.slice(0, 3)) {
    questions.push(q("behavioral",
      behPrompts[r.name] || `Donnez un exemple concret (Situation–Action–Résultat) illustrant votre ${r.name.toLowerCase()}.`,
      `L’offre demande ${r.name} et votre CV en contient des preuves — préparez une histoire précise.`,
      { cv: r.cvEvidence, job: r.jobEvidence, skill: r.name }));
  }
  for (const r of missingSoft.slice(0, 2)) {
    questions.push(q("behavioral",
      behPrompts[r.name] || `Donnez un exemple concret (Situation–Action–Résultat) illustrant votre ${r.name.toLowerCase()}.`,
      `${r.name} est exigé par l’offre mais absent de votre CV. Préparez un exemple authentique (projets, études, bénévolat) — ou reconnaissez la lacune et expliquez comment vous la comblez.`,
      { job: r.jobEvidence, skill: r.name }));
  }
  if (!matchedSoft.length && !missingSoft.length) {
    questions.push(q("behavioral",
      "Racontez un défi difficile rencontré au travail ou dans un projet. Comment l’avez-vous géré, et quel a été le résultat ?",
      "L’offre n’a pas permis de détecter automatiquement de soft skills ; préparez une solide histoire STAR sur le travail d’équipe ou la résolution de problèmes.",
      {}));
  }

  // ---------- Projects & experience (quoted CV evidence) ----------
  for (const exp of matching.relevantExperience.slice(0, 3)) {
    const snippet = truncate(exp.text, 130);
    questions.push(q("projects",
      `Détaillez cette expérience de votre CV : « ${snippet} » — quel était l’objectif, votre contribution personnelle, et le résultat mesurable ?`,
      `Cette ligne de votre CV est une preuve directement pertinente${exp.relatedSkills.length ? ` (compétences : ${exp.relatedSkills.join(", ")})` : ""}. L’interviewer creusera votre contribution réelle.`,
      { cv: exp.text, skill: exp.relatedSkills.join(", ") || undefined }));
  }
  if (!matching.relevantExperience.length) {
    questions.push(q("projects",
      "Quel projet ou quelle expérience vous rend le plus fier, et qu’y avez-vous fait exactement ?",
      "Aucune expérience directement pertinente détectée dans le texte du CV — préparez-vous à présenter à l’oral votre meilleur travail.",
      {}));
  }

  // ---------- Role-specific (from JD responsibilities) ----------
  for (const resp of job.responsibilities.slice(0, 3)) {
    questions.push(q("role",
      `L’offre mentionne cette responsabilité : « ${truncate(resp, 140)} ». En quoi votre expérience vous prépare-t-elle à l’assumer ?`,
      "Les recruteurs relient votre parcours aux missions réellement listées dans l’offre.",
      { job: resp }));
  }
  if (job.yearsRequired) {
    questions.push(q("role",
      `Ce poste demande environ ${job.yearsRequired} ans d’expérience ou plus. Comment résumeriez-vous l’expérience que vous apportez, la plus proche de cette attente ?`,
      `L’offre mentionne explicitement ${job.yearsRequired} ans d’expérience. Répondez à partir de la chronologie de votre CV — sans l’enjoliver.`,
      { job: `Exigence d’expérience : ${job.yearsRequired} ans ou plus` }));
  }

  return { categories: CATEGORIES, questions };
}

function truncate(s, n) {
  const t = (s || "").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}
