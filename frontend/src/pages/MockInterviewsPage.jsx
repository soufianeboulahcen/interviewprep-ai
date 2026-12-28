import { useEffect, useMemo, useState } from "react";
import { Zap } from "lucide-react";
import { createSession, listSessions, deleteSession, analyzeMatch, purgeDemoSessions } from "../services/api.js";
import { getDemoProfile } from "../data/demoProfiles.js";
import Icon from "../components/icons.jsx";
import { useLanguage } from "../i18n/LanguageContext.jsx";

const ANALYSIS_KEY = "interviewprep.analysis.v1";
const SESSION_KEY = "interviewprep.sessionId.v1";
const LANG_NAMES = { fr: "Français", en: "English", de: "Deutsch", ar: "العربية" };
const PAGE_SIZE = 5;

function loadAnalysis() {
  try { return JSON.parse(localStorage.getItem(ANALYSIS_KEY)); } catch { return null; }
}
function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export default function MockInterviewsPage({ onNavigate }) {
  const { t, lang, setLang } = useLanguage();
  const [analysis, setAnalysis] = useState(loadAnalysis);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(null); // id du profil 1-clic en cours
  const [activeProfile, setActiveProfile] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all"); // all | in_progress | completed
  const [showAll, setShowAll] = useState(false);
  const [purgeMsg, setPurgeMsg] = useState("");
  const [purging, setPurging] = useState(false);
  // Configuration de la simulation
  const [niveau, setNiveau] = useState("Confirmé");
  const [typeEntretien, setTypeEntretien] = useState("Mixte");
  const [nbQuestions, setNbQuestions] = useState(5);
  const [useLlm, setUseLlm] = useState(true);
  const [dynamicLlm, setDynamicLlm] = useState(true);
  const [search, setSearch] = useState(() => { try { return localStorage.getItem("interviewprep.sessionSearch.v1") || ""; } catch { return ""; } });

  async function refresh() {
    try { const d = await listSessions(); setSessions(d.sessions || []); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  // La barre de recherche (Layout) filtre cette liste en temps réel.
  useEffect(() => {
    const onSearch = (e) => { setSearch(e.detail || ""); setShowAll(false); };
    window.addEventListener("session-search", onSearch);
    return () => window.removeEventListener("session-search", onSearch);
  }, []);
  useEffect(() => { setShowAll(false); }, [statusFilter]);

  const questions = analysis?.questions?.questions || [];
  const byCategory = useMemo(() => questions.reduce((acc, q) => ({ ...acc, [q.category]: (acc[q.category] || 0) + 1 }), {}), [questions]);
  const q = search.trim().toLowerCase();
  const matchesSearch = (s) => !q || `${s.poste || s.title || ""} ${s.company || ""} ${s.niveau || ""} ${s.typeEntretien || ""} ${s.status || ""}`.toLowerCase().includes(q);
  const searched = sessions.filter(matchesSearch);
  const inProgress = sessions.filter((s) => s.status === "in_progress");
  const finished = sessions.filter((s) => s.status === "completed");
  const filtered = searched.filter((s) => statusFilter === "all" || s.status === statusFilter);
  const visibleSessions = showAll ? filtered : filtered.slice(0, PAGE_SIZE);
  const totalAnswered = sessions.reduce((a, s) => a + (s.answeredCount || 0), 0);

  function openSession(id, target) {
    localStorage.setItem(SESSION_KEY, id);
    onNavigate(target);
  }

  async function handleStart() {
    if (!questions.length) return;
    setBusy(true); setError("");
    try {
      const jd = loadJson("interviewprep.jobDescription.v1");
      const cv = loadJson("interviewprep.cv.v1");
      const s = await createSession({
        questions,
        jobAnalysis: analysis.jobAnalysis,
        matching: analysis.matching,
        config: {
          langue: lang,
          niveau,
          typeEntretien,
          nbQuestions: Number(nbQuestions),
          poste: analysis.jobAnalysis?.title || jd?.title || "",
          fichePoste: jd?.description || "",
          cvText: cv?.text || "",
          useLlm,
          dynamicLlm,
        },
      });
      localStorage.setItem(SESSION_KEY, s.id);
      onNavigate("interview");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  // Démarrage en 1 clic : pré-remplit CV + fiche de poste du profil exemple (dans la
  // langue choisie), lance l'analyse pour générer les questions, puis démarre la session.
  async function handleProfile(profileId) {
    const prof = getDemoProfile(profileId, lang);
    if (!prof) return;
    setActiveProfile(profileId);
    setProfileBusy(profileId); setError(""); setPurgeMsg("");
    try {
      const jd = { title: prof.poste, company: prof.company, description: prof.fiche };
      try { localStorage.setItem("interviewprep.jobDescription.v1", JSON.stringify(jd)); } catch { /* ignore */ }
      try { localStorage.setItem("interviewprep.cv.v1", JSON.stringify({ text: prof.cv, fileName: "cv-exemple.txt", pages: 1, wordCount: prof.cv.split(/\s+/).filter(Boolean).length, characterCount: prof.cv.length })); } catch { /* ignore */ }
      const data = await analyzeMatch(prof.cv, jd);
      try { localStorage.setItem(ANALYSIS_KEY, JSON.stringify(data)); } catch { /* keep in memory */ }
      setAnalysis(data);
      const cfg = { langue: lang, niveau, typeEntretien, nbQuestions: Number(nbQuestions),
                    poste: prof.poste, fichePoste: prof.fiche, cvText: prof.cv, useLlm, dynamicLlm };
      try { localStorage.setItem("interviewprep.sessionConfig.v1", JSON.stringify({ langue: lang, niveau, typeEntretien, nbQuestions: Number(nbQuestions), useLlm, dynamicLlm })); } catch { /* ignore */ }
      const sess = await createSession({
        questions: data.questions.questions, jobAnalysis: data.jobAnalysis, matching: data.matching, config: cfg,
      });
      localStorage.setItem(SESSION_KEY, sess.id);
      onNavigate("interview");
    } catch (e) { setError(e.message); }
    finally { setProfileBusy(null); }
  }

  async function handleDelete(id) {
    if (!window.confirm(t("mock.deleteConfirm"))) return;
    setError("");
    try {
      await deleteSession(id);
      if (localStorage.getItem(SESSION_KEY) === id) localStorage.removeItem(SESSION_KEY);
      await refresh();
    } catch (e) { setError(e.message); }
  }

  async function handlePurgeDemo() {
    if (!window.confirm(t("mock.purgeConfirm"))) return;
    setPurging(true); setError(""); setPurgeMsg("");
    try {
      const r = await purgeDemoSessions();
      const purgedActive = (() => { try { return localStorage.getItem(SESSION_KEY); } catch { return null; } })();
      if (purgedActive && (r.ids || []).includes(purgedActive)) localStorage.removeItem(SESSION_KEY);
      setPurgeMsg(t("mock.purgeDone", { n: r.deleted }));
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setPurging(false); }
  }

  const SessionRow = ({ s }) => {
    const metaParts = [
      s.niveau ? `${t("mock.level")} ${s.niveau}` : null,
      s.typeEntretien || null,
      new Date(s.createdAt).toLocaleDateString(lang),
      t("mock.dateAnswered", { a: s.answeredCount, t: s.questionCount }),
      s.summary?.overallIndicativeScore != null ? `${t("mock.scoreShort")} ${s.summary.overallIndicativeScore}/100` : null,
    ].filter(Boolean);
    return (
      <div className="session-rowitem">
        <div>
          <strong>{s.poste || s.title || t("mock.sessionFallback")}{s.company ? ` · ${s.company}` : ""}</strong>
          <div className="hint">{metaParts.join(" · ")}</div>
        </div>
        <span className={`badge ${s.status === "completed" ? "sage" : "amber"}`}>{s.status === "completed" ? t("dash.statusDone") : t("dash.statusInProgress")}</span>
        <div className="row" style={{ marginTop: 0 }}>
          {s.status === "in_progress" ? (
            <>
              <button className="btn small" onClick={() => openSession(s.id, "interview")}>{t("mock.resume")}</button>
              <button className="btn secondary small" onClick={() => openSession(s.id, "progress")}>{t("mock.details")}</button>
            </>
          ) : (
            <button className="btn secondary small" onClick={() => openSession(s.id, "progress")}>{t("mock.viewBilan")}</button>
          )}
          <button className="btn danger small" onClick={() => handleDelete(s.id)}>{t("mock.delete")}</button>
        </div>
      </div>
    );
  };

  return (
    <>
      <h1>{t("mock.title")}</h1>
      <p className="hint">{t("mock.intro")}</p>
      {error && <div className="alert error" role="alert">{error}</div>}

      <div className="grid two">
        {/* ===== Carte gauche : nouvelle session ===== */}
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("mock.newTitle")}</h3>
          <h4 style={{ marginBottom: 2 }}>{t("profile.title")}</h4>
          <div className="profile-row">
            <button type="button" className={`profile-pill ${activeProfile === "fullstack" ? "active" : ""}`} disabled={!!profileBusy} onClick={() => handleProfile("fullstack")}><Zap size={14} strokeWidth={1.75} /> {profileBusy === "fullstack" ? t("profile.running") : t("profile.fullstack")}</button>
            <button type="button" className={`profile-pill ${activeProfile === "data" ? "active" : ""}`} disabled={!!profileBusy} onClick={() => handleProfile("data")}><Zap size={14} strokeWidth={1.75} /> {profileBusy === "data" ? t("profile.running") : t("profile.data")}</button>
            <button type="button" className={`profile-pill ${activeProfile === "pm" ? "active" : ""}`} disabled={!!profileBusy} onClick={() => handleProfile("pm")}><Zap size={14} strokeWidth={1.75} /> {profileBusy === "pm" ? t("profile.running") : t("profile.pm")}</button>
          </div>
          <p className="hint">{t("profile.hint")}</p>

          {questions.length ? (
            <>
              <div className="sage-banner">
                {t("mock.analysisReady")} : <strong>{analysis.jobAnalysis?.title || t("mock.targetRole")}</strong>
                {" · "}{t("cat.hr")} : {byCategory.hr || 0}
                {" · "}{t("cat.technical")} : {byCategory.technical || 0}
                {" · "}{t("cat.behavioral")} : {byCategory.behavioral || 0}
                {" · "}{t("mock.catProjectsShort")} : {byCategory.projects || 0}
              </div>

              <div className="params-grid">
                <div>
                  <label htmlFor="cfg-langue">{t("mock.language")}</label>
                  <select id="cfg-langue" value={lang} onChange={(e) => setLang(e.target.value)}>
                    {Object.entries(LANG_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-niveau">{t("mock.level")}</label>
                  <select id="cfg-niveau" value={niveau} onChange={(e) => setNiveau(e.target.value)}>
                    <option>Junior</option><option>Confirmé</option><option>Senior</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-type">{t("mock.type")}</label>
                  <select id="cfg-type" value={typeEntretien} onChange={(e) => setTypeEntretien(e.target.value)}>
                    <option value="Technique">{t("cat.technical")}</option><option value="RH">{t("cat.hr")}</option><option value="Mixte">{t("mock.typeMixte")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-nb">{t("mock.nbQuestions")}</label>
                  <select id="cfg-nb" value={nbQuestions} onChange={(e) => setNbQuestions(e.target.value)}>
                    <option value={3}>{t("mock.nb3")}</option><option value={5}>{t("mock.nb5")}</option><option value={8}>{t("mock.nb8")}</option>
                  </select>
                </div>
              </div>
              <label className="checkline">
                <input type="checkbox" checked={useLlm} onChange={(e) => setUseLlm(e.target.checked)} />
                {t("mock.useLlm")}
              </label>
              <label className="checkline">
                <input type="checkbox" checked={dynamicLlm} onChange={(e) => setDynamicLlm(e.target.checked)} />
                {t("mock.dynamicLlm")}
              </label>

              <div className="row">
                <button className="btn" disabled={busy} onClick={handleStart}>{busy ? t("mock.starting") : t("mock.start")}</button>
                <button className="btn secondary" onClick={() => onNavigate("analysis")}>{t("mock.reviewFirst")}</button>
              </div>
            </>
          ) : (
            <>
              <p>{t("mock.noAnalysis")}</p>
              <div className="row">
                <button className="btn" onClick={() => onNavigate("cv")}>{t("mock.ctaCv")}</button>
                <button className="btn secondary" onClick={() => onNavigate("job")}>{t("mock.ctaJob")}</button>
                <button className="btn secondary" onClick={() => onNavigate("analysis")}>{t("mock.ctaAnalyze")}</button>
              </div>
            </>
          )}
        </div>

        {/* ===== Carte droite : en un coup d'œil ===== */}
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("mock.overview")}</h3>
          <div className="stat-row" style={{ margin: "6px 0" }}>
            <div className="stat"><div className="num">{sessions.length}</div><div className="lbl">{t("mock.totalSessions")}</div></div>
            <div className="stat"><div className="num">{inProgress.length}</div><div className="lbl">{t("mock.inProgress")}</div></div>
            <div className="stat"><div className="num">{totalAnswered}</div><div className="lbl">{t("mock.answeredQ")}</div></div>
          </div>
          <p className="hint">{t("mock.persistedNote")}</p>
        </div>
      </div>

      {/* ===== Bloc inférieur : vos sessions (filtré & structuré) ===== */}
      <section className="card" style={{ marginTop: 18 }}>
        <div className="sessions-head">
          <h3 style={{ margin: 0 }}>{t("mock.sessionsTitle")}</h3>
          <div className="sessions-filters">
            <button type="button" className={`filter-chip ${statusFilter === "all" ? "active" : ""}`} onClick={() => setStatusFilter("all")}>{t("mock.allTab")} ({searched.length})</button>
            <button type="button" className={`filter-chip ${statusFilter === "in_progress" ? "active" : ""}`} onClick={() => setStatusFilter("in_progress")}>{t("mock.inProgressTab")} ({searched.filter((s) => s.status === "in_progress").length})</button>
            <button type="button" className={`filter-chip ${statusFilter === "completed" ? "active" : ""}`} onClick={() => setStatusFilter("completed")}>{t("mock.finishedTab")} ({searched.filter((s) => s.status === "completed").length})</button>
            <button type="button" className="btn secondary small" disabled={purging} onClick={handlePurgeDemo}>{purging ? "…" : t("mock.purgeDemo")}</button>
          </div>
        </div>
        {purgeMsg && <p className="hint" role="status">{purgeMsg}</p>}
        {loading ? (
          <p className="hint">{t("mock.loading")}</p>
        ) : visibleSessions.length ? (
          <>
            {visibleSessions.map((s) => <SessionRow key={s.id} s={s} />)}
            {!showAll && filtered.length > PAGE_SIZE && (
              <div className="row">
                <button className="btn secondary small" onClick={() => setShowAll(true)}>{t("mock.showMore")} ({filtered.length - PAGE_SIZE})</button>
              </div>
            )}
          </>
        ) : (
          <p className="hint">{q ? t("mock.noMatchFinished", { q: search }) : t("mock.emptyAll")}</p>
        )}
      </section>
      <p className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Icon name="progress" size={16} /> {t("mock.footerNote")} <button className="btn secondary small" onClick={() => onNavigate("progress")}>{t("mock.progressPage")}</button>
      </p>
    </>
  );
}
