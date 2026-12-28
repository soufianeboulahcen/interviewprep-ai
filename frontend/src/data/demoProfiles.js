// Profils exemples « 1 clic » : intitulé + fiche de poste réaliste + CV fictif détaillé,
// dans les 4 langues de l'interface. Les mots-clés techniques (React, SQL, Agile…)
// restent identiques entre langues pour que l'analyse d'adéquation les reconnaisse.

export const DEMO_PROFILES = {
  fullstack: {
    fr: {
      poste: "Développeur Fullstack (React / Node)", company: "NovaTech (démo)",
      fiche: `Développeur Fullstack (React / Node) — NovaTech
Nous recherchons un développeur fullstack pour notre produit SaaS de gestion d'équipe.
Responsabilités :
- Développer le frontend React / TypeScript et le backend Node.js / Express
- Concevoir des API REST et intégrer PostgreSQL
- Écrire des tests automatisés et participer aux revues de code
Profil requis :
- 3 ans d'expérience React, TypeScript, Node.js et SQL
- Bonnes pratiques Git, CI/CD et travail en équipe Agile / Scrum
- Sens du design et de la performance web
Atouts : Docker, GraphQL, accessibilité.`,
      cv: `Alex Martin — Développeur Fullstack
alex.martin@exemple.fr · Paris
Profil : 4 ans d'expérience React, TypeScript, Node.js. Produits SaaS livrés en Agile.
Expérience :
Développeur Fullstack — CloudTeam (2021-aujourd'hui)
- Application SaaS React / TypeScript (60 écrans), backend Node.js / Express, PostgreSQL
- API REST documentées, authentification JWT, tests Vitest (couverture 80 %)
- Réduction du temps de chargement de 35 % (lazy loading, mise en cache)
- Revues de code, CI/CD GitHub Actions, Docker
Développeur Web — Studio Webly (2020-2021)
- Sites React responsive, intégration Figma, SEO technique
Compétences : React, TypeScript, JavaScript, Node.js, Express, SQL, PostgreSQL, REST API, Git, Docker, Agile, Scrum
Formation : Master Informatique (2020). Anglais courant.`,
    },
    en: {
      poste: "Fullstack Developer (React / Node)", company: "NovaTech (demo)",
      fiche: `Fullstack Developer (React / Node) — NovaTech
We are hiring a fullstack developer for our SaaS team-management product.
Responsibilities:
- Build the React / TypeScript frontend and the Node.js / Express backend
- Design REST APIs and integrate PostgreSQL
- Write automated tests and take part in code reviews
Required profile:
- 3 years of React, TypeScript, Node.js and SQL experience
- Git best practices, CI/CD, Agile / Scrum teamwork
- Eye for design and web performance
Nice to have: Docker, GraphQL, accessibility.`,
      cv: `Alex Martin — Fullstack Developer
alex.martin@example.com · Paris
Profile: 4 years of React, TypeScript, Node.js. SaaS products shipped in Agile teams.
Experience:
Fullstack Developer — CloudTeam (2021-present)
- SaaS app in React / TypeScript (60 screens), Node.js / Express backend, PostgreSQL
- Documented REST APIs, JWT auth, Vitest tests (80% coverage)
- 35% faster page loads (lazy loading, caching)
- Code reviews, GitHub Actions CI/CD, Docker
Web Developer — Studio Webly (2020-2021)
- Responsive React websites, Figma integration, technical SEO
Skills: React, TypeScript, JavaScript, Node.js, Express, SQL, PostgreSQL, REST API, Git, Docker, Agile, Scrum
Education: Master's in Computer Science (2020). Fluent English.`,
    },
    de: {
      poste: "Fullstack-Entwickler (React / Node)", company: "NovaTech (Demo)",
      fiche: `Fullstack-Entwickler (React / Node) — NovaTech
Wir suchen einen Fullstack-Entwickler für unser SaaS-Produkt zur Teamverwaltung.
Aufgaben:
- Frontend in React / TypeScript und Backend in Node.js / Express entwickeln
- REST-APIs entwerfen und PostgreSQL integrieren
- Automatisierte Tests schreiben und an Code-Reviews teilnehmen
Profil:
- 3 Jahre Erfahrung mit React, TypeScript, Node.js und SQL
- Git-Best-Practices, CI/CD, agile Zusammenarbeit (Scrum)
- Gespür für Design und Web-Performance
Plus: Docker, GraphQL, Barrierefreiheit.`,
      cv: `Alex Martin — Fullstack-Entwickler
alex.martin@beispiel.de · Paris
Profil: 4 Jahre React, TypeScript, Node.js. SaaS-Produkte in agilen Teams geliefert.
Erfahrung:
Fullstack-Entwickler — CloudTeam (2021-heute)
- SaaS-Anwendung in React / TypeScript (60 Screens), Backend Node.js / Express, PostgreSQL
- Dokumentierte REST-APIs, JWT-Auth, Vitest-Tests (80 % Abdeckung)
- 35 % schnellere Ladezeiten (Lazy Loading, Caching)
- Code-Reviews, GitHub-Actions-CI/CD, Docker
Webentwickler — Studio Webly (2020-2021)
- Responsive React-Websites, Figma-Integration, technisches SEO
Kenntnisse: React, TypeScript, JavaScript, Node.js, Express, SQL, PostgreSQL, REST API, Git, Docker, Agile, Scrum
Ausbildung: Master Informatik (2020). Englisch fließend.`,
    },
    ar: {
      poste: "مطوّر متكامل (React / Node)", company: "NovaTech (تجريبي)",
      fiche: `مطوّر متكامل (React / Node) — NovaTech
نبحث عن مطوّر متكامل لمنتجنا SaaS لإدارة الفرق.
المسؤوليات:
- تطوير الواجهة React / TypeScript والخادم Node.js / Express
- تصميم واجهات REST API ودمج PostgreSQL
- كتابة اختبارات آلية والمشاركة في مراجعات الكود
الملف المطلوب:
- 3 سنوات خبرة في React وTypeScript وNode.js وSQL
- ممارسات Git الجيدة وCI/CD والعمل الجماعي Agile / Scrum
- حس بالتصميم وأداء الويب
نقاط إضافية: Docker وGraphQL وإمكانية الوصول.`,
      cv: `Alex Martin — مطوّر متكامل
alex.martin@exemple.fr · باريس
الملف: 4 سنوات خبرة في React وTypeScript وNode.js. منتجات SaaS سُلّمت بفرق Agile.
الخبرة:
مطوّر متكامل — CloudTeam (2021-اليوم)
- تطبيق SaaS بـReact / TypeScript (60 شاشة) وخادم Node.js / Express وPostgreSQL
- واجهات REST API موثقة ومصادقة JWT واختبارات Vitest (تغطية 80%)
- تسريع التحميل بنسبة 35% (التحميل الكسول والتخزين المؤقت)
- مراجعات كود وCI/CD عبر GitHub Actions وDocker
مطوّر ويب — Studio Webly (2020-2021)
- مواقع React متجاوبة ودمج Figma وتحسين SEO تقني
المهارات: React, TypeScript, JavaScript, Node.js, Express, SQL, PostgreSQL, REST API, Git, Docker, Agile, Scrum
التعليم: ماستر في المعلوماتية (2020). إنجليزية طلقة.`,
    },
  },
  data: {
    fr: {
      poste: "Data Analyst / IA", company: "DataVision (démo)",
      fiche: `Data Analyst / IA — DataVision
Nous cherchons un Data Analyst pour transformer nos données produit en décisions.
Responsabilités :
- Construire des dashboards SQL et Python suivis par le produit
- Analyser les parcours utilisateurs et les KPIs (rétention, conversion)
- Participer à des modèles de Machine Learning (prédiction d'attrition)
Profil requis :
- SQL avancé, Python (pandas), statistiques
- Expérience visualisation (Tableau / Power BI), communication des résultats
- Esprit analytique et rigueur
Atouts : Machine Learning, scikit-learn, A/B testing.`,
      cv: `Sara Benali — Data Analyst
s.penali@exemple.fr · Nantes
Profil : 3 ans d'analyse de données produit, SQL et Python, dashboards décisionnels.
Expérience :
Data Analyst — ShopMetrics (2022-aujourd'hui)
- Dashboards SQL / Python (pandas) suivis chaque semaine par 40 décideurs
- Analyse de rétention et de conversion, cohortes, tests A/B
- Modèle de prédiction d'attrition (scikit-learn), gain de rétention de 12 %
- Présentation des résultats aux équipes produit et marketing
Analyste Junior — BankData (2021-2022)
- Reporting SQL, qualité des données, Excel avancé
Compétences : SQL, Python, pandas, Machine Learning, scikit-learn, Tableau, Power BI, Statistiques, A/B Testing
Formation : Master Data Science (2021). Anglais courant.`,
    },
    en: {
      poste: "Data Analyst / AI", company: "DataVision (demo)",
      fiche: `Data Analyst / AI — DataVision
We are looking for a Data Analyst to turn product data into decisions.
Responsibilities:
- Build SQL and Python dashboards used by the product team
- Analyze user journeys and KPIs (retention, conversion)
- Contribute to Machine Learning models (churn prediction)
Required profile:
- Advanced SQL, Python (pandas), statistics
- Visualization experience (Tableau / Power BI), communicating results
- Analytical mindset and rigor
Nice to have: Machine Learning, scikit-learn, A/B testing.`,
      cv: `Sara Benali — Data Analyst
sara.benali@example.com · Nantes
Profile: 3 years of product data analysis, SQL and Python, decision dashboards.
Experience:
Data Analyst — ShopMetrics (2022-present)
- SQL / Python (pandas) dashboards reviewed weekly by 40 decision-makers
- Retention and conversion analysis, cohorts, A/B tests
- Churn prediction model (scikit-learn), +12% retention gain
- Presenting results to product and marketing teams
Junior Analyst — BankData (2021-2022)
- SQL reporting, data quality, advanced Excel
Skills: SQL, Python, pandas, Machine Learning, scikit-learn, Tableau, Power BI, Statistics, A/B Testing
Education: Master's in Data Science (2021). Fluent English.`,
    },
    de: {
      poste: "Data Analyst / KI", company: "DataVision (Demo)",
      fiche: `Data Analyst / KI — DataVision
Wir suchen einen Data Analyst, der Produktdaten in Entscheidungen verwandelt.
Aufgaben:
- SQL- und Python-Dashboards für das Produktteam erstellen
- Nutzerreisen und KPIs analysieren (Retention, Conversion)
- An Machine-Learning-Modellen mitwirken (Churn-Prognose)
Profil:
- Fortgeschrittenes SQL, Python (pandas), Statistik
- Visualisierung (Tableau / Power BI), Ergebnis-Kommunikation
- Analytisches Denken und Sorgfalt
Plus: Machine Learning, scikit-learn, A/B-Testing.`,
      cv: `Sara Benali — Data Analyst
sara.benali@beispiel.de · Nantes
Profil: 3 Jahre Produktdatenanalyse, SQL und Python, Entscheidungs-Dashboards.
Erfahrung:
Data Analyst — ShopMetrics (2022-heute)
- SQL-/Python-Dashboards (pandas), wöchentlich von 40 Entscheidern genutzt
- Retention- und Conversion-Analysen, Kohorten, A/B-Tests
- Churn-Prognosemodell (scikit-learn), +12 % Retention
- Präsentation der Ergebnisse an Produkt- und Marketingteams
Junior Analyst — BankData (2021-2022)
- SQL-Reporting, Datenqualität, fortgeschrittenes Excel
Kenntnisse: SQL, Python, pandas, Machine Learning, scikit-learn, Tableau, Power BI, Statistik, A/B Testing
Ausbildung: Master Data Science (2021). Englisch fließend.`,
    },
    ar: {
      poste: "محلل بيانات / ذكاء اصطناعي", company: "DataVision (تجريبي)",
      fiche: `محلّل بيانات / ذكاء اصطناعي — DataVision
نبحث عن محلل بيانات يحوّل بيانات المنتج إلى قرارات.
المسؤوليات:
- بناء لوحات SQL وPython يستخدمها فريق المنتج
- تحليل رحلات المستخدم ومؤشرات الأداء (الاحتفاظ والتحويل)
- المساهمة في نماذج تعلم آلي (التنبؤ بالتسرب)
الملف المطلوب:
- SQL متقدم وPython (pandas) وإحصاء
- خبرة تصور بيانات (Tableau / Power BI) وتوصيل النتائج
- عقلية تحليلية ودقة
نقاط إضافية: تعلم آلي وscikit-learn واختبارات A/B.`,
      cv: `Sara Benali — محللة بيانات
sara.benali@exemple.fr · نانت
الملف: 3 سنوات تحليل بيانات منتجات وSQL وPython ولوحات قرارات.
الخبرة:
محللة بيانات — ShopMetrics (2022-اليوم)
- لوحات SQL / Python (pandas) يراجعها 40 صانع قرار أسبوعياً
- تحليل الاحتفاظ والتحويل والمجموعات واختبارات A/B
- نموذج تنبؤ بالتسرب (scikit-learn) حقق +12% احتفاظاً
- عرض النتائج على فرق المنتج والتسويق
محللة مبتدئة — BankData (2021-2022)
- تقارير SQL وجودة بيانات وExcel متقدم
المهارات: SQL, Python, pandas, Machine Learning, scikit-learn, Tableau, Power BI, Statistics, A/B Testing
التعليم: ماستر علوم بيانات (2021). إنجليزية طلقة.`,
    },
  },
  pm: {
    fr: {
      poste: "Chef de Projet Digital", company: "Atelier Digital (démo)",
      fiche: `Chef de Projet Digital — Atelier Digital
Nous recherchons un chef de projet pour piloter nos applications web et mobiles.
Responsabilités :
- Piloter des projets digitaux de la cadrage à la recette (budget, planning, risques)
- Animer les ateliers produit, la roadmap et les rituels Agile / Scrum
- Coordonner design, développement et parties prenantes métier
Profil requis :
- 4 ans d'expérience en gestion de projet digital, Agile / Scrum
- Maîtrise des outils (Jira, Notion), indicateurs et reporting
- Communication claire et orientation résultat
Atouts : connaissance technique web, UX.`,
      cv: `Karim Haddad — Chef de Projet Digital
karim.haddad@exemple.fr · Bordeaux
Profil : 5 ans de pilotage de projets web et mobiles, Agile / Scrum, équipes pluridisciplinaires.
Expérience :
Chef de Projet Digital — Atelier Digital (2021-aujourd'hui)
- Pilotage de 6 projets (sites, applications) de 20 K€ à 250 K€, dans les délais
- Roadmap produit, priorisation backlog, rituels Scrum, indicateurs de livraison
- Coordination designers, développeurs et métiers ; recette et formation des utilisateurs
Chef de Projet Junior — Agence Nova (2019-2021)
- Suivi de planning, budgets, reporting hebdomadaire
Compétences : Gestion de projet, Agile, Scrum, Jira, Notion, Roadmap, Management d'équipe, Communication
Formation : Master Management de projets digitaux (2019). Anglais courant.`,
    },
    en: {
      poste: "Digital Project Manager", company: "Atelier Digital (demo)",
      fiche: `Digital Project Manager — Atelier Digital
We are hiring a project manager to lead our web and mobile applications.
Responsibilities:
- Run digital projects from scoping to acceptance (budget, schedule, risks)
- Facilitate product workshops, roadmap and Agile / Scrum rituals
- Coordinate design, development and business stakeholders
Required profile:
- 4 years of digital project management, Agile / Scrum
- Tools mastery (Jira, Notion), indicators and reporting
- Clear communication and results orientation
Nice to have: web technical knowledge, UX.`,
      cv: `Karim Haddad — Digital Project Manager
karim.haddad@example.com · Bordeaux
Profile: 5 years leading web and mobile projects, Agile / Scrum, cross-functional teams.
Experience:
Digital Project Manager — Atelier Digital (2021-present)
- Led 6 projects (websites, apps) from €20K to €250K, delivered on time
- Product roadmap, backlog prioritization, Scrum rituals, delivery metrics
- Coordinated designers, developers and business teams; acceptance and user training
Junior Project Manager — Nova Agency (2019-2021)
- Schedule tracking, budgets, weekly reporting
Skills: Project Management, Agile, Scrum, Jira, Notion, Roadmap, Team Leadership, Communication
Education: Master's in Digital Project Management (2019). Fluent English.`,
    },
    de: {
      poste: "Digitaler Projektmanager", company: "Atelier Digital (Demo)",
      fiche: `Digitaler Projektmanager — Atelier Digital
Wir suchen einen Projektmanager für unsere Web- und Mobile-Anwendungen.
Aufgaben:
- Digitale Projekte von der Konzeption bis zur Abnahme führen (Budget, Zeitplan, Risiken)
- Produkt-Workshops, Roadmap und agile Rituale (Scrum) moderieren
- Design, Entwicklung und Fachbereiche koordinieren
Profil:
- 4 Jahre Erfahrung im digitalen Projektmanagement, Agile / Scrum
- Tools (Jira, Notion), Kennzahlen und Reporting
- Klare Kommunikation und Ergebnisorientierung
Plus: technisches Web-Verständnis, UX.`,
      cv: `Karim Haddad — Digitaler Projektmanager
karim.haddad@beispiel.de · Bordeaux
Profil: 5 Jahre Leitung von Web- und Mobile-Projekten, Agile / Scrum, interdisziplinäre Teams.
Erfahrung:
Digitaler Projektmanager — Atelier Digital (2021-heute)
- Leitung von 6 Projekten (Websites, Apps) von 20–250 T€, termingerecht geliefert
- Produkt-Roadmap, Backlog-Priorisierung, Scrum-Rituale, Liefer-Kennzahlen
- Koordination von Design, Entwicklung und Fachbereichen; Abnahme und Nutzerschulung
Junior-Projektmanager — Agentur Nova (2019-2021)
- Zeitplanverfolgung, Budgets, wöchentliches Reporting
Kenntnisse: Projektmanagement, Agile, Scrum, Jira, Notion, Roadmap, Teamführung, Kommunikation
Ausbildung: Master Digitales Projektmanagement (2019). Englisch fließend.`,
    },
    ar: {
      poste: "مدير مشروع رقمي", company: "Atelier Digital (تجريبي)",
      fiche: `مدير مشروع رقمي — Atelier Digital
نبحث عن مدير مشروع يقود تطبيقاتنا على الويب والجوال.
المسؤوليات:
- إدارة المشاريع الرقمية من التأطير إلى القبول (ميزانية وجدول ومخاطر)
- تيسير ورشات المنتج وخارطة الطريق وطقوس Agile / Scrum
- تنسيق التصميم والتطوير وأصحاب المصلحة
الملف المطلوب:
- 4 سنوات إدارة مشاريع رقمية وAgile / Scrum
- إتقان الأدوات (Jira, Notion) والمؤشرات والتقارير
- تواصل واضح وتوجه نحو النتائج
نقاط إضافية: معرفة تقنية بالويب وتجربة المستخدم.`,
      cv: `Karim Haddad — مدير مشروع رقمي
karim.haddad@exemple.fr · بوردو
الملف: 5 سنوات قيادة مشاريع ويب وجوال وAgile / Scrum وفرق متعددة التخصصات.
الخبرة:
مدير مشروع رقمي — Atelier Digital (2021-اليوم)
- قيادة 6 مشاريع (مواقع وتطبيقات) من 20K€ إلى 250K€ في الآجال
- خارطة طريق المنتج وأولويات المتراكم وطقوس Scrum ومؤشرات التسليم
- تنسيق المصممين والمطورين وفرق الأعمال والقبول وتدريب المستخدمين
مدير مشروع مبتدئ — وكالة Nova (2019-2021)
- متابعة الجداول والميزانيات والتقارير الأسبوعية
المهارات: إدارة المشاريع, Agile, Scrum, Jira, Notion, خارطة الطريق, قيادة الفرق, التواصل
التعليم: ماستر إدارة المشاريع الرقمية (2019). إنجليزية طلقة.`,
    },
  },
};

export function getDemoProfile(id, lang) {
  const p = DEMO_PROFILES[id];
  if (!p) return null;
  return p[lang] || p.fr;
}
