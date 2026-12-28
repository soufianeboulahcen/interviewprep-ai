import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { listSessions } from "../services/api.js";

const SESSION_KEY = "interviewprep.sessionId.v1";

export default function DashboardPage({ onNavigate, hasCv, hasJob }) {
  const { t, lang } = useLanguage();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Les étapes 3–5 reflètent ce qui existe réellement dans le navigateur
  // (résultat d’analyse / session démarrée), et pas seulement les deux entrées.
  const hasAnalysis = (() => { try { return Boolean(localStorage.getItem("interviewprep.analysis.v1")); } catch { return false; } })();
  const hasSession = (() => { try { return Boolean(localStorage.getItem("interviewprep.sessionId.v1")); } catch { return false; } })();

  useEffect(() => {
    let alive = true;
    listSessions()
      .then((d) => { if (alive) setSessions((d.sessions || []).slice(0, 4)); })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const steps = [
    { id: "cv", n: 1, title: t("dash.s1t"), text: t("dash.s1x"), done: hasCv },
    { id: "job", n: 2, title: t("dash.s2t"), text: t("dash.s2x"), done: hasJob },
    { id: "analysis", n: 3, title: t("dash.s3t"), text: t("dash.s3x"), done: hasAnalysis },
    { id: "mock", n: 4, title: t("dash.s4t"), text: t("dash.s4x"), done: hasSession },
    { id: "progress", n: 5, title: t("dash.s5t"), text: t("dash.s5x"), done: hasSession },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const percent = Math.round((doneCount / steps.length) * 100);

  function openSession(id, target) {
    try { localStorage.setItem(SESSION_KEY, id); } catch { /* ignore */ }
    onNavigate(target);
  }

  return (
    <>
      {/* 1) Bannière d'accueil Vert Sapin */}
      <section className="hero">
        <h1>{t("dash.heroTitle")}</h1>
        <p>{t("dash.heroText")}</p>
      </section>

      {/* 2) Progression horizontale */}
      <section className="card dash-progress-card">
        <div className="dash-progress-left">
          <h3 style={{ marginTop: 0 }}>{t("dash.progressTitle")}</h3>
          <p className="hint" style={{ margin: 0 }}>{t("dash.progressSub", { done: doneCount, total: steps.length })}</p>
        </div>
        <div className="dash-progress-right">
          <div className="dash-percent">{percent} %</div>
          <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100" aria-label={t("dash.progressTitle")}>
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </section>

      {/* 3) Les 5 étapes sur une seule rangée */}
      <div className="steps-grid">
        {steps.map((s) => (
          <div className="card step-card" key={s.n}>
            <div>
              <div className="step-num">{s.n}</div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <p className={`status ${s.done ? "done" : "todo"}`}>{s.done ? t("dash.done") : t("dash.notStarted")}</p>
            </div>
            <div className="row">
              <button className="btn" onClick={() => onNavigate(s.id)}>{s.done ? t("dash.review") : t("dash.start")}</button>
            </div>
          </div>
        ))}
      </div>

      {/* 4) Sessions récentes (SQLite via l'API) */}
      <section className="card">
        <div className="recent-head">
          <h3 style={{ margin: 0 }}>{t("dash.recentSessions")}</h3>
          <button className="btn" onClick={() => onNavigate("mock")}>
            <Plus size={16} strokeWidth={1.75} /> {t("dash.newInterview").replace(/^\+ /, "")}
          </button>
        </div>
        {error && <div className="alert error" role="alert">{error}</div>}
        {loading ? (
          <p className="hint">{t("dash.loadingSessions")}</p>
        ) : sessions.length ? (
          sessions.map((s) => {
            const completed = s.status === "completed";
            const meta = [
              s.niveau || null,
              s.typeEntretien || null,
              t("mock.dateAnswered", { a: s.answeredCount, t: s.questionCount }),
            ].filter(Boolean).join(" · ");
            return (
              <div className="recent-row" key={s.id}>
                <div>
                  <strong>{s.poste || s.title || t("mock.sessionFallback")}{s.company ? ` · ${s.company}` : ""}</strong>
                  <div className="hint">{meta}</div>
                </div>
                <div className="row" style={{ marginTop: 0, alignItems: "center" }}>
                  <span className={`badge ${completed ? "sage" : "amber"}`}>{completed ? t("dash.statusDone") : t("dash.statusInProgress")}</span>
                  {completed ? (
                    <button className="btn secondary small" onClick={() => openSession(s.id, "progress")}>{t("dash.viewReport")}</button>
                  ) : (
                    <button className="btn small" onClick={() => openSession(s.id, "interview")}>{t("dash.resume")}</button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <p className="hint">{t("dash.noSessions")}</p>
        )}
      </section>
    </>
  );
}
