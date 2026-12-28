import { useEffect, useState } from "react";
import { listSessions, getSession, getReport, downloadReportPdf, downloadReportMd, deleteSession, generateBilan } from "../services/api.js";
import EvaluationCard from "../components/EvaluationCard.jsx";
import Icon from "../components/icons.jsx";
import { stripMarkdown } from "../utils/text.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";

const SESSION_KEY = "interviewprep.sessionId.v1";

const CRITERIA_ORDER = [
  { key: "clarity", labelKey: "res.criteria.clarity" },
  { key: "relevance", labelKey: "res.criteria.relevance" },
  { key: "technicalAccuracy", labelKey: "res.criteria.technical" },
];

export default function ResultsPage({ onNavigate }) {
  const { t, lang } = useLanguage();
  const [sessions, setSessions] = useState([]);
  const [selectedId, setSelectedId] = useState(localStorage.getItem(SESSION_KEY) || "");
  const [session, setSession] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingMd, setDownloadingMd] = useState(false);
  const [generatingIdeal, setGeneratingIdeal] = useState(false);
  const [openQ, setOpenQ] = useState({});
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  useEffect(() => {
    let alive = true;
    listSessions()
      .then((d) => {
        if (!alive) return;
        setSessions(d.sessions || []);
        if (!selectedId && d.sessions?.length) setSelectedId(d.sessions[0].id);
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    setError("");
    Promise.all([getSession(selectedId), getReport(selectedId)])
      .then(([s, r]) => { if (alive) { setSession(s); setReport(r); } })
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [selectedId]);

  const summary = session?.summary;
  const answeredCount = summary?.answeredCount || 0;
  const totalQuestions = summary?.totalQuestions || 0;
  const skippedCount = (session?.skippedQuestions || []).length;
  const overallScore = summary?.overallIndicativeScore;
  const hasAnswers = answeredCount > 0;
  const hasEval = summary?.evaluatedCount > 0;

  const candidateName = report?.candidateProfile?.name || session?.matching?.candidateName || null;
  const company = report?.targetJob?.company || session?.jobAnalysis?.company || null;
  const poste = report?.targetJob?.title || session?.poste || session?.jobAnalysis?.title || null;
  const niveau = session?.niveau || session?.config?.niveau || null;
  const typeEntretien = session?.typeEntretien || session?.config?.typeEntretien || null;
  const statut = session?.statut || "EN_COURS";
  const finishedAt = session?.finishedAt;

  const criteria = CRITERIA_ORDER.map((c) => ({
    ...c,
    label: t(c.labelKey),
    score: summary?.criteriaAverages?.[c.key] ?? 0,
  }));

  const scoreColor = (v) => {
    if (v == null) return "muted";
    if (v >= 70) return "good";
    if (v >= 50) return "mixed";
    return "low";
  };

  async function handleDownloadPdf() {
    if (!selectedId) return;
    setDownloadingPdf(true); setError("");
    try { await downloadReportPdf(selectedId); }
    catch (e) { setError(e.message); }
    finally { setDownloadingPdf(false); setExportOpen(false); }
  }

  async function handleDownloadMd() {
    if (!selectedId) return;
    setDownloadingMd(true); setError("");
    try { await downloadReportMd(selectedId); }
    catch (e) { setError(e.message); }
    finally { setDownloadingMd(false); setExportOpen(false); }
  }

  async function handleGenerateIdeal() {
    if (!selectedId) return;
    setGeneratingIdeal(true); setError("");
    try {
      await generateBilan(selectedId, { langue: lang });
      const [sess2, rep2] = await Promise.all([getSession(selectedId), getReport(selectedId)]);
      setSession(sess2); setReport(rep2);
    } catch (e) { setError(e.message); }
    finally { setGeneratingIdeal(false); }
  }

  async function handleDelete() {
    if (!selectedId) return;
    setDeleteConfirm(true);
  }

  async function confirmDelete() {
    if (!selectedId) return;
    if (!window.confirm(t("res.deleteConfirm"))) return;
    setError("");
    try {
      await deleteSession(selectedId);
      localStorage.removeItem(SESSION_KEY);
      const d = await listSessions();
      setSessions(d.sessions || []);
      setSession(null); setReport(null);
      setSelectedId(d.sessions?.[0]?.id || "");
      setDeleteConfirm(false);
    } catch (e) { setError(e.message); }
  }

  function resumeSession() {
    if (!selectedId) return;
    localStorage.setItem(SESSION_KEY, selectedId);
    onNavigate("interview");
  }

  if (loading) return <p className="hint">{t("res.loading")}</p>;

  if (!sessions.length) {
    return (
      <>
        <div className="results-header">
          <div className="results-header-left">
            <h1>{t("res.emptyTitle")}</h1>
          </div>
          <div className="results-header-actions">
            <button className="btn" onClick={() => onNavigate("interview")}>{t("res.goSim")}</button>
          </div>
        </div>
        <div className="card">
          <p>{t("res.emptyText")}</p>
          <div className="row">
            <button className="btn" onClick={() => onNavigate("interview")}>{t("res.goSim")}</button>
          </div>
        </div>
      </>
    );
  }

  // Session sélectionnée mais sans aucune réponse → Empty State
  if (session && !hasAnswers) {
    return (
      <>
        <div className="results-header">
          <div className="results-header-left">
            <h1>{poste || t("res.untitledRole")}</h1>
            <div className="results-header-meta">
              <span className="status-badge">{statut === "TERMINEE" ? t("res.status.completed") : t("res.status.inProgress")}</span>
              {finishedAt && <span>{new Date(finishedAt).toLocaleString("fr-FR")}</span>}
            </div>
          </div>
          <div className="results-header-actions">
            <button className="btn" onClick={resumeSession}>{t("res.header.resumeSession")}</button>
          </div>
        </div>
        <div className="empty-state">
          <div className="empty-icon"><Icon name="alert" size={32} /></div>
          <h2>{t("res.empty.state.title")}</h2>
          <p>{t("res.empty.state.desc")}</p>
          <button className="btn" onClick={resumeSession}>{t("res.empty.state.cta")}</button>
        </div>
      </>
    );
  }

  if (!session || !summary) {
    return (
      <>
        <div className="results-header">
          <div className="results-header-left"><h1>{t("res.title")}</h1></div>
          <div className="results-header-actions">
            <button className="btn" onClick={() => onNavigate("interview")}>{t("res.header.resumeSession")}</button>
          </div>
        </div>
        {error && <div className="alert error" role="alert">{error}</div>}
        <div className="card"><p className="hint">{t("res.noEvalType")}</p></div>
      </>
    );
  }

  return (
    <>
      {/* ================= 1. BARRE D'EN-TÊTE & ACTIONS ================= */}
      <div className="results-header">
        <div className="results-header-left">
          <h1>{poste || t("res.untitledRole")}</h1>
          <div className="results-header-meta">
            <span className={`status-badge ${statut === "TERMINEE" ? "done" : ""}`}>
              {statut === "TERMINEE" ? t("res.status.completed") : t("res.status.inProgress")}
            </span>
            {company && <span>{company}</span>}
            {finishedAt && <span>{new Date(finishedAt).toLocaleString("fr-FR")}</span>}
          </div>
        </div>

        <div className="results-header-actions">
          <div className="export-menu">
            <button
              className="export-trigger"
              onClick={() => setExportOpen(!exportOpen)}
              aria-expanded={exportOpen}
              aria-label={t("res.header.export")}
            >
              <Icon name="download" size={16} /> {t("res.header.export")} <Icon name="chevron-down" size={14} />
            </button>
            {exportOpen && (
              <div className="export-dropdown">
                <button type="button" onClick={handleDownloadPdf} disabled={downloadingPdf}>
                  <Icon name="file-text" size={14} /> {downloadingPdf ? t("res.preparingPdf") : t("res.header.exportPdf")}
                </button>
                <button type="button" onClick={handleDownloadMd} disabled={downloadingMd}>
                  <Icon name="file-text" size={14} /> {downloadingMd ? t("res.preparingMd") : t("res.header.exportMd")}
                </button>
              </div>
            )}
          </div>
          <button className="btn" onClick={resumeSession} disabled={!session?.id}>
            {t("res.header.resumeSession")}
          </button>
          <button
            className="icon-btn delete-btn"
            onClick={handleDelete}
            title={t("res.header.delete")}
            aria-label={t("res.header.delete")}
          >
            <Icon name="trash" size={18} />
          </button>
          {deleteConfirm && (
            <div className="export-dropdown" style={{ minWidth: "220px" }}>
              <div style={{ padding: "10px 12px", fontSize: ".9rem", color: "var(--ink)" }}>
                {t("res.deleteConfirm")}
              </div>
              <div className="row" style={{ marginTop: 10, justifyContent: "flex-end", gap: 8 }}>
                <button className="btn secondary small" onClick={() => setDeleteConfirm(false)}>Annuler</button>
                <button className="btn danger small" onClick={confirmDelete}>Supprimer</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && <div className="alert error" role="alert">{error}</div>}

      {/* ================= 2. CARTE PRINCIPALE DE SCORE (HERO) ================= */}
      <section className="hero-score">
        <div className="hero-score-left">
          <div className="circular-score" aria-label={t("res.scoreLabel", { n: overallScore ?? "—" })}>
            <svg width="96" height="96" viewBox="0 0 96 96">
              <circle className="score-ring-track" cx="48" cy="48" r="40" fill="none" strokeWidth="8" />
              <circle
                className="score-ring-fill"
                cx="48" cy="48" r="40" fill="none" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 40}
                strokeDashoffset={2 * Math.PI * 40 - (overallScore != null ? (overallScore / 100) * 2 * Math.PI * 40 : 0)}
              />
            </svg>
            <div className="score-content">
              <div className="score-value">{overallScore != null ? overallScore : "—"}</div>
              <div className="score-sub">/100</div>
            </div>
            <button className="info-btn" title={t("res.score.disclaimer")} aria-label={t("res.score.disclaimer")}>
              <Icon name="info" size={16} />
            </button>
          </div>
          <div className="mini-badges">
            <span className="mini-badge">{answeredCount}/{totalQuestions} {t("res.score.answered")}</span>
            <span className="mini-badge">{t("res.score.avgTime")} —</span>
            <span className="mini-badge">{niveau || "—"}</span>
          </div>
          <div className="disclaimer">{t("res.score.disclaimer")}</div>
        </div>

        <div className="hero-score-right">
          <h3>{t("res.analysis.global")}</h3>
          <p className="summary-text">
            {t("res.analysis.summary")}
          </p>
          <div className="criteria-bars">
            {criteria.length ? criteria.map((c) => (
              <div key={c.key} className="criterion-bar">
                <div className="criterion-bar-top">
                  <strong>{c.label}</strong>
                  <span>{c.score}/100</span>
                </div>
                <div className="progress slim">
                  <div className={`progress-bar ${scoreColor(c.score)}`} style={{ width: `${c.score}%` }} />
                </div>
                {c.score === 0 && <p className="hint">{t("res.criteria.none")}</p>}
              </div>
            )) : <p className="hint">{t("res.criteria.none")}</p>}
          </div>
        </div>
      </section>

      {/* ================= 3. BILAN STRUCTURÉ UNIFIÉ ================= */}
      <section className="bilan-unified">
        <div className="bilan-columns">
          <div className="bilan-col strengths-col">
            <h4>{t("res.strengths")}</h4>
            {report?.bilan?.pointsForts?.length
              ? <ul className="plain-list">{report.bilan.pointsForts.map((x, i) => <li key={i}>{stripMarkdown(x)}</li>)}</ul>
              : <p className="hint">{t("res.noStrengths")}</p>}
          </div>
          <div className="bilan-col axes-col">
            <h4>{t("res.axes")}</h4>
            {report?.bilan?.axesAmelioration?.length
              ? <ul className="plain-list">{report.bilan.axesAmelioration.map((x, i) => <li key={i}>{stripMarkdown(x)}</li>)}</ul>
              : <p className="hint">{t("res.noAxes")}</p>}
          </div>
        </div>

        <div className="recos-section">
          <h4>{t("res.recs")}</h4>
          {report?.bilan?.recommandations?.length ? (
            <div className="recos-list">
              {report.bilan.recommandations.map((r, i) => (
                <div key={i} className="reco-card">
                  <span className="reco-num">{i + 1}</span>
                  <p>{stripMarkdown(r)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="hint">{t("res.noRecs")}</p>
          )}
          <button className="btn secondary" disabled={!selectedId || generatingIdeal} onClick={handleGenerateIdeal}>
            {generatingIdeal ? t("ideal.generating") : t("res.bilan.generateIdeal")}
          </button>
        </div>
      </section>

      {/* ================= 4. ÉVALUATIONS QUESTION PAR QUESTION ================= */}
      <section className="questions-eval">
        <h2>{t("res.questions.title")}</h2>
        {(session?.questions || []).map((q, i) => {
          const rec = (session?.answers || []).find((a) => a.questionId === q.id);
          const open = openQ[q.id];
          const evalScore = rec?.evaluation?.overallScore;
          const isPassed = (session?.skippedQuestions || []).includes(q.id) && !rec;
          const badgeVariant = evalScore != null ? scoreColor(evalScore) : (isPassed ? "muted" : "muted");

          return (
            <div key={q.id} className="question-accordion">
              <button
                className="accordion-trigger"
                onClick={() => setOpenQ({ ...openQ, [q.id]: !open })}
                aria-expanded={open}
                aria-label={`Q${i + 1} ${q.question}`}
              >
                <div className="accordion-left">
                  <div className="accordion-row">
                    <span className={`badge category`}>{t(`cat.${q.category}`)}</span>
                    <span className="accordion-number">Q{i + 1}</span>
                  </div>
                  <span className="accordion-question">{stripMarkdown(q.question)}</span>
                </div>
                <div className="accordion-right">
                  {rec?.evaluation ? (
                    <span className={`score-badge ${scoreColor(evalScore)}`}>{evalScore}/100</span>
                  ) : isPassed ? (
                    <span className="badge relance">{t("res.passed")}</span>
                  ) : (
                    <span className="score-badge">{t("res.notAnswered")}</span>
                  )}
                  <Icon name="chevron-down" size={16} style={{ transform: open ? "rotate(180deg)" : "rotate(0)" }} />
                </div>
              </button>

              {open && (
                <div className="accordion-content">
                  <div className="section">
                    <span className="section-label">{t("res.questions.yourAnswer")}</span>
                    <p>{stripMarkdown(rec?.answer || "")}</p>
                  </div>
                  {rec?.evaluation && (
                    <div className="section">
                      <span className="section-label">{t("res.questions.aiFeedback")}</span>
                      <EvaluationCard evaluation={rec.evaluation} title={t("res.evalQ", { n: i + 1 })} />
                    </div>
                  )}
                  {rec?.followUp && (
                    <div className="section">
                      <span className="section-label">{t("res.questions.followup")}</span>
                      <p><strong>{t("res.followupLabel")}</strong> {stripMarkdown(rec.followUp.question)}</p>
                      {rec.followUpAnswer ? (
                        <>
                          <p><strong>{t("res.followupAnswer")}</strong> {stripMarkdown(rec.followUpAnswer)}</p>
                          {rec.followUpEvaluation && <EvaluationCard evaluation={rec.followUpEvaluation} title={t("res.followupEval")} />}
                        </>
                      ) : (
                        <p className="hint">{t("res.notAnsweredYet")}</p>
                      )}
                    </div>
                  )}
                  <div className="section">
                    <span className="section-label">{t("res.questions.idealAnswer")}</span>
                    <p className="hint">
                      {stripMarkdown(
                        report?.interview?.find((e) => e.question?.id === q.id)?.idealExample
                        || report?.bilan?.idealExamples?.[q.id]
                        || ""
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
