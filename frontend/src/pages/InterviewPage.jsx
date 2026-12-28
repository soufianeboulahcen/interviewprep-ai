import { useEffect, useMemo, useRef, useState } from "react";
import {
  createSession, getSession, submitAnswer, submitFollowUpAnswer,
  finishSession, restartSession, skipQuestion, stopSession, generateNextQuestion, getIndice,
} from "../services/api.js";

import EvaluationCard from "../components/EvaluationCard.jsx";
import { speakText, stopSpeaking, startDictation, isSttSupported } from "../services/voice.js";
import { Lightbulb, Volume2, Mic, Square } from "lucide-react";
import { stripMarkdown } from "../utils/text.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";

const SESSION_KEY = "interviewprep.sessionId.v1";
const ANALYSIS_KEY = "interviewprep.analysis.v1";

function loadAnalysis() {
  try { return JSON.parse(localStorage.getItem(ANALYSIS_KEY)); } catch { return null; }
}

export default function InterviewPage({ onNavigate }) {
  const { t, lang } = useLanguage();
  const catFr = (c) => t(`cat.${c}`);
  const [analysis] = useState(loadAnalysis);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [followDraft, setFollowDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const [lastRetry, setLastRetry] = useState(null); // dernière action échouée (réessai sans perte)
  const [indiceByQ, setIndiceByQ] = useState({});
  const [speaking, setSpeaking] = useState(false);
  const [dictating, setDictating] = useState(null); // "answer" | "followup" | null
  const stopDictationRef = useRef(null);

  // Resume the saved session (backend persistence) if there is one for these questions.
  useEffect(() => {
    let alive = true;
    const savedId = localStorage.getItem(SESSION_KEY);
    (async () => {
      try {
        if (savedId) {
          const s = await getSession(savedId);
          if (alive) setSession(s);
        }
      } catch { /* stale id — user can start a new session */ }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const questions = session?.questions || [];
  const current = questions[index];
  const record = useMemo(
    () => session?.answers?.find((a) => a.questionId === current?.id) || null,
    [session, current]
  );
  const answeredCount = session?.summary?.answeredCount ?? session?.answers?.length ?? 0;

  // Brouillon persistant : si l'envoi échoue (ex. IA indisponible), le texte
  // saisi n'est jamais perdu — il est restauré depuis localStorage.
  const draftKey = (qid) => `interviewprep.draft.${session?.id || "none"}.${qid}`;
  useEffect(() => {
    const saved = current ? localStorage.getItem(draftKey(current.id)) : null;
    setDraft(record?.answer || saved || "");
    setShowWhy(false);
  }, [index, record?.questionId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (session && current && draft !== (record?.answer || "")) localStorage.setItem(draftKey(current.id), draft);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { stopSpeaking(); stopDictationRef.current?.(); }, []);

  const chatEndRef = useRef(null);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [index, session?.answers?.length, questions.length]);

  async function run(fn) {
    setBusy(true); setError("");
    try { const r = await fn(); setLastRetry(null); return r; }
    catch (e) { setError(e.message); setLastRetry(() => fn); throw e; }
    finally { setBusy(false); }
  }

  async function handleRetry() {
    if (!lastRetry) return;
    const s = await run(lastRetry).catch(() => null);
    if (s && s.id) setSession(s);
  }

  const errorAlert = error ? (
    <div className="alert error" role="alert">
      <span>{error}</span>{" "}
      {lastRetry && <button className="btn small" disabled={busy} onClick={handleRetry}>{busy ? t("int.retrying") : t("int.retry")}</button>}
    </div>
  ) : null;

  async function handleStart() {
    if (!analysis?.questions?.questions?.length) return;
    let cfg = {};
    try { cfg = JSON.parse(localStorage.getItem("interviewprep.sessionConfig.v1")) || {}; } catch { cfg = {}; }
    let cvText = "", fichePoste = "";
    try { cvText = JSON.parse(localStorage.getItem("interviewprep.cv.v1"))?.text || ""; } catch { /* ignore */ }
    try { fichePoste = JSON.parse(localStorage.getItem("interviewprep.jobDescription.v1"))?.description || ""; } catch { /* ignore */ }
    const s = await run(() => createSession({
      questions: analysis.questions.questions,
      jobAnalysis: analysis.jobAnalysis,
      matching: analysis.matching,
      config: { useLlm: true, dynamicLlm: true, nbQuestions: 5, ...cfg, langue: lang, cvText, fichePoste },
    })).catch(() => null);
    if (s) {
      localStorage.setItem(SESSION_KEY, s.id);
      setSession(s); setIndex(0);
    }
  }

  async function handleSubmitAnswer() {
    if (!current || !draft.trim()) return;
    const s = await run(() => submitAnswer(session.id, current.id, draft)).catch(() => null);
    if (s) setSession(s);
  }

  async function handleSubmitFollowUp() {
    if (!current || !followDraft.trim()) return;
    const s = await run(() => submitFollowUpAnswer(session.id, current.id, followDraft)).catch(() => null);
    if (s) { setSession(s); setFollowDraft(""); }
  }

  async function handleFinish() {
    const s = await run(() => finishSession(session.id)).catch(() => null);
    if (s) setSession(s);
  }

  async function handleSkip() {
    if (!current) return;
    const r = await run(() => skipQuestion(session.id, current.id)).catch(() => null);
    if (r) {
      setSession(r);
      if (r.nextQuestionId) {
        const ni = r.questions.findIndex((q) => q.id === r.nextQuestionId);
        if (ni >= 0) setIndex(ni);
      }
    }
  }

  async function handleStop() {
    if (!window.confirm(t("int.stopConfirm"))) return;
    const s = await run(() => stopSession(session.id)).catch(() => null);
    if (s) { setSession(s); onNavigate("progress"); }
  }

  async function handleGenerateIa(replaceCurrent) {
    let cvText = "", fichePoste = "";
    try { cvText = JSON.parse(localStorage.getItem("interviewprep.cv.v1"))?.text || ""; } catch { /* ignore */ }
    try { fichePoste = JSON.parse(localStorage.getItem("interviewprep.jobDescription.v1"))?.description || ""; } catch { /* ignore */ }
    const payload = { cvText, fichePoste, langue: lang, questionId: replaceCurrent ? current.id : undefined };
    const r = await run(() => generateNextQuestion(session.id, payload)).catch(() => null);
    if (r) {
      setSession(r);
      if (!replaceCurrent) setIndex(r.questions.length - 1); // aller à la question ajoutée
    }
  }

  async function handleIndice() {
    if (!current) return;
    const r = await run(() => getIndice(session.id, { questionId: current.id, draft, langue: lang })).catch(() => null);
    if (r?.indice) setIndiceByQ((m) => ({ ...m, [current.id]: r.indice.pistes }));
  }

  function handleListen() {
    if (!current) return;
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    if (speakText(current.question, lang)) setSpeaking(true);
    else setError(t("vocal.unsupported"));
  }

  function handleDictate(target) {
    if (dictating) { stopDictationRef.current?.(); return; }
    if (!isSttSupported()) { setError(t("vocal.unsupported")); return; }
    const append = target === "followup"
      ? (txt) => setFollowDraft((d) => d + txt)
      : (txt) => setDraft((d) => d + txt);
    const stop = startDictation({
      lang,
      onText: append,
      onError: () => { setDictating(null); stopDictationRef.current = null; setError(t("vocal.error")); },
      onEnd: () => { setDictating(null); stopDictationRef.current = null; },
    });
    if (!stop) { setError(t("vocal.unsupported")); return; }
    stopDictationRef.current = stop;
    setDictating(target);
  }

  async function handleRestart() {
    if (!window.confirm(t("int.restartConfirm"))) return;
    const s = await run(() => restartSession(session.id)).catch(() => null);
    if (s) { setSession(s); setIndex(0); setDraft(""); }
  }

  if (loading) return <p className="hint">{t("int.loading")}</p>;

  if (!session) {
    const qs = analysis?.questions?.questions || [];
    return (
      <>
        <h1>{t("int.noSessionTitle")}</h1>
        {qs.length ? (
          <div className="card">
            <p>{t("int.hasQuestions", { n: qs.length })}
              ({Object.entries(qs.reduce((acc, q) => ({ ...acc, [q.category]: (acc[q.category] || 0) + 1 }), {}))
                .map(([k, v]) => `${catFr(k)}: ${v}`).join(" · ")}).</p>
            <p className="hint">{t("int.introNoSession")}</p>
            {errorAlert}
            <div className="row">
              <button className="btn" disabled={busy} onClick={handleStart}>{busy ? t("int.starting") : t("int.start")}</button>
            </div>
          </div>
        ) : (
          <div className="card">
            <p>{t("int.noQuestions")}</p>
            <div className="row">
              <button className="btn" onClick={() => onNavigate("analysis")}>{t("int.goAnalysis")}</button>
            </div>
          </div>
        )}
      </>
    );
  }

  const pct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
  const matchData = session.matchScore || {
    scorePercent: session.matching?.scorePercent ?? null,
    matchedSkills: [...(session.matching?.technical || []), ...(session.matching?.soft || [])].filter((r) => r.status === "matched").map((r) => r.name),
    skillsToStrengthen: [...(session.matching?.technical || []), ...(session.matching?.soft || [])].filter((r) => r.status === "missing" && r.level === "mandatory").map((r) => r.name),
  };

  const answerOf = (qid) => session.answers?.find((a) => a.questionId === qid) || null;
  const followUpPending = Boolean(record?.followUp && !record.followUpEvaluation);

  return (
    <>
      <h1>{t("int.title")} {session.status === "completed" && <span className="badge matched">{t("int.finished")}</span>}</h1>
      <p className="hint">{t("int.hint")}{record?.followUp && !record.followUpEvaluation ? t("int.hintPending") : ""}</p>
      {errorAlert}

      <div className="interview-layout">
        <div className="interview-main">
      <div className="chat-shell">
        <div className="chat-head">
          <div className="row spread" style={{ marginTop: 0 }}>
            <strong>{t("int.questionOf", { i: index + 1, t: questions.length })}</strong>
            <span className="hint">{t("int.answeredSkipped", { a: answeredCount, s: (session.skippedQuestions || []).length, pct })}</span>
          </div>
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label={t("int.progressLabel", { pct })}><div style={{ width: `${pct}%` }} /></div>
          <div className="dots" aria-label={t("int.jumpToQuestion")}>
            {questions.map((q, i) => {
              const done = session.answers?.some((a) => a.questionId === q.id);
              const skipped = (session.skippedQuestions || []).includes(q.id) && !done;
              return <button key={q.id} title={`Question ${i + 1}${skipped ? " (passée)" : ""}`} aria-label={t("int.goToQuestionAria", { n: i + 1 })} className={`dot ${i === index ? "current" : ""} ${done ? "done" : ""} ${skipped ? "skipped" : ""}`} onClick={() => setIndex(i)}>{i + 1}</button>;
            })}
          </div>
        </div>

        {current && (
          <>
            <div className="chat-body" aria-live="polite">
              {questions.slice(0, index + 1).map((q, i) => {
                const rec = answerOf(q.id);
                return (
                  <div key={q.id} style={{ display: "contents" }}>
                    <div className="msg ai">
                      <div className="msg-avatar" aria-hidden="true">{t("int.aiAvatar")}</div>
                      <div className="msg-bubble">
                        <div className="msg-meta">{t("int.interviewer")} · {catFr(q.category)}{i < index ? ` · Q${i + 1}` : ""} {q.source === "llm" && <span className="badge ia">{t("int.questionIA")}</span>} {q.isFollowUp && <span className="badge relance">{t("int.relanceIA")}</span>}</div>
                        <p className="msg-text">{stripMarkdown(q.question)}</p>
                        {i === index && q.rationale && (
                          <>
                            <button className="btn secondary small" style={{ marginTop: 10 }} onClick={() => setShowWhy((v) => !v)}>
                              {showWhy ? t("int.hideWhy") : t("int.whyBtn")}
                            </button>
                            {showWhy && <p className="hint" style={{ marginTop: 8 }}>{q.rationale}</p>}
                            <button className="btn secondary small" style={{ marginTop: 8 }} onClick={speaking ? () => { stopSpeaking(); setSpeaking(false); } : handleListen}>
                              {speaking ? <Square size={14} strokeWidth={1.75} /> : <Volume2 size={14} strokeWidth={1.75} />} {speaking ? t("vocal.stopListen") : t("vocal.listen")}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {!rec?.answer && (session.skippedQuestions || []).includes(q.id) && (
                      <div className="msg candidate">
                        <div className="msg-avatar" aria-hidden="true">{t("int.you")}</div>
                        <div className="msg-bubble"><div className="msg-meta">{t("int.skippedTitle")}</div><p className="hint" style={{ margin: 0 }}>{t("int.skippedText")}</p></div>
                      </div>
                    )}
                    {rec?.answer && (
                      <div className="msg candidate">
                        <div className="msg-avatar" aria-hidden="true">{t("int.you")}</div>
                        <div className="msg-bubble"><div className="msg-meta">{t("int.yourAnswer")}</div><p className="msg-text">{rec.answer}</p></div>
                      </div>
                    )}
                  </div>
                );
              })}

              {record?.evaluation && (
                <div className="msg-eval">
                  <EvaluationCard evaluation={record.evaluation} />
                </div>
              )}

              {record?.followUp && (
                <div className="msg ai">
                  <div className="msg-avatar" aria-hidden="true">{t("int.aiAvatar")}</div>
                  <div className="msg-bubble">
                    <div className="msg-meta">{t("int.relanceIA")}</div>
                    <p className="msg-text">{stripMarkdown(record.followUp.question)}</p>
                  </div>
                </div>
              )}
              {record?.followUpEvaluation && (
                <>
                  <div className="msg candidate">
                    <div className="msg-avatar" aria-hidden="true">{t("int.you")}</div>
                    <div className="msg-bubble"><div className="msg-meta">{t("int.followupAnswerTitle")}</div><p className="msg-text">{record.followUpAnswer}</p></div>
                  </div>
                  <div className="msg-eval">
                    <EvaluationCard evaluation={record.followUpEvaluation} title={t("int.followupEvalTitle")} />
                  </div>
                </>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="row" style={{ padding: "0 20px" }}>
              {!record?.answer && session.status !== "completed" && (
                <>
                  <button className="btn secondary" disabled={busy} onClick={handleSkip}>{t("int.passQuestion")}</button>
                  {session.config?.dynamicLlm !== false && (
                    <button className="btn secondary" disabled={busy} onClick={() => handleGenerateIa(true)} title={t("int.replaceTitle")}>
                      {t("int.replaceByIA")}
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="chat-input">
              {!record?.answer && !followUpPending && (
                <>
                  <button className="btn secondary small" disabled={busy} onClick={handleIndice}><Lightbulb size={15} strokeWidth={1.75} /> {t("indice.btn")}</button>
                  {indiceByQ[current.id] && (
                    <div className="indice-box" role="note">
                      <h4>{t("indice.title")}</h4>
                      <ul className="plain-list">{indiceByQ[current.id].map((piste, i) => <li key={i}>{stripMarkdown(piste)}</li>)}</ul>
                    </div>
                  )}
                </>
              )}
              {followUpPending ? (
                <>
                  <label htmlFor="followup" style={{ marginTop: 0 }}>{t("int.followupLabel")}</label>
                  <div className="chat-input-row">
                    <textarea id="followup" value={followDraft} onChange={(e) => setFollowDraft(e.target.value)}
                      placeholder={t("int.followupPlaceholder")} maxLength={10000}
                      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && followDraft.trim()) handleSubmitFollowUp(); }} />
                    <button className={`btn secondary small vocal-btn ${dictating === "followup" ? "recording" : ""}`} disabled={busy} onClick={() => handleDictate("followup")}><Mic size={14} strokeWidth={1.75} /> {dictating === "followup" ? t("vocal.stopDictate") : t("vocal.dictate")}</button>
                    <button className="btn" disabled={busy || !followDraft.trim()} onClick={handleSubmitFollowUp}>
                      {busy ? t("int.evaluating") : t("int.sendFollowup")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label htmlFor="answer" style={{ marginTop: 0 }}>{record ? t("int.answerEditLabel") : t("int.answerLabel")}</label>
                  <div className="chat-input-row">
                    <textarea id="answer" value={draft} onChange={(e) => setDraft(e.target.value)}
                      placeholder={t("int.answerPlaceholder")} maxLength={10000}
                      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim() && draft.trim() !== (record?.answer || "")) handleSubmitAnswer(); }} />
                    <button className={`btn secondary small vocal-btn ${dictating === "answer" ? "recording" : ""}`} disabled={busy} onClick={() => handleDictate("answer")}><Mic size={14} strokeWidth={1.75} /> {dictating === "answer" ? t("vocal.stopDictate") : t("vocal.dictate")}</button>
                    <button className="btn" disabled={busy || !draft.trim() || draft.trim() === (record?.answer || "")} onClick={handleSubmitAnswer}>
                      {busy ? t("int.evaluating") : record ? t("int.resend") : t("int.sendAnswer")}
                    </button>
                  </div>
                  <p className="hint" style={{ margin: "8px 0 0" }}>{t("int.wordsHint", { n: draft.trim().split(/\s+/).filter(Boolean).length })}</p>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {current && (
        <>
          <div className="row spread">
            <button className="btn secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>{t("int.prev")}</button>
            {index < questions.length - 1 ? (
              <button className="btn" onClick={() => setIndex(index + 1)}>{t("int.next")}</button>
            ) : (
              <button className="btn" disabled={busy} onClick={handleFinish}>{t("int.finish")}</button>
            )}
          </div>

          <div className="card session-actions">
            <h3 style={{ marginTop: 0 }}>{t("int.controls")}</h3>
            <p className="hint">{t("int.statusLabel")} <strong>{session.status === "completed" ? t("int.finishedTxt") : "EN_COURS"}</strong> · {t("int.answersCount", { a: answeredCount, t: questions.length, s: (session.skippedQuestions || []).length, id: session.id.slice(0, 8) })}</p>
            <div className="row">
              {session.status !== "completed" && (
                <>
                  <button className="btn secondary" disabled={busy} onClick={handleFinish}>{t("int.finishSeeResults")}</button>
                  <button className="btn danger" disabled={busy} onClick={handleStop}>{t("int.stopBtn")}</button>
                  {session.config?.dynamicLlm !== false && (
                    <button className="btn secondary" disabled={busy} onClick={() => handleGenerateIa(false)}>{t("int.nextIA")}</button>
                  )}
                </>
              )}
              <button className="btn secondary" onClick={() => onNavigate("progress")}>{t("int.viewResults")}</button>
              <button className="btn secondary" onClick={() => onNavigate("mock")}>{t("int.allMocks")}</button>
              <button className="btn secondary danger" disabled={busy} onClick={handleRestart}>{t("int.restart")}</button>
              <button className="btn secondary" onClick={() => { localStorage.removeItem(SESSION_KEY); setSession(null); }}>
                {t("int.newSim")}
              </button>
            </div>
          </div>
        </>
      )}
        </div>
        <aside className="card match-card" aria-label={t("match.cardTitle")}>
          <h3 style={{ marginTop: 0 }}>{t("match.cardTitle")}</h3>
          {matchData.scorePercent != null && (
            <div className="match-score">
              <span className="match-score-num">{matchData.scorePercent}%</span>
              <span className="hint">{t("match.score")}</span>
            </div>
          )}
          {matchData.matchedSkills?.length > 0 && (
            <>
              <h4>{t("match.matched")}</h4>
              <div className="chips">{matchData.matchedSkills.slice(0, 10).map((sk, i) => <span key={i} className="badge matched">{sk}</span>)}</div>
            </>
          )}
          {matchData.skillsToStrengthen?.length > 0 && (
            <>
              <h4>{t("match.strengthen")}</h4>
              <div className="chips">{matchData.skillsToStrengthen.slice(0, 10).map((sk, i) => <span key={i} className="badge relance">{sk}</span>)}</div>
            </>
          )}
          <h4>{t("match.followup")}</h4>
          <div className="meta">
            <span>{t("match.levelType")} : <strong>{session.niveau || "—"} · {(session.typeEntretien || "").toString() || "—"}</strong></span>
            <span>{t("match.langue")} : <strong>{(session.langue || lang || "fr").toUpperCase()}</strong></span>
            <span>{t("int.statusLabel")} <strong>{session.status === "completed" ? "TERMINEE" : "EN_COURS"}</strong></span>
          </div>
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100"><div style={{ width: `${pct}%` }} /></div>
          <p className="hint">{t("int.answeredSkipped", { a: answeredCount, s: (session.skippedQuestions || []).length, pct })}</p>
        </aside>
      </div>
    </>
  );
}
