import { useCallback, useMemo, useRef, useState } from "react";
import { Play, Upload, CheckCircle, Target, Bot, Minimize2, Maximize2, Send, FileText, AlertTriangle, CheckCircle as Check } from "lucide-react";
import { uploadCv, submitCvText, chatAssistant } from "../services/api.js";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { stripMarkdown } from "../utils/text.js";
import Icon from "../components/icons.jsx";

const MAX_MB = 5;
const CV_KEY = "interviewprep.cv.v1";
const JD_KEY = "interviewprep.jobDescription.v1";
const ANALYSIS_KEY = "interviewprep.analysis.v1";

function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export default function CvUploadPage({ onExtracted, initialResult }) {
  const { t, lang } = useLanguage();
  const [mode, setMode] = useState("pdf"); // "pdf" | "text"
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState(initialResult || null);
  const [textDraft, setTextDraft] = useState("");
  const inputRef = useRef(null);

  // Coach IA state
  const [coachMessages, setCoachMessages] = useState([]);
  const [coachDraft, setCoachDraft] = useState("");
  const [coachSending, setCoachSending] = useState(false);
  const [coachCollapsed, setCoachCollapsed] = useState(false);
  const [coachConvId, setCoachConvId] = useState(null);

  // Context from localStorage
  const cv = useMemo(() => loadJson(CV_KEY), []);
  const jd = useMemo(() => loadJson(JD_KEY), []);
  const an = useMemo(() => loadJson(ANALYSIS_KEY), []);
  const matching = an?.matching;
  const matchScore = matching?.scorePercent ?? null;

  const hasCv = Boolean(result?.text || cv?.text);
  const fileName = result?.fileName || (file?.name) || "";

  // Pick file
  const pick = useCallback((f) => {
    if (!f) return;
    setError("");
    if (!/\.pdf$/i.test(f.name) || f.type !== "application/pdf") {
      setError(t("cv.errPdf")); setFile(null); return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(t("cv.errSize", { size: (f.size / 1024 / 1024).toFixed(1), max: MAX_MB })); setFile(null); return;
    }
    setFile(f);
  }, []);

  // Upload PDF
  const handleUpload = useCallback(async () => {
    if (!file) return;
    setError(""); setProgress(0);
    try {
      const data = await uploadCv(file, setProgress);
      setResult(data);
      onExtracted?.(data);
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setProgress(null);
    }
  }, [file, onExtracted]);

  // Submit text
  const handleSubmitText = useCallback(async () => {
    setError("");
    if (textDraft.trim().length < 100) {
      setError(t("cv.errShort"));
      return;
    }
    try {
      const data = await submitCvText(textDraft.trim());
      setResult(data);
      onExtracted?.(data);
    } catch (e) {
      setError(e.message);
    }
  }, [textDraft, onExtracted]);

  // Download extracted text
  const downloadTxt = useCallback(() => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = "cv-extracted.txt"; a.click();
    URL.revokeObjectURL(url);
  }, [result]);

  // ---- Coach IA ----
  const buildCoachContext = useCallback(() => ({
    cvText: result?.text || cv?.text || "",
    job: {
      title: jd?.title || an?.jobAnalysis?.title || "",
      company: jd?.company || an?.jobAnalysis?.company || "",
      description: jd?.description || an?.jobAnalysis?.description || "",
    },
    langue: lang,
  }), [result, cv, jd, an, lang]);

  const sendCoachMessage = useCallback(async (message) => {
    if (coachSending) return;
    setCoachSending(true);
    setError("");
    try {
      let convId = coachConvId;
      const ctx = buildCoachContext();
      if (!convId) {
        const r = await chatAssistant({
          conversationId: undefined,
          message,
          langue: lang,
          cvText: ctx.cvText,
          fichePoste: ctx.job.description,
        });
        convId = r.conversation?.id;
        if (r.conversation) setCoachConvId(convId);
        setCoachMessages((m) => [...m, { role: "user", content: message }, { role: "assistant", content: stripMarkdown(r.reply || "") }]);
      } else {
        const r = await chatAssistant({
          conversationId: convId,
          message,
          langue: lang,
          cvText: ctx.cvText,
          fichePoste: ctx.job.description,
          history: coachMessages,
        });
        setCoachMessages((m) => [...m, { role: "user", content: message }, { role: "assistant", content: stripMarkdown(r.reply || "") }]);
      }
      setCoachDraft("");
    } catch (e) {
      setError(e.message);
    } finally {
      setCoachSending(false);
    }
  }, [coachSending, coachConvId, coachMessages, lang, buildCoachContext]);

  const handleCoachSend = useCallback(() => {
    const content = coachDraft.trim();
    if (!content || coachSending) return;
    setCoachMessages((m) => [...m, { role: "user", content }]);
    sendCoachMessage(content);
  }, [coachDraft, coachSending, sendCoachMessage]);

  const handleCoachChip = useCallback((prompt) => {
    setCoachMessages((m) => [...m, { role: "user", content: prompt }]);
    sendCoachMessage(prompt);
  }, [sendCoachMessage]);

  // Clean PDF text: remove isolated icons/symbols at line start (ï, §, #, + before LinkedIn, GitHub, email, address)
  const cleanPdfText = useCallback((rawText) => {
    if (!rawText) return rawText;
    let text = rawText;
    // Replace isolated symbols at line start with a bullet
    text = text.replace(/^[#+\s]*[ï§]+[\s\w]*$/gm, "•");
    text = text.replace(/^\s*(ï|§|#|\+)\s*/gm, "• ");
    // Clean multiple bullets
    text = text.replace(/^•\s•/gm, "• ");
    return text;
  }, []);

  // Extract candidate name (first line of CV text)
  const candidateName = useMemo(() => {
    if (!result?.text) return "—";
    const lines = result.text.split(/\n+/).filter((l) => l.trim()).slice(0, 3);
    return lines[0]?.trim() || "—";
  }, [result]);

  const candidateTitle = useMemo(() => {
    if (!jd?.title && !an?.jobAnalysis?.title) return "—";
    return jd?.title || an?.jobAnalysis?.title || "—";
  }, [jd, an]);

  // Skills extracted from matching (if available)
  const extractedSkills = useMemo(() => {
    if (!matching) return [];
    return [
      ...(matching.technical || []).filter((r) => r.status === "matched").map((r) => r.name),
      ...(matching.soft || []).filter((r) => r.status === "matched").map((r) => r.name),
    ].slice(0, 8);
  }, [matching]);

  return (
    <>
      <h1>{t("cv.importTitle")}</h1>
      <p className="hint">{t("cv.importSubtitle")}</p>

      {/* En-tête compacte du fichier - affichée seulement quand CV chargé */}
      {result && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 mb-4">
          {/* Bannière verte douce avec icône coche */}
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
            <Icon name="check-circle" size={16} />
            <span>{t("cv.success")}</span>
          </div>
          {/* Ligne métadonnées : fichier + boutons d'action */}
          <div className="flex items-center gap-4 mt-3">
            <span className="text-sm text-slate-500">{t("cv.statusBar", { fileName: result.fileName || "CV", words: result.wordCount || "—", chars: result.characterCount || "—" })}</span>
            <div className="flex items-center gap-2">
              <button className="btn btn-sm secondary">{t("cv.statusBarReplace")}</button>
              <button className="btn btn-sm" onClick={downloadTxt}>{t("cv.statusBarDownload")}</button>
            </div>
          </div>
        </div>
      )}

      <div className="cv-split">
        {/* ================= VOLET GAUCHE (65%) ================= */}
        <div className="cv-main">
          {/* Zone du texte extrait propre - affichée seulement quand CV chargé */}
          {result && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-5 font-mono text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">{cleanPdfText(result.text || "")}</div>
          )}
          {/* Barre de statut compacte quand le CV est extrait */}
          {result && (
            <div className="bg-white border-b border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 mb-4">
              <span className="text-sm text-slate-600">{t("cv.statusBar", { fileName: result.fileName || "CV", words: result.wordCount || "—", chars: result.characterCount || "—" })}</span>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-sm secondary">{t("cv.statusBarReplace")}</button>
                <button className="btn btn-sm" onClick={downloadTxt}>{t("cv.statusBarDownload")}</button>
              </div>
            </div>
          )}
          {/* Carte 1 : Importation & mise à jour du CV */}
          <section className="cv-card">
            <div className="cv-tabs" role="tablist" aria-label={t("cv.importTitle")}>
              <button type="button" role="tab" aria-selected={mode === "pdf"}
                className={`cv-tab ${mode === "pdf" ? "active" : ""}`} onClick={() => setMode("pdf")}>
                <span style={{ display: "inline-flex", alignItems: "center", marginRight: 6, verticalAlign: "-1px" }}><Icon name="upload" size={16} /></span>
                {t("cv.tabPdf")}
              </button>
              <button type="button" role="tab" aria-selected={mode === "text"}
                className={`cv-tab ${mode === "text" ? "active" : ""}`} onClick={() => setMode("text")}>
                <span style={{ display: "inline-flex", alignItems: "center", marginRight: 6, verticalAlign: "-1px" }}><Icon name="file-text" size={16} /></span>
                {t("cv.tabText")}
              </button>
            </div>

            {mode === "pdf" ? (
              <>
                <div
                  className={`cv-dropzone ${dragging ? "drag-active" : ""}`}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
                >
                  <div style={{ marginBottom: 10 }}><Icon name="upload" size={28} /></div>
                  <p><strong>{t("cv.dropzoneTitle")}</strong></p>
                  <p className="drop-hint">{t("cv.dropzoneSub")}</p>
                  <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
                  <button className="btn secondary" onClick={() => inputRef.current?.click()}>{t("cv.browse")}</button>
                  {file && (
                    <p style={{ marginTop: 12 }}>{t("cv.selected")} <strong>{file.name}</strong> ({(file.size / 1024).toFixed(0)} KB)</p>
                  )}
                </div>

                {progress !== null && (
                  <div className="progress" aria-label={t("cv.uploadLabel", { pct: progress })}>
                    <div style={{ width: `${progress}%` }} />
                  </div>
                )}

                {hasCv ? null : (
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn" disabled={!file || progress !== null} onClick={handleUpload}>
                      {progress !== null ? t("cv.uploading", { pct: progress }) : t("cv.extract")}
                    </button>
                  </div>
                )}

                {hasCv ? null : (
                  <div className="card" style={{ padding: 0 }}>
                    <label htmlFor="cv-text" style={{ marginTop: 0 }}>{t("cv.textLabel")}</label>
                    <textarea id="cv-text" value={textDraft} onChange={(e) => setTextDraft(e.target.value)}
                      placeholder={t("cv.textPlaceholder")} />
                    <p className="hint">{t("cv.charsWords", { chars: textDraft.trim().length, words: textDraft.trim() ? textDraft.trim().split(/\s+/).filter(Boolean).length : 0 })}</p>
                    <div className="row">
                      <button className="btn" disabled={textDraft.trim().length < 100} onClick={handleSubmitText}>{t("cv.useText")}</button>
                    </div>
                  </div>
                )}

                {hasCv ? null : (
                  <div className="cv-dropzone ${dragging ? "drag-active" : ""}"
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
                  >
                    <div style={{ marginBottom: 10 }}><Icon name="upload" size={28} /></div>
                    <p><strong>{t("cv.dropzoneTitle")}</strong></p>
                    <p className="drop-hint">{t("cv.dropzoneSub")}</p>
                    <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
                    <button className="btn secondary" onClick={() => inputRef.current?.click()}>{t("cv.browse")}</button>
                    {file && (
                      <p style={{ marginTop: 12 }}>{t("cv.selected")} <strong>{file.name}</strong> ({(file.size / 1024).toFixed(0)} KB)</p>
                    )}
                  </div>
                )}

                {hasCv ? null : (
                  <div className="card" style={{ padding: 0 }}>
                    <label htmlFor="cv-text" style={{ marginTop: 0 }}>{t("cv.textLabel")}</label>
                    <textarea id="cv-text" value={textDraft} onChange={(e) => setTextDraft(e.target.value)}
                      placeholder={t("cv.textPlaceholder")} />
                    <p className="hint">{t("cv.charsWords", { chars: textDraft.trim().length, words: textDraft.trim() ? textDraft.trim().split(/\s+/).filter(Boolean).length : 0 })}</p>
                    <div className="row">
                      <button className="btn" disabled={textDraft.trim().length < 100} onClick={handleSubmitText}>{t("cv.useText")}</button>
                    </div>
                  </div>
                )}

                {hasCv ? null : null}

                <div className="cv-file-bar">
                  <div className="file-icon"><Icon name="check-circle" size={16} /></div>
                  <div className="file-info">
                    <div className="file-name">{fileName}</div>
                    <div className="file-meta">{result.pages} page(s) · {result.wordCount} mots · {result.characterCount} caractères</div>
                  </div>
                  <span className="cv-file-badge">{t("cv.fileValidated")}</span>
                  <button className="btn secondary small" onClick={() => setFile(null)}>{t("cv.replaceFile")}</button>
                  <button className="btn" onClick={handleUpload}>{t("cv.analyzeCv")}</button>
                </div>

                {/* Barre d'actions en bas quand le CV est extrait */}
                {result && (
                  <div className="mt-6 pt-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                    <button className="btn btn-secondary flex items-center gap-2" onClick={() => onNavigate("/assistant")}>
                      <Icon name="sparkles" size={16} /> {t("cv.actionBarCoach")}
                    </button>
                    <button className="btn btn-primary flex items-center gap-2" onClick={() => onNavigate("/job")} style={{ background: "var(--teal)", color: "white" }}>
                      {t("cv.actionBarStart")}
                    </button>
                  </div>
                )}

                {error && <div className="alert error" role="alert">{error}</div>}

                {result && (
                  <div className="row">
                    <button className="btn secondary" onClick={downloadTxt}>{t("cv.downloadTxt")}</button>
                  </div>
                )}
              </section>

          {/* Carte 2 : Résultats de l'analyse & Profil extrait */}
          <section className="cv-card">
            <div className="cv-profile-header">
              <div className="cv-profile-left">
                <h3 className="cv-profile-name">{candidateName}</h3>
                <p className="cv-profile-title">{candidateTitle}</p>
              </div>
              <div className="cv-gauge" aria-label={t("cv.globalFitLabel", { pct: matchScore ?? "—" })}>
                <svg width="72" height="72" viewBox="0 0 72 72">
                  <circle className="ring-track" cx="36" cy="36" r="30" fill="none" strokeWidth="8" />
                  <circle className="ring-fill" cx="36" cy="36" r="30" fill="none" strokeWidth="8"
                    strokeDasharray={2 * Math.PI * 30}
                    strokeDashoffset={matchScore != null ? 2 * Math.PI * 30 - (matchScore / 100) * 2 * Math.PI * 30 : 2 * Math.PI * 30} />
                </svg>
                <div className="ring-content">
                  <div className="ring-value">{matchScore != null ? matchScore : "—"}</div>
                  <div className="ring-sub">/100</div>
                </div>
              </div>
            </div>

            <div className="cv-two-col">
              <div>
                <h4 className="cv-skills-title">{t("cv.extractedSkills")}</h4>
                <div className="cv-skills-wrap">
                  {extractedSkills.length > 0
                    ? extractedSkills.map((s, i) => <span key={i} className="cv-skill">{s}</span>)
                    : <p className="hint" style={{ margin: 0 }}>{t("cv.noSkillsDetected")}</p>}
                </div>
              </div>
              <div>
                <h4 className="cv-skills-title">{matchScore != null ? t("cv.globalFitLabel") : t("cv.profileTitle")}</h4>
                <p className="hint" style={{ margin: 0 }}>
                  {matchScore != null
                    ? `Score d’adéquation : ${matchScore}% (basé sur l’analyse CV/offre).`
                    : "Aucune offre enregistrée — l’adéquation apparaîtra après l’analyse."}
                </p>
              </div>
            </div>

            {matching && (
              <>
                <div className="cv-two-col" style={{ marginTop: 14 }}>
                  <div>
                    <h4 className="cv-skills-title">{t("cv.strengthsTitle")}</h4>
                    <ul className="cv-list strengths">
                      {matching.technical?.filter((r) => r.status === "matched").map((r, i) => (
                        <li key={i}>{r.name}</li>
                      ))}
                      {matching.soft?.filter((r) => r.status === "matched").map((r, i) => (
                        <li key={`s-${i}`}>{r.name}</li>
                      ))}
                      {(!matching.technical?.some((r) => r.status === "matched") && !matching.soft?.some((r) => r.status === "matched")) && (
                        <li>{t("cv.noStrengthsDetected")}</li>
                      )}
                    </ul>
                  </div>
                  <div>
                    <h4 className="cv-skills-title">{t("cv.vigilanceTitle")}</h4>
                    <ul className="cv-list vigilance">
                      {matching.technical?.filter((r) => r.status === "missing").map((r, i) => (
                        <li key={i}>{r.name}</li>
                      ))}
                      {matching.soft?.filter((r) => r.status === "missing").map((r, i) => (
                        <li key={`m-${i}`}>{r.name}</li>
                      ))}
                      {(!matching.technical?.some((r) => r.status === "missing") && !matching.soft?.some((r) => r.status === "missing")) && (
                        <li>{t("cv.noGapsDetected")}</li>
                      )}
                    </ul>
                  </div>
                </div>
              </>
            )}

            {!matching && (
              <div className="alert" style={{ background: "var(--surface-2)", borderColor: "var(--line)", color: "var(--muted)" }}>
                <p style={{ margin: 0 }}>{t("cv.noMatchingYet")}</p>
              </div>
            )}
          </section>
        </div>

        {/* ================= VOLET DROIT (35%) : COACH IA ================= */}
        <aside className={`cv-coach ${coachCollapsed ? "collapsed" : ""}`}>
          <div className="coach-drawer">
            <div className="coach-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "#EDF4F0" }}><Icon name="bot" size={18} /></span>
                <h3>{t("coach.title")}</h3>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="coach-badge">{t("coach.onlineBadge")}</span>
                <p>{t("coach.subtitle")}</p>
              </div>
              <button className="coach-toggle" onClick={() => setCoachCollapsed(!coachCollapsed)} aria-label={coachCollapsed ? t("coach.expand") : t("coach.collapse")}>
                {coachCollapsed ? <Icon name="maximize-2" size={16} /> : <Icon name="minimize-2" size={16} />}
              </button>
            </div>

            {!coachCollapsed && (
              <>
                <div className="coach-quick">
                  <h4>Suggestions</h4>
                  <div className="coach-quick-grid">
                    <button className="coach-chip" onClick={() => handleCoachChip(t("coach.quickStar"))} disabled={!hasCv || coachSending}>
                      <Icon name="sparkles" size={16} />
                      <div>
                        <span className="chip-title">{t("coach.quickStar")}</span>
                        <span className="chip-desc">Méthode STAR sur vos expériences</span>
                      </div>
                    </button>
                    <button className="coach-chip" onClick={() => handleCoachChip(t("coach.weaknesses"))} disabled={!hasCv || coachSending}>
                      <Icon name="alert" size={16} />
                      <div>
                        <span className="chip-title">{t("coach.weaknesses")}</span>
                        <span className="chip-desc">Points faibles de votre CV</span>
                      </div>
                    </button>
                    <button className="coach-chip" onClick={() => handleCoachChip(t("coach.pitch"))} disabled={!hasCv || coachSending}>
                      <Icon name="play" size={16} />
                      <div>
                        <span className="chip-title">{t("coach.pitch")}</span>
                        <span className="chip-desc">Préparer votre pitch 2 min</span>
                      </div>
                    </button>
                  </div>
                </div>

                <div className="coach-chat">
                  <div className="coach-messages">
                    {coachMessages.length === 0 && (
                      <div className="coach-empty">
                        <Icon name="message-circle" size={32} />
                        <p>{t("coach.noHistory")}</p>
                      </div>
                    )}
                    {coachMessages.map((m, i) => (
                      <div key={i} className={`coach-msg ${m.role}`}>
                        <div className="coach-avatar">{m.role === "assistant" ? "IA" : t("asst.you")}</div>
                        <div className="coach-bubble">{stripMarkdown(m.content)}</div>
                      </div>
                    ))}
                    {coachSending && (
                      <div className="coach-msg ai">
                        <div className="coach-avatar">IA</div>
                        <div className="coach-bubble">
                          <span style={{ display: "inline-flex", gap: 4 }}>
                            <span style={{ width: 6, height: 6, background: "var(--sage)", borderRadius: "999px", animation: "typingbounce 1.1s infinite" }}></span>
                            <span style={{ width: 6, height: 6, background: "var(--sage)", borderRadius: "999px", animation: "typingbounce 1.1s infinite", animationDelay: ".15s" }}></span>
                            <span style={{ width: 6, height: 6, background: "var(--sage)", borderRadius: "999px", animation: "typingbounce 1.1s infinite", animationDelay: ".3s" }}></span>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="coach-input">
                  <div className="coach-input-row">
                    <textarea id="coach-input" value={coachDraft} disabled={coachSending}
                      onChange={(e) => setCoachDraft(e.target.value)}
                      placeholder={t("coach.chatPlaceholder")}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleCoachSend(); } }} />
                    <button className="btn" disabled={coachSending || !coachDraft.trim()} onClick={handleCoachSend} aria-label={t("coach.send")}>
                      <Icon name="send" size={16} /> {t("coach.send")}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
