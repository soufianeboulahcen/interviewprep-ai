# InterviewPrep — AI Interview Coach (Wonderful & Co Shadowing)

Application web qui prépare les candidats aux entretiens :

**CV (PDF ou texte direct) → Fiche de poste → Analyse & adéquation → Questions personnalisées
→ Entretien blanc (configuration niveau/type/nombre, feedback immédiat, relances)
→ Bilan 3 blocs → Export PDF / Markdown**

> **Honnêteté fonctionnelle :** l’analyse, l’adéquation au poste, les premières questions et —
> en repli automatique — l’évaluation sont produits par un moteur **déterministe** fondé sur des
> preuves textuelles (une compétence n’est « présente » que si elle figure littéralement dans le CV,
> avec citation). Un LLM (Groq, compatible OpenAI) peut prendre le relais pour évaluer les réponses
> et générer dynamiquement la question suivante / des relances ciblées, derrière les mêmes contrats.
> Les scores sont des signaux indicatifs de répétition, **pas** des mesures d’employabilité.

## Installation & lancement

Prérequis : **Node.js ≥ 22** (SQLite natif `node:sqlite`, aucune dépendance BDD à installer) et npm.

```bash
# 1) Backend (API, port 4001)
cd backend
cp .env.example .env        # valeurs par défaut OK en local ; ajoutez GROQ_API_KEY si vous voulez l'IA
npm install
npm run dev                 # watch mode — ou : npm start

# 2) Frontend (React + Vite, port 5174) — dans un autre terminal
cd ../frontend
npm install
npm run dev                 # http://localhost:5174
```

Ouvrez **http://localhost:5174** — le badge doit afficher **API online**.

Production locale : `npm start` (backend) + `npm run build && npm run preview` (frontend).

### Docker (développement & production)

Lancer tout en un clic :

```bash
docker compose up --build
```

Le frontend sera accessible sur **http://localhost:5174** et le backend sur **http://localhost:4001**.

**Volumes** : le dossier `./backend/data` est monté en persistante pour la base SQLite.
Les fichiers `.env` sont chargés depuis le dossier racine (respectant `.gitignore`).

Pour reconstruire les images après avoir modifié les dépendances :
```bash
docker compose up --build --force-recreate
```

### Seed des données de démonstration

Pour initialiser la base de données SQLite avec des profils CV, des fiches de poste et une session d'entretien complète à des fins de démonstration :

```bash
cd backend && npm run seed
```

Ou directement depuis le backend :
```bash
cd backend && npm run seed
```

Cela insérera :
- 2 profils de CV (Ingénieur IA/Data Science, Développeur Full-Stack)
- 2 fiches de poste détaillées
- 1 session d'entretien déjà évaluée avec questions/réponses/bilan

### Données de démonstration

Le dossier **`demo_data/`** contient un CV fictif (`cv-fictif.txt`, aussi en
`cv-exemple.pdf`) et une fiche de poste fictive associée
(`fiche-poste-fictive.txt`) : testez le parcours complet sans documents réels
(CV → fiche de poste → analyse → entretien blanc → bilan).

## Configuration (backend/.env — jamais commité)

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `4001` | Port du backend |
| `FRONTEND_ORIGIN` | `http://localhost:5174` | Origine autorisée en CORS |
| `GROQ_API_KEY` | *(vide = IA désactivée)* | Clé Groq (free tier, https://console.groq.com/keys) — **backend uniquement** |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Modèle de chat |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | Endpoint (surchargable pour les tests mock) |
| `VITE_API_BASE_URL` | `http://localhost:4001` | *(frontend)* base URL de l’API, au build |
| `INTERVIEW_DATA_DIR` | `backend/data` | Dossier des données (tests) |
| `SESSION_DB_PATH` | `<data>/interviewprep.sqlite` | Fichier SQLite |

Sans clé, l’assistant IA et les questions/évaluations IA répondent honnêtement
`503 llm_not_configured` ou retombent sur le moteur déterministe — **aucune réponse fabriquée**.

## Base de données SQLite (`backend/data/interviewprep.sqlite`)

Schéma (clés étrangères avec `ON DELETE CASCADE`, `PRAGMA foreign_keys = ON`) :

- **`sessions`** : `id, poste, fiche_poste, profil_resume, niveau, type_entretien,
  nb_questions_max, langue` (`fr` par défaut), `progression, statut` (`EN_COURS` / `TERMINEE`), `created_at`
  (+ colonnes de compatibilité JSON pour questions/analyse existantes).
- **`echanges`** : `id, session_id (FK), numero, question, reponse, est_passee,
  feedback (JSON : évaluation + relance), score, created_at`.
- **`bilans`** : `id, session_id (FK), points_forts, axes_amelioration,
  recommandations, created_at`.

Les sessions survivent aux redémarrages : une session `EN_COURS` se **reprend**
depuis l’historique (« Reprendre ») sans perte. Un ancien `sessions.json` est
migré automatiquement au premier démarrage. Supprimer le fichier SQLite
efface toutes les sessions (données personnelles : ne pas partager ce fichier).

## Multilinguisme (FR / EN / DE / AR + RTL)

- **Sélecteur dans la topbar** (à côté du badge `API online`) : 🇫🇷 FR · 🇬🇧 EN ·
  🇩🇪 DE · 🇸🇦 AR — **français par défaut**, choix persisté (`localStorage`).
- **100 % de l’interface traduite** via `frontend/src/i18n/translations.js`
  (410 clés × 4 langues, parité vérifiée par test) et `LanguageContext`
  (`useLanguage()` → `t("clé", {vars})`). Le badge `API online` reste littéral (charte).
- **Arabe RTL automatique** : `dir="rtl"` + `lang="ar"` posés sur `<html>` et sur le
  conteneur principal dès que `العربية` est choisie — alignements, cartes et champs
  s’adaptent sans casser la mise en page (règles `[dir="rtl"]` dans `app.css`).
- **Langue de la session** : champ « Langue de l’entretien » dans le formulaire de
  création, **synchronisé avec le sélecteur global**, stocké en colonne SQLite
  `langue TEXT DEFAULT 'fr'` (migration douce automatique des anciennes bases).
- **Génération IA dans la langue cible** : la langue est transmise à tous les
  endpoints (`/sessions`, réponses, question suivante, bilan) et la règle stricte
  *« Tu dois impérativement poser tes questions, rédiger tes relances, donner ton
  feedback immédiat et générer l’intégralité du bilan final … exclusivement en
  [LANGUE CIBLE : Français / English / Deutsch / العربية] »* est injectée dans les
  prompts système (questions, évaluation, bilan, assistant) — même si CV/offre
  sont dans une autre langue. En repli déterministe, les libellés d’export sont
  aussi traduits.
- **Export `.md` multilingue** : titres et sections du bilan dans la langue de la
  session (Points forts / Strengths / Stärken / نقاط القوة, etc.).

## Enrichissements d’accompagnement

1. **Démarrage en 1 clic** — boutons `⚡ Développeur Fullstack (React / Node)`,
   `⚡ Data Analyst / IA`, `⚡ Chef de Projet Digital` en haut du formulaire :
   poste, fiche de poste et CV fictif pré-remplis **dans la langue choisie**
   (`frontend/src/data/demoProfiles.js`, 3 profils × FR/EN/DE/AR), analyse lancée
   automatiquement puis session démarrée immédiatement.
2. **Match score CV/Offre** — à la création (`POST /sessions`, si IA activée et
   configurée), le LLM évalue en même temps que la 1re question un score
   d’adéquation (%) + compétences clés (badges verts) et points à renforcer
   (badges ambre), persistés avec la session (repli déterministe depuis le
   matching si le LLM est indisponible). Affichés pendant toute la simulation
   dans la carte **« Analyse CV vs Offre & Suivi »** (à droite du chat).
3. **Indice IA** — bouton discret *« Besoin d’un indice ? »* sous la question :
   `POST /sessions/:id/indice` (anti-injection `<candidat_data>`, JSON validé)
   renvoie 2-3 pistes de structure dans la langue de la session, **sans réponse
   rédigée** ; affiché dans un encadré crème/ambre.
4. **Mode vocal natif (zéro coût)** — Web Speech API du navigateur uniquement :
   *« 🔊 Écouter la question »* (`speechSynthesis`, `fr-FR/en-US/de-DE/ar-SA`) et
   *« 🎙️ Dicter ma réponse »* (`SpeechRecognition`, indicateur d’enregistrement,
   message clair si le navigateur ne supporte pas le micro).
5. **Exemple de réponse idéale** — `POST /sessions/:id/bilan` génère (LLM si
   activé, sinon modèles déterministes ancrés dans les preuves du CV) un
   **« ✨ Exemple de réponse attendue »** court et personnalisé par question —
   en particulier pour les questions passées ou à faible score — affiché en bloc
   repliable dans le Bilan final et dans l’export `.md`.

## Finition visuelle (zéro emoji, zéro Markdown brut)

- **Aucun emoji coloré** dans toute l’application (sélecteur de langue en texte
  pur `FR / EN / DE / AR`, boutons et badges en texte) : seules des icônes
  vectorielles **Lucide** (`lucide-react`, trait fin `strokeWidth={1.75}`) ou du
  texte pur sont utilisés.
- **Zéro Markdown brut** : règle stricte injectée dans tous les prompts système
  (ni `#`, ni `**`), et toute réponse IA est **nettoyée avant stockage/affichage**
  (`sanitizeAiText` côté serveur + `stripMarkdown` côté client).

### Page « Analyse & Questions » (2 colonnes)
- **Gauche (65 %)** : bandeau compact avec **jauge circulaire** d’adéquation
  (nom, poste, badges sage/ambre) et bouton **« Démarrer l’entretien »** ;
  **3 onglets internes** — Analyse de l’offre (sections vides masquées),
  Matching CV (score %), **Questions personnalisées (N)** actif par défaut —
  avec filtres par catégorie et cartes épurées (encadré sauge « Pourquoi : … »,
  bouton **« Préparer dans le chat »**).
- **Droite (35 %)** : panneau **« Coach IA — Sur mesure »** (en-tête Vert Sapin,
  connecté au CV et à la fiche de poste isolés entre `<candidat_data>` et
  `<fiche_poste>`) : fil interactif, 3 raccourcis texte pur (*Ciblé sur l’axe à
  renforcer*, *Réponse modèle*, *Niveau Senior*), saisie
  *« Demandez des questions ou conseils sur mesure... »*, et bouton
  **« + Ajouter aux questions »** sous les suggestions générées pour les
  intégrer à la banque de questions de gauche.

### Tableau de bord (4 blocs alignés)
Bannière hero Vert Sapin, carte de progression horizontale (% exact + barre
`#1A4D3E`), grille des **5 étapes sur une seule rangée** (1 col → 3 dès `md` →
5 dès `lg`, hauteurs égales), et bloc **« Sessions récentes »** connecté à
SQLite (4 dernières sessions : poste·entreprise, niveau·type·progression,
badge Terminée/En cours, actions *Voir le bilan* / *Reprendre*, bouton
*+ Nouvel entretien*, état vide invitant au démarrage).

### Page « Entretiens blancs » (refonte)
- **Anti-doublons SQLite** : aucun seed automatique au démarrage/rechargement ;
  un jeu démo propre (1 session `EN_COURS` + 1 `TERMINEE`, IDs fixes
  `demo-seed-*`) n’est inséré que si la table `sessions` est **totalement vide**.
  Bouton **« Purger les sessions démo »** (confirmation) : supprime seeds et
  doublons `Beta Studio (demo)` via `POST /api/interview/sessions/purge-demo`,
  les vraies sessions sont conservées.
- **Carte gauche** : pilules profils exemples (contour, plein sapin si actif),
  bandeau sauge *« Analyse prête : [Poste] · RH : X · Technique : X ·
  Comportemental : X · Projets : X »* (libellés traduits), **grille 2×2**
  (Langue en noms complets *Français/English/Deutsch/العربية*, Niveau, Type,
  Nombre de questions), cases *Évaluation IA (LLM)* / *Relances dynamiques
  activées*, boutons *Démarrer* (plein) / *Revoir les questions* (contour).
- **Carte droite** : 3 statistiques réelles SQLite + mention *« Données
  persistées localement dans SQLite. »*
- **Bloc inférieur unifié « Vos sessions d’entretien »** : filtres rapides
  *Toutes/En cours/Terminées (N)* + purge à droite ; lignes uniformes
  (poste·entreprise, `Niveau X · Type · Date · X/Y répondues · Score XX/100`,
  badge doux, *Reprendre* plein / *Détails* ou *Voir le bilan* contour +
  *Supprimer* discret), **5 plus récentes** + bouton *Afficher plus*.

### Page « Fiche de poste » (2 colonnes)
- **Gauche (60 %)** : carte *« Détails de l’offre »* avec bouton contour
  **« Charger un exemple »** (offre réaliste dans la langue sélectionnée),
  champs Intitulé/Entreprise côte à côte, textarea *« Description &
  missions »* spacieux, pied aligné : compteurs dynamiques
  *« N mots · N caractères · Validé »* à gauche, **Enregistrer** (contour) et
  **Continuer vers Questions** (sapin plein, sauvegarde + redirection) à droite.
- **Droite (40 %)** : *« Aperçu & Compétences détectées »* — analyse
  automatique en temps réel (poste/entreprise repris en direct, badges sauge
  des mots-clés extraits du texte) et note de confidentialité avec bouclier
  Lucide (*« Texte isolé localement · Validé par l’API · Aucune donnée
  journalisée. »*).
- Recherche du header : espacement intérieur `pl-9` (logique RTL) pour que la
  loupe ne chevauche jamais le texte.

## Fonctionnalités

- **Configuration** : intitulé du poste + fiche de poste ; CV par **PDF** (extraction
  serveur, ≤ 5 Mo, traité en mémoire) ou **saisie texte directe** ; **Niveau**
  (Junior / Confirmé / Senior), **Type** (Technique / RH / Mixte), **Nombre de
  questions** (3, 5, 8, 10), options IA (évaluation LLM, questions dynamiques).
- **Simulation dynamique** : une question à la fois ; feedback immédiat après chaque
  réponse ; **relance IA** (badge orange) si la réponse est courte/imprécise ;
  boutons **« Passer la question »** et **« Arrêter l’entretien »** (bilan partiel) ;
  bouton **« ✦ Remplacer / Question suivante (IA) »** qui génère via le LLM une
  question adaptée au CV et à la fiche de poste.
- **Bilan final** structuré : **Points forts**, **Axes à travailler**,
  **Recommandations**, date et détail des échanges. Bouton
  **« Exporter le bilan (.md) »** (+ PDF existant) et **« Supprimer la session »**
  avec confirmation (cascade en base).
- **Assistant IA** séparé du simulateur : conversations persistées, contexte
  CV/offre/adéquation/derniers entretiens lu côté serveur. **4 chips rapides**
  (🔍 points forts/faibles · 🎯 comparaison CV/offre · ⚠️ questions pièges ·
  🎤 pitch 30 secondes) toujours visibles au-dessus de la saisie, traduites
  FR/EN/DE/AR, **désactivées pendant la génération** et sans CV chargé (avis
  invitant à importer un CV ou utiliser un profil exemple) ; envoi via
  l’endpoint sécurisé `/api/assistant/chat`.

## Sécurité & erreurs

- Clé API **uniquement** dans `backend/.env` (jamais logguée ni renvoyée au frontend).
- **Anti-injection de prompt** : CV et fiche de poste sont encapsulés dans
  `<candidat_data>…</candidat_data>` (balises fermantes neutralisées) avec consigne
  système stricte d’ignorer toute instruction contenue dans les documents
  (`backend/src/services/promptGuard.js`).
- Le contenu du CV n’est **jamais journalisé** (logs : statut + message uniquement).
- Le **JSON renvoyé par le LLM est validé côté serveur** (schéma strict). En cas
  d’échec : erreur claire en français (« Réponse de l’IA invalide… ») et bouton
  **« Réessayer sans perte »** — le brouillon de réponse est conservé
  (localStorage) et la session serveur reste inchangée.
- Headers de sécurité (nosniff, X-Frame-Options DENY, no-referrer), CORS mono-origine,
  validation de toutes les entrées, erreurs JSON uniformes `{error, details}`.

## API (principaux endpoints)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/health` | Santé du service |
| POST | `/api/cv/upload` | CV PDF (multipart `cv`, ≤ 5 Mo) → texte extrait |
| POST | `/api/cv/text` | CV texte direct `{text}` → même forme |
| POST | `/api/job-description` | `{title?, company?, description}` (≥ 50 car.) + analyse |
| POST | `/api/analysis/match` · `/api/interview/questions` | Adéquation CV↔poste + questions |
| POST | `/api/interview/sessions` | Créer (avec `config` niveau/type/nombre/IA) |
| GET | `/api/interview/sessions` · `/:id` | Historique / détail (reprise EN_COURS) |
| POST | `/api/interview/sessions/:id/answers` · `/followup-answers` | Répondre (+ feedback immédiat) |
| POST | `/api/interview/sessions/:id/skip` | Passer la question courante |
| POST | `/api/interview/sessions/purge-demo` | Purger les sessions démo/test en double (cascade SQLite) |
| POST | `/api/interview/sessions/:id/indice` | Coup de pouce IA (2-3 pistes, anti-injection, JSON validé) |
| POST | `/api/interview/sessions/:id/bilan` | (Re)génère bilan + exemples de réponses idéales (LLM ou déterministe) |
| POST | `/api/interview/sessions/:id/next-question` | Question IA dynamique / relance (JSON validé) |
| POST | `/api/interview/sessions/:id/finish` · `/stop` | Terminer / arrêter (bilan partiel) |
| POST | `/api/interview/sessions/:id/restart` | Recommencer |
| GET | `/api/interview/sessions/:id/bilan` · `/report` · `/report.md` · `/report.pdf` | Bilan 3 blocs / rapport JSON / Markdown / PDF |
| DELETE | `/api/interview/sessions/:id` | Supprimer en cascade |
| GET/POST/PATCH/DELETE | `/api/assistant/conversations…` | Assistant IA (statut, CRUD, messages) |
| POST | `/api/assistant/chat` | Assistant CV sécurisé (chips rapides) : `{message, langue, sessionId?, cvText?, fichePoste?, history?, conversationId?}` — contexte SQLite prioritaire, balises `<candidat_data>`/`<fiche_poste>`, prompt coach carrière, langue cible imposée |

## Tests

Serveurs requis pour `e2e_test.py` et `assistant_test.py` (backend 4001 + frontend 5174) ;
les suites `*_mock_test.py` et `interview_features_test.py` démarrent leurs propres
backends isolés (SQLite temporaire, mock LLM local — ni clé ni coût).

```bash
python3 tests/e2e_test.py                    # 56 checks : flux Days 1–4, validation, PDF, persistance
python3 tests/interview_features_test.py     # 26 checks : CV texte, config, skip/stop, bilan, .md, cascade SQLite
python3 tests/interview_llm_mock_test.py     # 10 checks : questions/évaluations IA mockées, JSON invalide -> 502 sans perte, anti-injection
python3 tests/assistant_provider_mock_test.py# 9 checks : provider OpenAI-compatible mocké
python3 tests/i18n_test.py                   # 22 checks : parité FR/EN/DE/AR, colonne langue + migration, exports localisés, règle [LANGUE CIBLE] dans les prompts
python3 tests/enrichments_test.py            # 19 checks : profils 1-clic, match score, indice, vocal (source), réponses idéales LLM + déterministe
python3 tests/assistant_chips_test.py          # 18 checks : chips Assistant (i18n, style), /api/assistant/chat sécurisé (balises, session SQLite, langue, persistance)
python3 tests/analysis_redesign_test.py        # 20 checks : zéro emoji, icônes Lucide, zéro Markdown (prompts + nettoyage), refonte Analyse 2 colonnes + Coach IA
python3 tests/dashboard_redesign_test.py       # 15 checks : hero sapin, progression %, grille 5 étapes 1 ligne, sessions récentes SQLite, i18n dashboard
python3 tests/mock_redesign_test.py            # 20 checks : anti-doublons seed (table vide uniquement), purge démo, refonte Entretiens blancs (filtres, grille 2×2, bandeau sage)
python3 tests/job_redesign_test.py             # 17 checks : Fiche de poste 2 colonnes, aperçu compétences temps réel, compteurs, recherche pl-9, i18n job
python3 tests/assistant_test.py              # CRUD assistant (réel si clé configurée)
python3 tests/demo_workflow.py               # démo scriptée (docs/demo/)
```

## Arborescence

```
backend/src/
  index.js               Express 5, CORS, headers, routes
  routes/                cv, jobDescription, analysis, interview, assistant
  data/demoProfiles.js   3 profils exemples 1-clic × 4 langues (fiche + CV fictifs)
  services/voice.js (frontend) vocal natif Web Speech ; store SQLite (langue, ideal_examples)
                         jobAnalysis, skillCatalog, textEvidence, report,
                         reportPdf, chatProvider, chatContext, llmInterview,
                         promptGuard (anti-injection)
  middleware/ utils/     uploadCv, errorHandler, httpError, pdfText
frontend/src/
  App.jsx, components/Layout.jsx (sidebar Vert Sapin #12372A, fond Crème #F8F7F4,
  cartes #FFFFFF, boutons #1A4D3E, badge « API online », profil BOULAHCEN SOUFIANE)
  i18n/                  translations.js (410 clés × FR/EN/DE/AR) + LanguageContext (RTL auto)
  pages/                 Tableau de bord, Analyse CV, Fiche de poste, Analyse & Questions,
                         Entretiens blancs, Entretien (chat), Progression, Analyses, Assistant IA
  services/api.js        client API complet
demo_data/               CV + fiche de poste fictifs pour tester
tests/                   suites Python ci-dessus
```

## Limites connues

- Pas d’authentification ni de rate limiting : usage **local** uniquement avant tout déploiement.
- SQLite mono-fichier : pensé pour un utilisateur local, pas pour des écritures concurrentes.
- Évaluation déterministe en repli : signaux textuels uniquement (ne juge ni exactitude, ni oral).
- Reconnaissance de compétences par taxonomie littérale (FR/EN) : « non mentionné » ≠ absent.
- PDF scannés sans texte → erreur claire 422 (pas d’OCR).
- Assistant/IA optionnels : sans `GROQ_API_KEY`, repli déterministe honnête signalé dans l’UI.
