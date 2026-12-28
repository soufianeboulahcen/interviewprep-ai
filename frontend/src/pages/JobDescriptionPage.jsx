import { useMemo, useState } from "react";
import { ShieldCheck, ArrowRight } from "lucide-react";
import { submitJobDescription } from "../services/api.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { getDemoProfile } from "../data/demoProfiles.js";

const STORAGE_KEY = "interviewprep.jobDescription.v1";

// Catalogue léger d'extraction en temps réel (aperçu de droite) : motifs
// multilingues, libellés localisés. L'analyse complète reste côté serveur.
const SKILL_CATALOG = [
  { re: /agile|scrum/i, labels: { fr: "Agile / Scrum", en: "Agile / Scrum", de: "Agile / Scrum", ar: "Agile / Scrum" } },
  { re: /budget|budgétaire|ميزانية/i, labels: { fr: "Gestion de budget", en: "Budget management", de: "Budgetverwaltung", ar: "إدارة الميزانية" } },
  { re: /jira|notion/i, labels: { fr: "Jira / Notion", en: "Jira / Notion", de: "Jira / Notion", ar: "Jira / Notion" } },
  { re: /ui\/ux|\bux\b|expérience utilisateur|user experience|nutzererfahrung|تجربة المستخدم/i, labels: { fr: "UI/UX", en: "UI/UX", de: "UI/UX", ar: "UI/UX" } },
  { re: /coordination|coordonn|animer une équipe|team coordination|koordination|تنسيق الفريق/i, labels: { fr: "Coordination équipe", en: "Team coordination", de: "Team-Koordination", ar: "تنسيق الفريق" } },
  { re: /react/i, labels: { fr: "React", en: "React", de: "React", ar: "React" } },
  { re: /typescript/i, labels: { fr: "TypeScript", en: "TypeScript", de: "TypeScript", ar: "TypeScript" } },
  { re: /node(\.js)?/i, labels: { fr: "Node.js", en: "Node.js", de: "Node.js", ar: "Node.js" } },
  { re: /\bsql\b|postgre/i, labels: { fr: "SQL", en: "SQL", de: "SQL", ar: "SQL" } },
  { re: /python/i, labels: { fr: "Python", en: "Python", de: "Python", ar: "Python" } },
  { re: /machine learning|apprentissage automatique|maschinenlernen|تعلم آلي|data science/i, labels: { fr: "Machine Learning / Data", en: "Machine Learning / Data", de: "Machine Learning / Data", ar: "التعلم الآلي / البيانات" } },
  { re: /communication|kommunikation|تواصل/i, labels: { fr: "Communication", en: "Communication", de: "Kommunikation", ar: "التواصل" } },
  { re: /management|leadership|encadrer|führung|قيادة/i, labels: { fr: "Management", en: "Management", de: "Führung", ar: "القيادة" } },
  { re: /tests? unitaires?|tests? automatisés|testing|اختبارات/i, labels: { fr: "Tests automatisés", en: "Automated testing", de: "Automatisierte Tests", ar: "اختبارات آلية" } },
  { re: /api rest|rest api|rest-apis/i, labels: { fr: "API REST", en: "REST APIs", de: "REST-APIs", ar: "REST API" } },
  { re: /accessibilité|accessibility|barrierefreiheit|إمكانية الوصول/i, labels: { fr: "Accessibilité", en: "Accessibility", de: "Barrierefreiheit", ar: "إمكانية الوصول" } },
];

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
}

export default function JobDescriptionPage({ onSaved, onNavigate }) {
  const { t, lang } = useLanguage();
  const saved = loadSaved();
  const [title, setTitle] = useState(saved.title || "");
  const [company, setCompany] = useState(saved.company || "");
  const [description, setDescription] = useState(saved.description || "");
  const [error, setError] = useState("");
  const [result, setResult] = useState(saved.description ? saved : null);
  const [saving, setSaving] = useState(false);

  const wordCount = description.trim() ? description.trim().split(/\s+/).filter(Boolean).length : 0;
  const charCount = description.length;
  const isValid = description.trim().length >= 50;

  const detectedSkills = useMemo(() => {
    const haystack = `${title}\n${company}\n${description}`;
    return SKILL_CATALOG.filter((s) => s.re.test(haystack)).map((s) => s.labels[lang] || s.labels.fr);
  }, [title, company, description, lang]);

  function loadExample() {
    const prof = getDemoProfile("pm", lang);
    if (!prof) return;
    setTitle(prof.poste);
    setCompany(prof.company.replace(/\s*\((?:démo|demo|Demo|تجريبي)\)\s*$/, ""));
    setDescription(prof.fiche);
    setError("");
    setResult(null);
  }

  async function persist(goNext) {
    setError("");
    if (description.trim().length < 50) {
      setError(t("job.errShort"));
      return;
    }
    setSaving(true);
    try {
      const data = await submitJobDescription({ title, company, description });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setResult(data);
      onSaved?.(data);
      if (goNext) onNavigate?.("analysis");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h1>{t("job.title")}</h1>
      <p className="hint">{t("job.intro")}</p>

      <div className="jd-layout">
        {/* ===== Colonne gauche (60 %) : Détails de l'offre ===== */}
        <form
          className="card"
          onSubmit={(e) => { e.preventDefault(); persist(false); }}
        >
          <div className="jd-card-head">
            <h3 style={{ margin: 0 }}>{t("job.offerDetails")}</h3>
            <button type="button" className="btn secondary small" disabled={saving} onClick={loadExample}>
              {t("job.loadExample")}
            </button>
          </div>

          <div className="jd-fields-2">
            <div>
              <label htmlFor="jd-title">{t("job.jobTitle")} *</label>
              <input id="jd-title" type="text" placeholder={t("job.jobTitlePh")} value={title}
                onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            </div>
            <div>
              <label htmlFor="jd-company">{t("job.company")}</label>
              <input id="jd-company" type="text" placeholder={t("job.companyPh")} value={company}
                onChange={(e) => setCompany(e.target.value)} maxLength={200} />
            </div>
          </div>

          <label htmlFor="jd-desc">{t("job.descMissions")}</label>
          <textarea id="jd-desc" className="jd-textarea" value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("job.descPh")} />
          <p className="hint">{t("job.sampleNote")}</p>

          {error && <div className="alert error" role="alert">{error}</div>}
          {result && !error && <div className="alert success">{t("job.saved")}</div>}

          <div className="jd-footer">
            <span className="jd-counters">
              {t("job.wordsCount", { n: wordCount })} · {t("job.charsCount", { n: charCount })} ·{" "}
              {isValid ? <span className="ok">{t("job.validated")}</span> : t("job.pending")}
            </span>
            <span className="row" style={{ marginTop: 0 }}>
              <button className="btn secondary" type="submit" disabled={saving}>
                {saving ? t("job.saving") : t("job.saveOnly")}
              </button>
              <button className="btn" type="button" disabled={saving} onClick={() => persist(true)}>
                {t("job.continueToQuestions")} <span className="flip-rtl"><ArrowRight size={16} strokeWidth={1.75} /></span>
              </button>
            </span>
          </div>
        </form>

        {/* ===== Colonne droite (40 %) : Aperçu & Compétences détectées ===== */}
        <aside className="card" aria-label={t("job.previewTitle")}>
          <h3 style={{ marginTop: 0 }}>{t("job.previewTitle")}</h3>
          <p className="hint" style={{ marginTop: -4 }}>{t("job.previewSubtitle")}</p>

          <div className="preview-row">
            <span>{t("job.targetRole")}</span>
            <strong>{title.trim() || t("job.notSpecified")}</strong>
          </div>
          <div className="preview-row">
            <span>{t("job.company")}</span>
            <strong>{company.trim() || t("job.notSpecified")}</strong>
          </div>

          <h4>{t("job.keySkills")}</h4>
          {detectedSkills.length ? (
            <div className="chips">
              {detectedSkills.map((label) => <span key={label} className="badge sage">{label}</span>)}
            </div>
          ) : (
            <p className="hint">{t("job.noSkills")}</p>
          )}

          <div className="privacy-note">
            <ShieldCheck size={17} strokeWidth={1.75} aria-hidden="true" />
            <span>{t("job.privacyNote")}</span>
          </div>
        </aside>
      </div>
    </>
  );
}
