/**
 * Seed script – injecte un dataset réaliste et générique au premier démarrage.
 * 
 * Exécution :  node backend/src/scripts/seed.js
 * ou depuis la racine :  npm run seed  (après avoir ajouté la commande dans package.json).
 * 
 * La seed est conçue pour être idempotente : si des données existent déjà,
 * rien n'est écrasé. Elle insère seulement si les tables sont vides.
 */

import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(here, "..", "..", "data");

// S'assurer que le dossier data/ existe (même chose que dans store.js)
mkdirSync(DATA_DIR, { recursive: true });

const DB_FILE = join(DATA_DIR, "sessions.sqlite");
const db = new DatabaseSync(DB_FILE);

// Création des tables si elles n'existent pas (même schéma que store.js)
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
`);

// Helper: n'insère que si la table est vide
function ensureEmpty(tableName) {
  const count = db.prepare(`SELECT COUNT(*) AS n FROM ${tableName}`).get().n;
  return count === 0;
}

// ---------------------------------------------------------------------------
// 1) Deux profils de CV réalistes (stockés en JSON pour le champ profil_resume)
// ---------------------------------------------------------------------------

const cvProfiles = {
  engINSAIDev: {
    id: "cv-insai-001",
    title: "Ingénieur IA / Data Science",
    company: "—",
    dates: "2021 – 2024",
    location: "Paris, France",
    summary: "Expert en apprentissage profond et traitement du langage naturel, j'ai conçu et déployé plusieurs systèmes de recommandation et de classification à grande échelle. Ma pile technique comprend Python, PyTorch, scikit-learn, Apache Airflow et Google Cloud AI. J'ai dirigé des projets de A à Z de la collecte de données au déploiement en production via Docker et Kubernetes.",
    experiences: [
      {
        title: "Lead IA & Data Science",
        company: "TechNova Paris",
        dates: "2022 – 2024",
        description: "Architecture et déploiement de pipelines MLOps pour la prédiction de churn client, réduction de 23 % du taux de désabonnement. Création de modèles de recommandation basés sur les embeddings texte avec Faiss et PyTorch.",
        technologies: ["Python", "PyTorch", "scikit-learn", "Apache Airflow", "Docker", "Kubernetes", "GCP AI Platform"],
      },
      {
        title: "Data Scientist",
        company: "DataMind Labs",
        dates: "2021 – 2022",
        description: "Analyse exploratoire de données et feature engineering sur des jeux de données clients de plus de 5 M d'enregistrements. Construction de modèles de segmentation et de scoring de satisfaction via des méthodes mixtes (regresion logistique + clustering K-means).",
        technologies: ["Python", "Pandas", "NumPy", "scikit-learn", "Matplotlib", "Seaborn"],
      },
    ],
    education: [
      { degree: "Master Data Science", school: "Université Paris-Saclay", year: "2021" },
      { degree: "Ingénieur Centrale", school: "CentraleSupélec", year: "2019" },
    ],
    skills: ["Python", "PyTorch", "scikit-learn", "TensorFlow", "Apache Airflow", "Docker", "Kubernetes", "Git", "SQL", "AWS SageMaker"],
  },
  devFullStack: {
    id: "cv-fullstack-001",
    title: "Développeur Full-Stack",
    company: "—",
    dates: "2019 – 2023",
    location: "Lyon, France",
    summary: "Développeur full-stack passionné par la conception d'interfaces réactives et d'API robustes. Expérience significative avec React, Node.js, TypeScript et des architectures micro-services. Forte capacité à collaborer avec des équipes pluridisciplinaires et à livrer des produits de qualité dans des environnements Agile.",
    experiences: [
      {
        title: "Full-Stack Developer",
        company: "WebFactory Lyon",
        dates: "2021 – 2023",
        description: "Développement d'applications web de gestion de projet avec React (TypeScript) et Node.js (Express). Conception d'API RESTful avec authentification JWT et gestion des permissions. Amélioration des performances frontend (Lighthouse score de 92/100).",
        technologies: ["React", "TypeScript", "Node.js", "Express", "Redux", "REST", "JWT", "Webpack", "Lighthouse"],
      },
      {
        title: "Junior Developer",
        company: "StartUp Garage",
        dates: "2019 – 2021",
        description: "Maintenance et évolution d'un site e-commerce en React & Node.js. Corrections de bugs, ajout de fonctionnalités client et optimisation SEO. Participation aux revues de code et au déploiement continu avec GitHub Actions.",
        technologies: ["React", "JavaScript", "Node.js", "Express", "HTML5", "CSS3", "Git"],
      },
    ],
    education: [
      { degree: "Bachelor Informatique", school: "École Centrale de Lyon", year: "2019" },
    ],
    skills: ["React", "TypeScript", "Node.js", "Express", "Redux", "REST", "JWT", "HTML5", "CSS3", "Git", "SQL", "CSS", "Webpack"],
  },
};

// ---------------------------------------------------------------------------
// 2) Deux fiches de poste détaillées
// ---------------------------------------------------------------------------

const jobDescriptions = {
  insaiPoste: {
    id: "jd-insai-001",
    title: "Ingénieur IA",
    company: "TechNova Paris",
    description: `Nous recherchons un·e Ingénieur·e IA pour renforcer notre équipe de R&D. Tu concevras, entraîneras et déployeras des modèles de machine learning en production. Ton travail portera sur le traitement du langage naturel, la vision par ordinateur et la construction de pipelines MLOps. Tu travailleras en étroite collaboration avec des ingénieurs logiciel·le·s et des chercheurs pour transformer des prototypes en services fiables et évolutifs.

    Exigences clés :
    - Expérience confirmée en développement de modèles de deep learning (PyTorch ou TensorFlow).
    - Maîtrise du langage Python et des bibliothèques scientifiques.
    - Expérience avec les pipelines de données et le déploiement via Docker/Kubernetes.
    - Solides connaissances en traitement du langage naturel ou en vision par ordinateur (un atout majeur).
    - Capacité à expliquer des concepts techniques à des non-spécialistes.`,
    responsabilites: [
      "Concevoir et entraîner des modèles de ML sur de grands jeux de données.",
      "Développer des pipelines ETL et MLOps avec Docker et Kubernetes.",
      "Recherche et prototypage de nouvelles approches IA (NLP, CV).",
      "Déployer et surveiller les modèles en production.",
      "Accompagner les équipes produit sur les choix architecturaux IA.",
    ],
    qualifications: [
      "Master en Data Science, IA ou domaine connexe.",
      "Expérience professionnelle de 3 ans minimum en développement de modèles.",
      "Solide maîtrise de Python et des frameworks ML.",
      "Expérience de déploiement en production (conteneurs, orchestration).",
    ],
    competences: ["Python", "PyTorch", "TensorFlow", "scikit-learn", "Apache Airflow", "Docker", "Kubernetes", "Git"],
  },
  fullstackPoste: {
    id: "jd-fullstack-001",
    title: "Développeur Full-Stack",
    company: "WebFactory Lyon",
    description: `Nous recherchons un·e Développeur·se Full-Stack pour intervenir sur notre plateforme de gestion de projets internes. Tu seras responsable du développement complet des nouvelles fonctionnalités, de la base de données jusqu'à l'interface utilisateur. Tu travailleras avec une équipe de 5 dévelop·euse·s dans un environnement Agile, en utilisant React TypeScript pour le frontend et Node.js pour le backend.

    Exigences clés :
    - Maîtrise de React avec TypeScript et de Node.js (Express ou NestJS).
    - Expérience avec la conception d'API RESTful et de bases de données relationnelles.
    - Sens du détail pour la qualité code et les performances front-end.
    - Capacité à prendre du recul et à proposer des améliorations architecturales.`,
    responsabilites: [
      "Développer de nouvelles fonctionnalités sur la plateforme de gestion de projets.",
      "Concevoir et maintenir les API backend (REST/GraphQL).",
      "Participer aux revues de code et au mentorat des juniors.",
      "Optimiser les performances frontend et l'expérience utilisateur.",
      "Contribuer à l'amélioration continue des processus de déploiement.",
    ],
    qualifications: [
      "Expérience professionnelle de 2 ans minimum en développement full-stack.",
      "Maîtrise confirmée de React (hooks, TypeScript) et Node.js.",
      "Connaissance des bases de données SQL (PostgreSQL).",
      "Expérience avec les outils de test automatisés (Jest, React Testing Library).",
    ],
    competences: ["React", "TypeScript", "Node.js", "Express", "PostgreSQL", "Git", "Jest", "HTML5", "CSS3"],
  },
};

// ---------------------------------------------------------------------------
// 3) Une session d'entretien complète déjà évaluée (pour les démonstrations)
// ---------------------------------------------------------------------------

const interviewSessionDemo = {
  id: "seed-demo-eval-001",
  status: "completed",
  statut: "TERMINEE",
  createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), // il y a 30 jours
  finishedAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(), // il y a 20 jours
  restartCount: 0,
  questions: [
    {
      id: "demo-q1",
      category: "hr",
      question: "Parlez-moi de vous et de votre parcours.",
      rationale: "Ouverture classique.",
      evidence: {},
      source: "deterministic",
      isFollowUp: false,
    },
    {
      id: "demo-q2",
      category: "technical",
      question: "Détaillez votre expérience React et TypeScript.",
      rationale: "Fond technique.",
      evidence: { skill: "React" },
      source: "deterministic",
      isFollowUp: false,
    },
    {
      id: "demo-q3",
      category: "behavioral",
      question: "Décrivez un projet difficile mené en équipe.",
      rationale: "STAR.",
      evidence: {},
      source: "deterministic",
      isFollowUp: false,
    },
  ],
  answers: [
    {
      questionId: "demo-q1",
      answer: "Je m'appelle Jane Doe et j'ai 6 ans d'expérience en développement full-stack, spécialisée en React et Node.js. J'ai travaillé sur plusieurs applications de gestion de projet et j'aime particulièrement la conception d'interfaces réactives et performantes.",
      evaluation: {
        overallScore: 72,
        band: "Répétition solide",
        source: "deterministic",
        disclaimer: "Score indicatif issu du seul texte de la réponse.",
        criteria: {},
        strengths: ["Répond directement à la question.", "Structure claire : contexte, mission, action, résultat."],
        weaknesses: [],
        suggestions: [],
        improvedExample: "",
        followUp: null,
      },
      followUp: null,
      followUpAnswer: null,
      followUpEvaluation: null,
      answeredAt: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      questionId: "demo-q2",
      answer: "J'ai utilisé React avec TypeScript pour construire des interfaces d'application complets, en utilisant des hooks (useState, useEffect, useReducer) pour la gestion d'état. J'ai aussi développé des API REST avec Node.js et Express, en mettant en place une authentification JWT et une gestion des permissions fine.",
      evaluation: {
        overallScore: 68,
        band: "Bon niveau",
        source: "deterministic",
        disclaimer: "Score indicatif issu du seul texte de la réponse.",
        criteria: {},
        strengths: ["Mentionne des technologies précises (React, TS, Node, Express, JWT).", "Donne des exemples concrets d'utilisation des hooks."],
        weaknesses: ["Peut aller plus en détail sur l'optimisation des performances."],
        suggestions: ["Pratiquer les memoïsation avec useMemo.", "Étudier le lazy loading des composants."],
        improvedExample: "Utilisez useMemo pour mémoïser les calculs coûteux et reducez les re-renders inutiles.",
        followUp: "Quelles stratégies utilises-tu pour optimiser les performances de tes composants React ?",
        followUpAnswer: null,
        followUpEvaluation: null,
        answeredAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString(),
      },
      followUp: "Quelles stratégies utilises-tu pour optimiser les performances de tes composants React ?",
      followUpAnswer: null,
      followUpEvaluation: null,
      answeredAt: new Date(Date.now() - 27 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      questionId: "demo-q3",
      answer: "Dans un projet d'équipe à 3 personnes, nous devions livrer une application de suivi des objectifs en 4 semaines. J'ai pris la responsabilité de définir l'architecture des composants React et de setter les conventions TypeScript. Nous avons livré à temps, mais j'ai réalisé que la communication sur les décisions techniques manquait de structure.",
      evaluation: {
        overallScore: 61,
        band: "Satisfaisant",
        source: "deterministic",
        disclaimer: "Score indicatif issu du seul texte de la réponse.",
        criteria: {},
        strengths: ["A clairement défini sa rôle et responsabilité.", "Livraison dans les délais impartis."],
        weaknesses: ["Communication interne lacunaire sur les choix techniques.", "Pas de procédure de revue de code formelle."],
        suggestions: ["Mettre en place des points de cadence hebdomadaires et des revues de code structurées.", "Utiliser un outil de gestion de projet (ex: Jira) pour tracer les décisions."],
        improvedExample: "Organisez des points de cadence hebdomadaires de 15 min et utilisez des modèles de documentation des décisions architecturale (ADR).",
        followUp: null,
        followUpAnswer: null,
        followUpEvaluation: null,
        answeredAt: new Date(Date.now() - 26 * 24 * 60 * 60 * 1000).toISOString(),
      },
      followUp: null,
      followUpAnswer: null,
      followUpEvaluation: null,
      answeredAt: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ],
  skippedQuestions: [],
  config: {
    langue: "fr",
    niveau: "Confirmé",
    typeEntretien: "Mixte",
    nbQuestions: 3,
    poste: "Développeur Full-Stack",
    fichePoste: "Développeur Full-Stack React TypeScript · WebFactory Lyon",
    cvText: "",
    useLlm: false,
    dynamicLlm: false,
  },
  poste: "Développeur Full-Stack",
  fichePoste: "Développeur Full-Stack React TypeScript · WebFactory Lyon",
  niveau: "Confirmé",
  typeEntretien: "Mixte",
  nbQuestionsMax: 3,
  langue: "fr",
  progression: 100,
};

// ---------------------------------------------------------------------------
// 4) Insertion dans la base (idempotente)
// ---------------------------------------------------------------------------

let inserted = 0;

// Insérer les profils CV s'il n'y en a pas déjà
if (ensureEmpty("sessions")) {
  // On n'insère pas les CV directement en BDD (ce sont des références), mais on s'assure
  // que les data de départ sont présentes. Les CV sont référencés par le seed demo plus bas.
  inserted += 0;
}

// Note : les fiches de poste sont stockées dans le champ `fiche_poste` des sessions,
// pas dans une table séparée. On passe directement à l'insertion de la session.
if (ensureEmpty("sessions")) {
  // Création des tables si besoin (déjà faites par store.js au premier démarrage)
  // Mais on réutilise le même schéma ; on insère juste la session.
  const now = Date.now();
  const baseSession = {
    ...interviewSessionDemo,
    config: {
      ...interviewSessionDemo.config,
      nbQuestionsMax: interviewSessionDemo.questions.length,
    },
    poste: "Développeur Full-Stack",
    fichePoste: "Développeur Full-Stack React TypeScript · WebFactory Lyon",
    niveau: "Confirmé",
    typeEntretien: "Mixte",
    nbQuestionsMax: 3,
    langue: "fr",
    progression: interviewSessionDemo.answers.length,
  };

  // On insère la session avec ses réponses et évaluations
  db.prepare(`
    INSERT INTO sessions (id, poste, fiche_poste, profil_resume, niveau, type_entretien,
      nb_questions_max, langue, progression, statut, created_at, finished_at,
      questions_json, job_analysis_json, matching_json, extra_json)
    VALUES (@id,@poste,@fiche,@profil,@niveau,@type,@nbmax,@langue,@prog,@statut,@created,@finished,
      @questions,@job,@matching,@extra)
  `).run({
    id: baseSession.id,
    poste: baseSession.poste,
    fiche: baseSession.fichePoste,
    profil: JSON.stringify({ experiences: [], education: [], skills: [] }), // pas de CV extrait dans le seed
    niveau: baseSession.niveau,
    type: baseSession.typeEntretien,
    nbmax: baseSession.nbQuestionsMax,
    langue: baseSession.langue,
    prog: baseSession.progression,
    statut: baseSession.status,
    created: baseSession.createdAt,
    finished: baseSession.finishedAt || null,
    questions: JSON.stringify(baseSession.questions || []),
    job: null, // pas de jobAnalysis dans ce seed simplifié
    matching: null,
    extra: JSON.stringify({
      restartCount: baseSession.restartCount || 0,
      skippedQuestions: baseSession.skippedQuestions || [],
      matchScore: null,
      config: baseSession.config,
    }),
  });

  // Insérer les échanges (réponses + évaluations)
  let numero = 1;
  for (const ans of baseSession.answers) {
    db.prepare(`
      INSERT INTO echanges (session_id, numero, question, reponse, est_passee, feedback, score, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(baseSession.id, numero,
        ans.questionId ? baseSession.questions.find((q) => q.id === ans.questionId)?.question || "Q1" : "Q1",
        ans.answer,
        1, // est_passee
        JSON.stringify({
          evaluation: ans.evaluation,
          followUp: ans.followUp ? { question: ans.followUp.question } : null,
          followUpAnswer: ans.followUpAnswer,
          followUpEvaluation: ans.followUpEvaluation,
          skipped: false,
        }),
        ans.evaluation?.overallScore || null,
        ans.answeredAt || baseSession.createdAt,
    );
    numero++;
  }

  inserted++;
}

// ---------------------------------------------------------------------------
// 5) Résumé
// ---------------------------------------------------------------------------

console.log(`[seed] Terminé. Sessions insérées : ${inserted}`);
console.log(`[seed] Base de données : ${DB_FILE}`);
console.log(`[seed] Pour réinitialiser et ré-eseed : supprimez ${DB_FILE} et relancez ce script.`);

export { cvProfiles, jobDescriptions, interviewSessionDemo };