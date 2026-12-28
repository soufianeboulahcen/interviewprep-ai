import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getAssistantStatus, listConversations, createConversation, getConversation,
  sendChatMessage, renameConversation, deleteConversation, chatAssistant,
} from "../services/api.js";
import Icon from "../components/icons.jsx";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { stripMarkdown } from "../utils/text.js";

const CHAT_KEY = "interviewprep.chatId.v1";

function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

/** Context snapshot from this browser's stored app data (CV/JD/matching).
 *  Sent with each message so the backend assistant can ground its answers.
 *  The backend re-caps and validates every field, and also reads the latest
 *  interview performance server-side from stored sessions. */
function buildContext(langue) {
  const cv = loadJson("interviewprep.cv.v1");
  const jd = loadJson("interviewprep.jobDescription.v1");
  const an = loadJson("interviewprep.analysis.v1");
  const m = an?.matching;
  return {
    cvText: cv?.text || "",
    job: { title: jd?.title || an?.jobAnalysis?.title || "", company: jd?.company || an?.jobAnalysis?.company || "", description: jd?.description || "" },
    matchSummary: m ? {
      scorePercent: m.scorePercent ?? null,
      matched: [...(m.technical || []), ...(m.soft || [])].filter((r) => r.status === "matched").map((r) => r.name),
      missing: [...(m.technical || []), ...(m.soft || [])].filter((r) => r.status === "missing").map((r) => r.name),
    } : null,
    langue: langue || "fr",
    hasAnalysis: Boolean(an?.questions?.questions?.length),
    hasCv: Boolean(cv?.text),
    hasJob: Boolean(jd?.description),
  };
}

export default function AssistantPage({ onNavigate }) {
  const { t, lang } = useLanguage();
  const [status, setStatus] = useState(null); // {configured, provider, model}
  const [conversations, setConversations] = useState([]);
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [listOpenMobile, setListOpenMobile] = useState(false);
  const endRef = useRef(null);
  const ctx = useMemo(() => buildContext(lang), [lang]);

  const refreshList = useCallback(async () => {
    try { const d = await listConversations(); setConversations(d.conversations || []); return d.conversations || []; }
    catch { return []; }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try { const s = await getAssistantStatus(); if (alive) setStatus(s); } catch { if (alive) setStatus({ configured: false }); }
      const list = await refreshList();
      const savedId = localStorage.getItem(CHAT_KEY);
      const target = list.find((c) => c.id === savedId) || list[0];
      if (target && alive) {
        try { const conv = await getConversation(target.id); if (alive) setActive(conv); } catch { /* stay empty */ }
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [refreshList]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [active?.messages?.length, sending]);

  async function handleNew() {
    setError("");
    try {
      const conv = await createConversation();
      localStorage.setItem(CHAT_KEY, conv.id);
      setActive(conv);
      await refreshList();
    } catch (e) { setError(e.message); }
  }

  async function openConversation(id) {
    setError("");
    localStorage.setItem(CHAT_KEY, id);
    setListOpenMobile(false);
    try { setActive(await getConversation(id)); }
    catch (e) { setError(e.message); }
  }

  async function handleDelete(id) {
    if (!window.confirm(t("asst.confirmDelete"))) return;
    try {
      await deleteConversation(id);
      if (active?.id === id) { setActive(null); localStorage.removeItem(CHAT_KEY); }
      await refreshList();
    } catch (e) { setError(e.message); }
  }

  async function submitRename(id) {
    if (!renameDraft.trim()) return;
    try {
      const updated = await renameConversation(id, renameDraft.trim());
      setActive((a) => (a?.id === id ? updated : a));
      setRenamingId(null);
      await refreshList();
    } catch (e) { setError(e.message); }
  }

  // Chips rapides : envoi via l'endpoint sécurisé /api/assistant/chat (contexte
  // session SQLite si disponible, sinon CV/fiche du navigateur), persiste dans la
  // conversation active. Sans CV chargé : message clair + raccourcis, aucun appel LLM.
  async function handleChip(promptKey) {
    if (sending) return;
    if (!ctx.hasCv) { setError(t("asst.noCv")); return; }
    const prompt = t(promptKey);
    await sendQuickPrompt(prompt);
  }

  async function handleQuickPrompt(promptKey) {
    if (sending) return;
    if (!ctx.hasCv) { setError(t("asst.noCv")); return; }
    const prompt = t(promptKey);
    setError("");
    let convId = active?.id;
    try {
      if (!convId) {
        const conv = await createConversation();
        convId = conv.id;
        localStorage.setItem(CHAT_KEY, conv.id);
        setActive(conv);
      }
      setSending(true);
      const sessionId = (() => { try { return localStorage.getItem("interviewprep.sessionId.v1") || undefined; } catch { return undefined; } })();
      const r = await chatAssistant({
        conversationId: convId,
        message: prompt,
        langue: lang,
        sessionId,
        cvText: ctx.cvText,
        fichePoste: ctx.job?.description || "",
      });
      if (r.conversation) setActive(r.conversation);
      refreshList();
    } catch (e) {
      setError(e.message);
      if (convId) { try { setActive(await getConversation(convId)); } catch { /* vue courante conservée */ } }
      refreshList();
    } finally {
      setSending(false);
    }
  }

  async function handleSend(text) {
    const content = (text ?? draft).trim();
    if (!content || sending) return;
    setError("");
    let convId = active?.id;
    try {
      if (!convId) {
        const conv = await createConversation();
        convId = conv.id;
        localStorage.setItem(CHAT_KEY, conv.id);
        setActive(conv);
      }
      setDraft("");
      setSending(true);
      const updated = await sendChatMessage(convId, content, buildContext(lang));
      setActive(updated);
      refreshList();
    } catch (e) {
      // The user message is persisted server-side even when the provider is
      // unavailable — reload the conversation so it stays visible.
      setError(e.message);
      if (convId) { try { setActive(await getConversation(convId)); } catch { /* keep current view */ } }
      refreshList();
    } finally {
      setSending(false);
    }
  }

  const messages = active?.messages || [];
  const configured = status?.configured;

  return (
    <>
      <h1>{t("asst.title")}</h1>
      <p className="hint">{t("asst.intro")}</p>

      {status && !configured && (
        <div className="alert error" role="alert">
          <strong>{t("asst.notConfiguredTitle")}</strong>{" "}{t("asst.notConfiguredText")}
        </div>
      )}
      {error && <div className="alert error" role="alert">{error}</div>}

      <div className="assistant-layout">
        <aside className={`conv-panel ${listOpenMobile ? "open" : ""}`} aria-label={t("asst.conversations")}>
          <div className="row spread" style={{ marginTop: 0 }}>
            <strong>Conversations</strong>
            <button className="btn small" onClick={handleNew}><Icon name="plus" size={15} /> {t("asst.new")}</button>
          </div>
          {loading ? <p className="hint">{t("asst.loading")}</p>
            : conversations.length ? conversations.map((c) => (
              <div key={c.id} className={`conv-item ${active?.id === c.id ? "active" : ""}`}>
                {renamingId === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); submitRename(c.id); }} className="conv-rename">
                    <input type="text" value={renameDraft} maxLength={80} aria-label={t("asst.conversations")}
                      onChange={(e) => setRenameDraft(e.target.value)} autoFocus />
                    <button className="btn small" type="submit">{t("asst.save")}</button>
                    <button className="btn secondary small" type="button" onClick={() => setRenamingId(null)}>{t("asst.cancel")}</button>
                  </form>
                ) : (
                  <>
                    <button className="conv-open" onClick={() => openConversation(c.id)}>
                      <span className="conv-title">{c.title}</span>
                      <small>{new Date(c.updatedAt).toLocaleDateString(lang)} · {t("asst.messagesCount", { n: c.messageCount })}</small>
                    </button>
                    <button className="icon-btn small-btn" aria-label={`${t("asst.rename")} ${c.title}`} title={t("asst.rename")}
                      onClick={() => { setRenamingId(c.id); setRenameDraft(c.title); }}><Icon name="edit" size={15} /></button>
                    <button className="icon-btn small-btn" aria-label={`${t("asst.delete")} ${c.title}`} title={t("asst.delete")}
                      onClick={() => handleDelete(c.id)}><Icon name="trash" size={15} /></button>
                  </>
                )}
              </div>
            )) : <p className="hint">{t("asst.empty")}</p>}
          <p className="hint conv-context-note">
            {t("asst.contextUsed")} {ctx.hasCv ? t("asst.ctxCv") : t("asst.ctxNoCv")} · {ctx.hasJob ? t("asst.ctxJob") : t("asst.ctxNoJob")} · {ctx.hasAnalysis ? t("asst.ctxAnalysis") : t("asst.ctxNoAnalysis")}
            {" "}<button className="btn secondary small" onClick={() => onNavigate("cv")}>CV</button>{" "}
            <button className="btn secondary small" onClick={() => onNavigate("job")}>Offre</button>{" "}
            <button className="btn secondary small" onClick={() => onNavigate("analysis")}>Questions</button>
          </p>
        </aside>

        <section className="chat-shell assistant-chat" aria-label={t("asst.title")}>
          <div className="chat-head">
            <div className="row spread" style={{ marginTop: 0 }}>
              <strong>{active ? active.title : t("asst.newConversation")}</strong>
              <span className="hint">
                {status ? (configured ? `${status.provider} · ${status.model}` : t("asst.providerNotConfigured")) : t("asst.providerChecking")}
              </span>
            </div>
            <button className="btn secondary small conv-toggle" onClick={() => setListOpenMobile((v) => !v)}>
              {listOpenMobile ? t("asst.hideList") : t("asst.showList")}
            </button>
          </div>

          <div className="chat-body assistant-body" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`msg ${m.role === "assistant" ? "ai" : "candidate"}`}>
                <div className="msg-avatar" aria-hidden="true">{m.role === "assistant" ? "IA" : t("asst.you")}</div>
                <div className="msg-bubble">
                  <div className="msg-meta">{m.role === "assistant" ? t("asst.ai") : t("asst.you")}</div>
                  <p className="msg-text">{m.role === "assistant" ? stripMarkdown(m.content) : m.content}</p>
                </div>
              </div>
            ))}
            {sending && (
              <div className="msg ai" aria-label={t("asst.typing")}>
                <div className="msg-avatar" aria-hidden="true">IA</div>
                <div className="msg-bubble typing-bubble"><span className="typing"><span /><span /><span /></span></div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {!ctx.hasCv && (
            <div className="nocv-box" role="note">
              <span>{t("asst.noCv")}</span>
              <div className="row">
                <button className="btn small" onClick={() => onNavigate("cv")}>{t("asst.noCvCtaCv")}</button>
                <button className="btn secondary small" onClick={() => onNavigate("mock")}>{t("asst.noCvCtaProfile")}</button>
              </div>
            </div>
          )}
          <div className="quick-prompt-grid" role="group" aria-label={t("asst.tryAsking")}>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickFaillesPrompt")}>
              <Icon name="file-text" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickFailles")}</span>
              <span className="qp-desc">{t("asst.quickFaillesPrompt").slice(0, 90)}…</span>
            </button>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickPitchPrompt")}>
              <Icon name="mic" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickPitch")}</span>
              <span className="qp-desc">{t("asst.quickPitchPrompt").slice(0, 90)}…</span>
            </button>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickStarPrompt")}>
              <Icon name="sparkles" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickStar")}</span>
              <span className="qp-desc">{t("asst.quickStarPrompt").slice(0, 90)}…</span>
            </button>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickTechPrompt")}>
              <Icon name="play" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickTech")}</span>
              <span className="qp-desc">{t("asst.quickTechPrompt").slice(0, 90)}…</span>
            </button>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickRhPrompt")}>
              <Icon name="questions" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickRh")}</span>
              <span className="qp-desc">{t("asst.quickRhPrompt").slice(0, 90)}…</span>
            </button>
            <button type="button" className="quick-prompt" disabled={sending || !ctx.hasCv} onClick={() => handleQuickPrompt("asst.quickQuestionsPrompt")}>
              <Icon name="help" size={16} className="qp-icon" />
              <span className="qp-title">{t("asst.quickQuestions")}</span>
              <span className="qp-desc">{t("asst.quickQuestionsPrompt").slice(0, 90)}…</span>
            </button>
          </div>

          <div className="chat-input">
            <div className="chat-input-row">
              <textarea id="assistant-input" value={draft} disabled={sending}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={configured ? t("asst.placeholderOk") : t("asst.placeholderKo")}
                maxLength={4000} aria-label={t("asst.sendAria")}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }} />
              <button className="btn" disabled={sending || !draft.trim()} onClick={() => handleSend()} aria-label={t("asst.sendAria")}>
                <Icon name="send" size={17} /> {sending ? "…" : t("asst.send")}
              </button>
            </div>
            <p className="hint" style={{ margin: "8px 0 0" }}>
              {t("asst.sendHint")}
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
