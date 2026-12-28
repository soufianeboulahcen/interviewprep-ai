import { useEffect, useState } from "react";
import { listSessions, getReport, getBilan, downloadReportMd, deleteSession } from "../services/api.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";

// Insights aggregates ONLY real stored sessions/evaluations. Where data is
// thin (e.g. fewer than 2 scored sessions) it says so instead of inventing
// charts or statistics.
export default function InsightsPage({ onNavigate }) {
  const { t, lang } = useLanguage();
  const [sessions, setSessions] = useState([]);
  const [report, setReport] = useState(null);
  const [bilan, setBilan] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [busyBilan, setBusyBilan] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await listSessions();
        if (!alive) return;
        const list = d.sessions || [];
        setSessions(list);
        const focus = list.find((s) => s.status === "completed" && s.summary?.overallIndicativeScore != null) || list[0];
        if (focus) {
          setFocusId(focus.id);
          try { const r = await getReport(focus.id); if (alive) setReport(r); } catch { /* report optional */ }
          try { const b = await getBilan(focus.id); if (alive) setBilan(b.bilan || null); } catch { /* bilan généré à la demande */ }
        }
      } catch (e) { if (alive) setError(e.message); }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  async function handleExportMd() {
    if (!focusId) return;
    setBusyBilan(true); setError("");
    try { await downloadReportMd(focusId); }
    catch (e) { setError(e.message); }
    finally { setBusyBilan(false); }
  }

  async function handleDeleteFocus() {
    if (!focusId) return;
    if (!window.confirm(t("ins.deleteConfirm"))) return;
    setBusyBilan(true); setError("");
    try {
      await deleteSession(focusId);
      const d = await listSessions();
      setSessions(d.sessions || []);
      setReport(null); setBilan(null); setFocusId(null);
      const next = (d.sessions || []).find((x) => x.status === "completed") || (d.sessions || [])[0];
      if (next) {
        setFocusId(next.id);
        try { setReport(await getReport(next.id)); } catch { /* ignore */ }
        try { const b = await getBilan(next.id); setBilan(b.bilan || null); } catch { /* ignore */ }
      }
    } catch (e) { setError(e.message); }
    finally { setBusyBilan(false); }
  }

  if (loading) return <p className="hint">{t("ins.loading")}</p>;

  if (!sessions.length) {
    return (
      <>
        <h1>{t("ins.title")}</h1>
        <div className="card">
          <p>{t("ins.empty")}</p>
          <div className="row"><button className="btn" onClick={() => onNavigate("mock")}>{t("ins.goMock")}</button></div>
        </div>
      </>
    );
  }

  const scored = sessions.filter((s) => s.summary?.overallIndicativeScore != null);
  const totalAnswered = sessions.reduce((a, s) => a + (s.answeredCount || 0), 0);
  const avgOverall = scored.length ? Math.round(scored.reduce((a, s) => a + s.summary.overallIndicativeScore, 0) / scored.length) : null;
  const chronological = [...sessions].reverse(); // API lists newest first
  const criteria = report?.summary?.criteriaAverages || {};
  const CRIT_FR = { relevance: t("crit.relevance"), clarity: t("crit.clarity"), completeness: t("crit.completeness"), technicalAccuracy: t("crit.technicalAccuracy"), examples: t("crit.examples"), alignment: t("crit.alignment") };

  return (
    <>
      <h1>{t("ins.title")}</h1>
      <p className="hint">{t("ins.intro", { n: sessions.length, a: totalAnswered })}</p>
      {error && <div className="alert error" role="alert">{error}</div>}

      <div className="stat-row">
        <div className="stat"><div className="num">{sessions.length}</div><div className="lbl">{t("ins.sessions")}</div></div>
        <div className="stat"><div className="num">{totalAnswered}</div><div className="lbl">{t("ins.answered")}</div></div>
        <div className="stat"><div className="num">{avgOverall ?? "—"}</div><div className="lbl">{t("ins.avgScore")}</div></div>
        <div className="stat"><div className="num">{scored.length}</div><div className="lbl">{t("ins.scoredSessions")}</div></div>
      </div>

      <div className="grid two">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("ins.trend")}</h3>
          {scored.length >= 2 ? (
            chronological.filter((s) => s.summary?.overallIndicativeScore != null).map((s) => (
              <div key={s.id} className="session-rowitem">
                <span style={{ minWidth: 150 }}>{new Date(s.createdAt).toLocaleDateString(lang)} · {s.title || s.poste || t("ins.sessionFallback")}</span>
                <span className="trend-bar" aria-hidden="true"><div style={{ width: `${s.summary.overallIndicativeScore}%` }} /></span>
                <strong>{s.summary.overallIndicativeScore}/100</strong>
              </div>
            ))
          ) : (
            <p className="hint">{t("ins.trendNA", { n: scored.length })}</p>
          )}
          <h4>{t("ins.allSessions")}</h4>
          {chronological.map((s) => (
            <div key={s.id} className="session-rowitem">
              <span>{new Date(s.createdAt).toLocaleString(lang)} · {s.title || s.poste || t("ins.sessionFallback")} ({s.status === "completed" ? "TERMINEE" : "EN_COURS"})</span>
              <span className="hint">{t("res.answeredMeta", { a: s.answeredCount, t: s.questionCount })}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("ins.byCriterionLatest")}</h3>
          {Object.keys(criteria).length ? Object.entries(criteria).map(([k, v]) => (
            <div key={k} className="criterion">
              <div className="criterion-top"><strong>{CRIT_FR[k] || k}</strong><span>{v}/100</span></div>
              <div className="progress slim"><div style={{ width: `${v}%` }} /></div>
            </div>
          )) : <p className="hint">{t("ins.noEvalFocus")}</p>}
        </div>
      </div>

      <div className="grid two">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("ins.strengthsTitle")}</h3>
          {report?.mainStrengths?.length
            ? <ul className="plain-list">{report.mainStrengths.map((s, i) => <li key={i}>✓ {s}</li>)}</ul>
            : <p className="hint">{t("ins.noStrengths")}</p>}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t("ins.areasTitle")}</h3>
          {report?.areasToImprove?.length
            ? <ul className="plain-list">{report.areasToImprove.map((s, i) => <li key={i}>{s}</li>)}</ul>
            : <p className="hint">{t("ins.noAreas")}</p>}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>{t("ins.bilanTitle")}
          {(bilan?.date || report?.bilan?.date) && <span className="hint"> · {new Date(bilan?.date || report.bilan.date).toLocaleString("fr-FR")}</span>}
          {(bilan?.partiel || report?.bilan?.partiel) && <span className="badge relance"> {t("ins.partialBadge")}</span>}
        </h3>
        <div className="grid two">
          <div>
            <h4>{t("res.strengths")}</h4>
            {(bilan?.pointsForts?.length || report?.bilan?.pointsForts?.length)
              ? <ul className="plain-list">{(bilan?.pointsForts || report.bilan.pointsForts).map((x, i) => <li key={i}>✓ {x}</li>)}</ul>
              : <p className="hint">{t("res.noStrengths")}</p>}
          </div>
          <div>
            <h4>{t("res.axes")}</h4>
            {(bilan?.axesAmelioration?.length || report?.bilan?.axesAmelioration?.length)
              ? <ul className="plain-list">{(bilan?.axesAmelioration || report.bilan.axesAmelioration).map((x, i) => <li key={i}>○ {x}</li>)}</ul>
              : <p className="hint">{t("res.noAxes")}</p>}
          </div>
        </div>
        <h4>{t("res.recs")}</h4>
        {(bilan?.recommandations?.length || report?.bilan?.recommandations?.length)
          ? <ol className="plain-list">{(bilan?.recommandations || report.bilan.recommandations).map((x, i) => <li key={i}>{x}</li>)}</ol>
          : <p className="hint">{t("res.noRecs")}</p>}
        <div className="row">
          <button className="btn" disabled={!focusId || busyBilan} onClick={handleExportMd}>{busyBilan ? t("ins.preparing") : t("ins.exportMd")}</button>
          <button className="btn danger" disabled={!focusId || busyBilan} onClick={handleDeleteFocus}>{t("ins.deleteSession")}</button>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>{t("ins.recsTitle")}</h3>
        {report?.recommendations?.length
          ? <ol className="plain-list">{report.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ol>
          : <p className="hint">{t("ins.noRecs")}</p>}
        <div className="row">
          <button className="btn" onClick={() => onNavigate("progress")}>{t("ins.openProgress")}</button>
          <button className="btn secondary" onClick={() => onNavigate("mock")}>{t("ins.backMock")}</button>
        </div>
      </div>
    </>
  );
}
