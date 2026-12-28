import { useMemo, useState } from "react";
import { Play, ArrowRight, Plus, Send, Sparkles, CheckCircle, AlertTriangle } from "lucide-react";
import { analyzeMatch, chatAssistant, createSession } from "../services/api.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { stripMarkdown, extractQuestions } from "../utils/text.js";

const RESULT_KEY = "interviewprep.analysis.v1";
const SESSION_KEY = "interviewprep.sessionId.v1";

function loadResult() {
  try { return JSON.parse(localStorage.getItem(RESULT_KEY)); } catch { return null; }
}
function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function SkillList({ title, items, t }) {
  if (!items?.length) return null;
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <div className="chips">
        {items.map((s) => (
          <span key={s.name} className="chip" title={s.evidence}>
            {s.name} <em>{s.level === "mandatory" ? t("ana.mandatory") : s.level === "optional" ? t("ana.optional") : s.level}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

function MatchTable({ title, items, t }) {
  if (!items?.length) return null;
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      {items.map((r) => (
        <div key={r.name} className="match-row">
          <span className={r.status === "matched" ? "badge matched" : "badge missing"}>
            {r.status === "matched" ? t("ana.present") : t("ana.absentCv")}
          </span>
          <div>
            <strong>{r.name}</strong> <span className="hint">({r.level === "mandatory" ? t("ana.mandatory") : r.level === "optional" ? t("ana.optional") : r.level})</span>
            <p className="hint" style={{ margin: "2px 0 0" }}>{r.explanation}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Jauge circulaire d'adéquation (%). */
function Gauge({ percent, label }) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const C = 2 * Math.PI * 44;
  return (
    <div className="gauge" role="img" aria-label={label}>
      <svg width="104" height="104" viewBox="0 0 104 104">
        <circle className="gauge-track" cx="52" cy="52" r="44" fill="none" strokeWidth="9" />
        <circle className="gauge-fill" cx="52" cy="52" r="44" fill="none" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C - (p / 100) * C} />
      </svg>
      <div className="gauge-num">{p}%</div>
    </div>
  );
}

export default function AnalysisPage({ cvResult, hasJob, onNavigate }) {
  const { t, lang } = useLanguage();
  const [result, setResult] = useState(loadResult);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState("questions"); // onglet actif par défaut : Questions
  const [addedQuestions, setAddedQuestions] = useState([]);
  // Panneau Coach IA (colonne droite)
  const [coachMessages, setCoachMessages] = useState([]);
  const [coachDraft, setCoachDraft] = useState("");
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachError, setCoachError] = useState("");
  const [lastCoachPrompt, setLastCoachPrompt] = useState(null);

  const ready = Boolean(cvResult?.text) && hasJob;
  const jd = useMemo(() => loadJson("interviewprep.jobDescription.v1"), []);
  const baseQuestions = result?.questions?.questions || [];
  const displayedQuestions = useMemo(
    () => [...baseQuestions, ...addedQuestions],
    [baseQuestions, addedQuestions]
  );

  async function handleRun() {
    setError(""); setRunning(true);
    try {
      const jdSaved = loadJson("interviewprep.jobDescription.v1");
      if (!jdSaved?.description) throw new Error(t("ana.errNoJd"));
      const data = await analyzeMatch(cvResult.text, jdSaved);
      setResult(data);
      setAddedQuestions([]);
      setCategory("all");
      setTab("questions");
      try { localStorage.setItem(RESULT_KEY, JSON.stringify(data)); } catch { /* keep in memory only */ }
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  }

  async function handleStartInterview() {
    if (!displayedQuestions.length) return;
    setStarting(true); setError("");
    try {
      let cfg = {};
      try { cfg = JSON.parse(localStorage.getItem("interviewprep.sessionConfig.v1")) || {}; } catch { cfg = {}; }
      const s = await createSession({
        questions: displayedQuestions,
        jobAnalysis: result.jobAnalysis,
        matching: result.matching,
        config: {
          langue: lang, niveau: cfg.niveau || "Confirmé", typeEntretien: cfg.typeEntretien || "Mixte",
          nbQuestions: displayedQuestions.length,
          poste: result.jobAnalysis?.title || jd?.title || "",
          fichePoste: jd?.description || "",
          cvText: cvResult?.text || "",
          useLlm: cfg.useLlm !== false, dynamicLlm: cfg.dynamicLlm !== false,
        },
      });
      localStorage.setItem(SESSION_KEY, s.id);
      onNavigate("interview");
    } catch (e) { setError(e.message); }
    finally { setStarting(false); }
  }

  // --- Coach IA (colonne droite) ---
  async function sendCoach(text, displayText) {
    const prompt = (text || "").trim();
    if (!prompt || coachBusy) return;
    setCoachError("");
    setCoachMessages((m) => [...m, { role: "user", content: displayText || prompt }]);
    setCoachBusy(true);
    setLastCoachPrompt({ text: prompt, displayText });
    try {
      const sessionId = loadJson(SESSION_KEY) ? localStorage.getItem(SESSION_KEY) : undefined;
      const r = await chatAssistant({
        message: prompt,
        langue: lang,
        sessionId: sessionId || undefined,
        cvText: cvResult?.text || "",
        fichePoste: jd?.description || "",
      });
      const reply = stripMarkdown(r.reply || "");
      setCoachMessages((m) => [...m, { role: "assistant", content: reply }]);
      setLastCoachPrompt(null);
    } catch (e) {
      setCoachError(e.message);
    } finally {
      setCoachBusy(false);
    }
  }

  function handleCoachSubmit() {
    const text = coachDraft.trim();
    if (!text) return;
    setCoachDraft("");
    sendCoach(text);
  }

  function addQuestionToList(questionText) {
    const clean = stripMarkdown(questionText).trim();
    if (!clean || displayedQuestions.some((q) => q.question === clean)) return;
    setAddedQuestions((prev) => [...prev, {
      id: `coach-${Date.now()}`,
      category: "role",
      question: clean,
      rationale: t("ana.customRationale"),
      evidence: {},
      source: "coach",
    }]);
    setTab("questions");
  }

  const counts = useMemo(() => {
    const c = {};
    for (const q of displayedQuestions) c[q.category] = (c[q.category] || 0) + 1;
    return c;
  }, [displayedQuestions]);

  const visibleQuestions = displayedQuestions.filter((q) => category === "all" || q.category === category);

  if (!ready) {
    const cvMissing = !cvResult?.text;
    const jobMissing = !hasJob;
    const canAnalyze = cvResult?.text && hasJob;

    return (
      <>
        <h1>{t("ana.title")}</h1>
        <div className="card rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-4">
          {/* CV Status Line */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {cvMissing ? (
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              ) : (
                <CheckCircle className="w-4 h-4 text-green-500" />
              )}
              <span>{t("ana.checklineCv")}</span>
            </div>
            <div className="flex items-center gap-1">
              {cvMissing ? (
                <span className="text-sm text-amber-500">{t("ana.checklistMissing")}</span>
              ) : (
                <span className="text-sm text-green-600">{t("ana.checklistRegistered")}</span>
              )}
              {cvMissing ? (
                <button className="btn btn-sm bg-teal-600 text-white">{t("ana.checklistImportCv")}</button>
              ) : (
                <a href="/cv" className="text-sm text-slate-500 underline">{t("ana.checklistModifyCv")}</a>
              )}
            </div>
          </div>
          {/* Job Status Line */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {jobMissing ? (
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              ) : (
                <CheckCircle className="w-4 h-4 text-green-500" />
              )}
              <span>{t("ana.checklineJob")}</span>
            </div>
            <div className="flex items-center gap-1">
              {jobMissing ? (
                <span className="text-sm text-amber-500">{t("ana.checklistMissing")}</span>
              ) : (
                <span className="text-sm text-green-600">{t("ana.checklistRegistered")}</span>
              )}
              {jobMissing ? (
                <button className="btn btn-sm bg-teal-600 text-white">{t("ana.checklistAddJob")}</button>
              ) : (
                <a href="/job" className="text-sm text-slate-500 underline">{t("ana.checklistModifyCv")}</a>
              )}
            </div>
          </div>
          {/* Main Action Button */}
          <button
            onClick={handleRun}
            className={`w-full py-2 rounded-lg ${canAnalyze ? "bg-teal-600 text-white hover:bg-teal-700" : "opacity-50 cursor-not-allowed text-sm"}`}
            disabled={!canAnalyze}
          >
            {canAnalyze ? t("ana.analyseStart") : null}
            {!canAnalyze && <p className="text-gray-500 text-sm mt-1 block">{t("ana.waitingCv")}</p>}
            {!canAnalyze && <p className="text-gray-500 text-sm mt-1 block">{t("ana.waitingJob")}</p>}
          </button>
        </div>
        {coachPanel}
      </>
    );
  }

  const ja = result?.jobAnalysis;
  const m = result?.matching;
  const matchedSkills = m ? [...(m.technical || []), ...(m.soft || [])].filter((r) => r.status === "matched") : [];
  const strengthenSkills = m ? [...(m.technical || []), ...(m.soft || [])].filter((r) => r.status === "missing" && r.level === "mandatory") : [];
  const categoriesPresent = result ? Object.keys(result.questions.categories || {}).filter((id) => counts[id]) : [];

  const coachPanel = (
    <aside className="coach-panel" aria-label={t("ana.coachTitle")}>
      <div className="coach-head">
        <h3><Sparkles size={16} strokeWidth={1.75} style={{ verticalAlign: "-3px" }} /> {t("ana.coachTitle")}</h3>
        <p><span className="coach-dot" /> {t("ana.coachSub")}</p>
      </div>
      <div className="coach-body" aria-live="polite">
        {!coachMessages.length && (
          <div className="msg ai" style={{ maxWidth: "100%" }}>
            <div className="msg-bubble"><p className="msg-text">{t("ana.coachWelcome")}</p></div>
          </div>
        )}
        {coachMessages.map((msg, i) => (
          <div key={i}>
            <div className={`msg ${msg.role === "assistant" ? "ai" : "candidate"}`} style={{ maxWidth: "100%" }}>
              <div className="msg-bubble">
                <div className="msg-meta">{msg.role === "assistant" ? t("ana.coachTitle") : t("asst.you")}</div>
                <p className="msg-text">{stripMarkdown(msg.content)}</p>
              </div>
            </div>
            {msg.role === "assistant" && extractQuestions(msg.content).length > 0 && (
              <div className="coach-suggest">
                {extractQuestions(msg.content).map((qText, qi) => (
                  <button key={qi} type="button" className="btn secondary small" disabled={coachBusy}
                    onClick={() => addQuestionToList(qText)}>
                    <Plus size={14} strokeWidth={1.75} /> {t("ana.addToQuestions")} — {stripMarkdown(qText)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {coachBusy && (
          <div className="msg ai" style={{ maxWidth: "100%" }}>
            <div className="msg-bubble"><span className="typing"><span /><span /><span /></span></div>
          </div>
        )}
        {coachError && (
          <div className="alert error" role="alert">
            <span>{coachError}</span>{" "}
            {lastCoachPrompt && <button className="btn small" disabled={coachBusy} onClick={() => sendCoach(lastCoachPrompt.text, lastCoachPrompt.displayText)}>{t("int.retry")}</button>}
          </div>
        )}
      </div>
      <div className="coach-input">
        <div className="coach-shortcuts">
          <button type="button" className="chip" disabled={coachBusy} onClick={() => sendCoach(t("ana.coachPromptTargeted"))}>{t("ana.coachShortcutTargeted")}</button>
          <button type="button" className="chip" disabled={coachBusy} onClick={() => sendCoach(t("ana.coachPromptModel"))}>{t("ana.coachShortcutModel")}</button>
          <button type="button" className="chip" disabled={coachBusy} onClick={() => sendCoach(t("ana.coachPromptSenior"))}>{t("ana.coachShortcutSenior")}</button>
        </div>
        <div className="chat-input-row">
          <textarea id="coach-input" value={coachDraft} disabled={coachBusy}
            onChange={(e) => setCoachDraft(e.target.value)}
            placeholder={t("ana.coachPlaceholder")}
            aria-label={t("ana.coachPlaceholder")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleCoachSubmit(); } }} />
          <button className="btn" disabled={coachBusy || !coachDraft.trim()} onClick={handleCoachSubmit} aria-label={t("asst.send")}>
            <Send size={16} strokeWidth={1.75} /> {t("asst.send")}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <h1>{t("ana.title")}</h1>
      <p className="hint">{t("ana.intro")}</p>
      <div className="row">
        <button className="btn" disabled={running} onClick={handleRun}>
          {running ? t("ana.running") : result ? t("ana.rerun") : t("ana.run")}
        </button>
        {result && <span className="hint">{t("ana.basedOn", { name: cvResult.fileName || t("ana.yourCv") })}</span>}
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}

      {!result ? (
        <div className="analysis-layout">
          <div className="analysis-main">
            <div className="card"><p className="hint">{t("ana.needBoth")}</p></div>
          </div>
          {coachPanel}
        </div>
      ) : (
        <div className="analysis-layout">
          <div className="analysis-main">
            {/* Bandeau compact d'adéquation */}
            <section className="card match-banner">
              <Gauge percent={m?.scorePercent ?? 0} label={t("ana.scoreLabel", { n: m?.scorePercent ?? "—" })} />
              <div className="match-banner-main">
                <h3 style={{ margin: "0 0 2px" }}>
                  {m?.candidateName || t("ana.matchTitle")}
                  {(ja.title || m?.candidateName) && <span className="hint"> · {ja.title || ""}</span>}
                </h3>
                <p className="hint" style={{ margin: "2px 0 8px" }}>
                  {t("ana.matchSummary", { matched: m.summary.matched, total: m.summary.totalRequirements, mm: m.summary.mandatoryMatched, mt: m.summary.mandatoryTotal })}
                </p>
                {matchedSkills.length > 0 && (
                  <div className="chips" style={{ marginBottom: 6 }}>
                    {matchedSkills.slice(0, 8).map((r) => <span key={r.name} className="badge sage">{r.name}</span>)}
                  </div>
                )}
                {strengthenSkills.length > 0 && (
                  <div className="chips">
                    {strengthenSkills.slice(0, 8).map((r) => <span key={r.name} className="badge amber">{r.name}</span>)}
                  </div>
                )}
              </div>
              <button className="btn" disabled={starting || !displayedQuestions.length} onClick={handleStartInterview}>
                <Play size={15} strokeWidth={1.75} /> {starting ? t("mock.starting") : t("ana.startInterview")} <ArrowRight size={15} strokeWidth={1.75} />
              </button>
            </section>

            {/* Onglets internes */}
            <div className="ana-tabs" role="tablist" aria-label={t("ana.title")}>
              <button type="button" role="tab" aria-selected={tab === "offer"} className={`ana-tab ${tab === "offer" ? "active" : ""}`} onClick={() => setTab("offer")}>{t("ana.tabOffer")}</button>
              <button type="button" role="tab" aria-selected={tab === "match"} className={`ana-tab ${tab === "match" ? "active" : ""}`} onClick={() => setTab("match")}>{t("ana.tabMatch")} ({m?.scorePercent ?? "—"}%)</button>
              <button type="button" role="tab" aria-selected={tab === "questions"} className={`ana-tab ${tab === "questions" ? "active" : ""}`} onClick={() => setTab("questions")}>{t("ana.tabQuestions")} ({displayedQuestions.length})</button>
            </div>

            {tab === "offer" && (
              <>
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>{ja.title || t("ana.targetRole")}</h3>
                  <p>{ja.company ? t("ana.company", { name: ja.company }) : t("ana.companyNA")}</p>
                  <p>{ja.yearsRequired ? t("ana.expReq", { n: ja.yearsRequired }) : t("ana.expNA")}</p>
                  <p className="hint">{t("ana.wordsInPosting", { n: ja.wordCount })}</p>
                </div>
                {ja.responsibilities?.length > 0 && (
                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>{t("ana.responsibilities")}</h3>
                    <ul className="plain-list">{ja.responsibilities.map((r, i) => <li key={i}>{stripMarkdown(r)}</li>)}</ul>
                  </div>
                )}
                {ja.qualifications?.length > 0 && (
                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>{t("ana.qualifications")}</h3>
                    <ul className="plain-list">{ja.qualifications.map((q, i) => <li key={i}>{stripMarkdown(q.text)}</li>)}</ul>
                  </div>
                )}
                <SkillList t={t} title={t("ana.techReq")} items={ja.technicalSkills} />
                <SkillList t={t} title={t("ana.softReq")} items={ja.softSkills} />
              </>
            )}

            {tab === "match" && (
              <>
                <div className="grid two">
                  <MatchTable t={t} title={t("ana.techSkills")} items={m.technical} />
                  <MatchTable t={t} title={t("ana.softSkills")} items={m.soft} />
                </div>
                {m.qualifications?.length > 0 && (
                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>{t("ana.qualCheck")}</h3>
                    {m.qualifications.map((q, i) => (
                      <p key={i}><span className={q.status === "mentioned" ? "badge matched" : "badge missing"}>{q.status === "mentioned" ? t("ana.mentioned") : t("ana.notMentioned")}</span> {stripMarkdown(q.requirement)}</p>
                    ))}
                  </div>
                )}
                {m.relevantExperience?.length > 0 && (
                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>{t("ana.relevantExp")}</h3>
                    <ul className="plain-list">
                      {m.relevantExperience.map((e, i) => (
                        <li key={i}>{stripMarkdown(e.text)}{e.relatedSkills?.length > 0 && <span className="hint"> — {t("ana.skillsLabel")} : {e.relatedSkills.join(", ")}</span>}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {tab === "questions" && (
              <>
                <div className="row wrap" role="tablist" aria-label={t("ana.categoriesLabel")} style={{ marginTop: 0 }}>
                  <button className={`tab ${category === "all" ? "active" : ""}`} onClick={() => setCategory("all")}>
                    {t("ana.all")} ({displayedQuestions.length})
                  </button>
                  {categoriesPresent.map((id) => (
                    <button key={id} className={`tab ${category === id ? "active" : ""}`} onClick={() => setCategory(id)}>
                      {t(`cat.${id}`)} ({counts[id]})
                    </button>
                  ))}
                </div>
                <p className="hint">{t("ana.showing", { n: visibleQuestions.length })}</p>
                {visibleQuestions.map((q) => (
                  <div className="card question-card" key={q.id}>
                    <span className="badge category">{t(`cat.${q.category}`)}</span>
                    <p className="question-text">{stripMarkdown(q.question)}</p>
                    {q.rationale && (
                      <div className="why-box">
                        <strong>{t("ana.why")}</strong> {stripMarkdown(q.rationale)}
                      </div>
                    )}
                    {(q.evidence?.cv || q.evidence?.job) && (
                      <p className="hint">
                        {q.evidence.cv && <>{t("ana.cvEvidence")} « {stripMarkdown(q.evidence.cv)} »</>}
                        {q.evidence.job && <><br />{t("ana.jobEvidence")} « {stripMarkdown(q.evidence.job)} »</>}
                      </p>
                    )}
                    <button className="btn secondary small" disabled={coachBusy}
                      onClick={() => sendCoach(`${t("ana.preparePrompt")} ${q.question}`, q.question)}>
                      {t("ana.prepareChat")} <ArrowRight size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
          {coachPanel}
        </div>
      )}
    </>
  );
}
