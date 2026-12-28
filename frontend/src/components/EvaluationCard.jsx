import { useLanguage } from "../i18n/LanguageContext.jsx";
import { stripMarkdown } from "../utils/text.js";

export default function EvaluationCard({ evaluation, title }) {
  const { t } = useLanguage();
  if (!evaluation) return null;
  const heading = title || t("eval.titleDefault");
  return (
    <div className="card eval-card">
      <div className="eval-head">
        <h3 style={{ margin: 0 }}>{heading}</h3>
        <span className="score-pill">{evaluation.overallScore}/100 · {evaluation.band}</span>
      </div>
      <p className="hint">{evaluation.disclaimer}</p>

      <div className="criteria">
        {Object.entries(evaluation.criteria || {}).map(([key, c]) => (
          <div key={key} className="criterion">
            <div className="criterion-top">
              <strong>{t(`crit.${key}`)}</strong>
              <span>{c.score}/100</span>
            </div>
            <div className="progress slim"><div style={{ width: `${c.score}%` }} /></div>
            <p className="hint" style={{ margin: 0 }}>{c.explanation}</p>
          </div>
        ))}
      </div>

      <div className="grid two">
        <div>
          <h4>{t("eval.strengths")}</h4>
          <ul className="plain-list">{(evaluation.strengths || []).map((s, i) => <li key={i}>✓ {s}</li>)}</ul>
        </div>
        <div>
          <h4>{t("eval.weaknesses")}</h4>
          <ul className="plain-list">{(evaluation.weaknesses || []).map((s, i) => <li key={i}>○ {s}</li>)}</ul>
        </div>
      </div>

      {!!evaluation.suggestions?.length && (
        <>
          <h4>{t("eval.suggestions")}</h4>
          <ul className="plain-list">{evaluation.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </>
      )}

      {evaluation.improvedExample && (
        <details className="improved">
          <summary>{t("eval.improvedSummary")}</summary>
          <pre className="extracted slim-pre">{stripMarkdown(evaluation.improvedExample)}</pre>
        </details>
      )}
    </div>
  );
}
