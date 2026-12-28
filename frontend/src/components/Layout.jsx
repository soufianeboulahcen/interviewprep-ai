import { useEffect, useMemo, useRef, useState } from "react";
import { checkHealth, listSessions, getSession, API_BASE } from "../services/api.js";
import Icon from "./icons.jsx";
import { useLanguage } from "../i18n/LanguageContext.jsx";
import { LANG_OPTIONS } from "../i18n/translations.js";

function buildNav(t) {
  return [
    { section: "nav.main" },
    { id: "dashboard", label: t("nav.dashboard"), icon: "dashboard", title: t("nav.dashboard"), subtitle: t("page.dashboard.sub") },
    { id: "mock", label: t("nav.mock"), icon: "mock", title: t("nav.mock"), subtitle: t("page.mock.sub") },
    { id: "cv", label: t("nav.cv"), icon: "resume", title: t("nav.cv"), subtitle: t("page.cv.sub") },
    { id: "job", label: t("nav.job"), icon: "jobs", title: t("nav.job"), subtitle: t("page.job.sub") },
    { id: "analysis", label: t("nav.questions"), icon: "questions", title: t("ana.title"), subtitle: t("page.analysis.sub") },
    { section: "nav.ai" },
    { id: "assistant", label: t("nav.assistant"), icon: "sparkles", title: t("nav.assistant"), subtitle: t("page.assistant.sub") },
    { section: "nav.suivi" },
    { id: "progress", label: t("nav.progress"), icon: "progress", title: t("res.title"), subtitle: t("page.progress.sub") },
    { id: "insights", label: t("nav.insights"), icon: "insights", title: t("ins.title"), subtitle: t("page.insights.sub") },
  ];
}

function candidateDisplayName() {
  return "BOULAHCEN SOUFIANE";
}

export default function Layout({ page, onNavigate, children }) {
  const { t, lang, setLang, isRTL } = useLanguage();
  const NAV = buildNav(t);
  const TITLES = Object.fromEntries(NAV.filter((n) => n.id).map((n) => [n.id, n]));
  TITLES.interview = { title: t("page.interview.title"), subtitle: t("page.interview.sub") };
  TITLES.results = TITLES.progress;
  const [health, setHealth] = useState("checking");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modal, setModal] = useState(null); // "settings" | "help" | null
  const [pop, setPop] = useState(null); // "search" | "notif" | null
  const [query, setQuery] = useState("");
  const [sessions, setSessions] = useState([]);
  const [exporting, setExporting] = useState(false);
  const popRef = useRef(null);
  const displayName = useMemo(candidateDisplayName, [page]);
  const initials = displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "G";
  const activeId = page === "results" ? "progress" : page === "interview" ? "mock" : page;
  const meta = TITLES[page] || TITLES.dashboard;

  useEffect(() => {
    let alive = true;
    checkHealth().then(() => alive && setHealth("ok")).catch(() => alive && setHealth("bad"));
    listSessions().then((d) => alive && setSessions(d.sessions || [])).catch(() => {});
    return () => { alive = false; };
  }, [page]);

  useEffect(() => {
    function onClick(e) { if (popRef.current && !popRef.current.contains(e.target)) setPop(null); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const notifications = useMemo(() => {
    const items = [];
    for (const s of sessions.slice(0, 4)) {
      items.push(s.status === "completed"
        ? { id: `c-${s.id}`, title: t("notif.ready", { title: s.title || s.poste || t("notif.sessionFallback") }), sub: t("notif.readySub", { a: s.answeredCount, t: s.questionCount }), target: "progress", sessionId: s.id }
        : { id: `p-${s.id}`, title: t("notif.inProgress", { title: s.title || s.poste || t("notif.sessionFallback2") }), sub: t("notif.inProgressSub", { a: s.answeredCount, t: s.questionCount }), target: "interview", sessionId: s.id });
    }
    return items;
  }, [sessions]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 1) return [];
    const out = [];
    for (const s of sessions) {
      if (`${s.title || s.poste || ""} ${s.company || ""} ${s.niveau || ""} ${s.typeEntretien || ""} ${s.status || ""}`.toLowerCase().includes(q)) {
        out.push({ key: `s-${s.id}`, title: s.title || s.poste || t("search.sessionFallback"), sub: t("search.answeredMeta", { status: s.status === "completed" ? "TERMINEE" : "EN_COURS", a: s.answeredCount, t: s.questionCount }), run: () => { localStorage.setItem("interviewprep.sessionId.v1", s.id); onNavigate("progress"); } });
      }
    }
    try {
      const an = JSON.parse(localStorage.getItem("interviewprep.analysis.v1"));
      for (const qu of an?.questions?.questions || []) {
        if (qu.question.toLowerCase().includes(q) && out.length < 8) {
          out.push({ key: `q-${qu.id}`, title: qu.question, sub: `Question · ${t(`cat.${qu.category}`)}`, run: () => onNavigate("analysis") });
        }
      }
    } catch { /* no stored analysis */ }
    return out.slice(0, 8);
  }, [query, sessions, onNavigate]);

  function go(id) { onNavigate(id); setDrawerOpen(false); setPop(null); }

  async function exportSessionsJson() {
    setExporting(true);
    try {
      const details = [];
      for (const s of sessions) { try { details.push(await getSession(s.id)); } catch { /* skip unreadable */ } }
      const blob = new Blob([JSON.stringify(details, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "interviewprep-sessions.json"; a.click();
      URL.revokeObjectURL(url);
    } finally { setExporting(false); }
  }

  function clearLocalData() {
    if (!window.confirm(t("settings.clearConfirm"))) return;
    Object.keys(localStorage).filter((k) => k.startsWith("interviewprep.")).forEach((k) => localStorage.removeItem(k));
    window.location.reload();
  }

  return (
    <div className="app-shell" dir={isRTL ? "rtl" : "ltr"} lang={lang}>
      {drawerOpen && <button className="scrim lg:hidden" aria-label={t("common.closeMenu")} onClick={() => setDrawerOpen(false)} />}

      <aside className={`sidebar fixed inset-y-0 left-0 w-64 z-30 flex flex-col justify-between overflow-hidden ${drawerOpen ? "open" : ""}`} aria-label={t("common.primaryNav")}>
        <div className="sidebar-head">
          <div className="logo-mark" aria-hidden="true">IP</div>
          <div className="logo-text"><strong>InterviewPrep</strong><span>AI Interview Coach</span></div>
        </div>

        <nav className="sidebar-nav">
          {NAV.map((item, i) => item.section ? (
            <div key={i} className="nav-section">{t(item.section)}</div>
          ) : (
            <button key={item.id} className={`nav-item ${activeId === item.id ? "active" : ""}`} onClick={() => go(item.id)} aria-current={activeId === item.id ? "page" : undefined}>
              <Icon name={item.icon} /> {item.label}
              {item.id === "mock" && sessions.some((s) => s.status === "in_progress") && <span className="nav-badge" title={t("common.inProgress")}>•</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot py-1.5 text-sm">
          <div className="user-card">
            <div className="avatar" aria-hidden="true">{initials}</div>
            <div><strong>{displayName}</strong><span>{t("user.local")}</span></div>
          </div>
          <button className="side-action" onClick={() => setModal("settings")}><Icon name="settings" size={18} /> {t("settings.title")}</button>
          <button className="side-action" onClick={() => setModal("help")}><Icon name="help" size={18} /> {t("help.title")}</button>
        </div>
      </aside>

      <div className="main-wrap lg:pl-64">
        <header className="topbar">
          <button className="icon-btn hamburger" aria-label={t("common.openNav")} onClick={() => setDrawerOpen(true)}><Icon name="menu" /></button>
          <div className="topbar-title">
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>

          <div className="topbar-right" ref={popRef}>
            <div className="search-box pop-anchor">
              <Icon name="search" size={17} />
              <input type="text" className="w-64 pl-10" placeholder={t("common.searchPlaceholder")} aria-label={t("common.searchAria")}
                value={query} onFocus={() => setPop("search")}
                onChange={(e) => {
                  const v = e.target.value;
                  setQuery(v); setPop("search");
                  try { localStorage.setItem("interviewprep.sessionSearch.v1", v); } catch { /* ignore */ }
                  window.dispatchEvent(new CustomEvent("session-search", { detail: v }));
                }} />
              {pop === "search" && query.trim().length >= 1 && (
                <div className="search-results" role="listbox" aria-label={t("common.searchResults")}>
                  {searchResults.length ? searchResults.map((r) => (
                    <button key={r.key} onClick={() => { r.run(); setPop(null); setQuery(""); }}>{r.title}<small>{r.sub}</small></button>
                  )) : <p className="hint" style={{ padding: "8px 10px", margin: 0 }}>{t("common.noSearchResults", { q: query })}</p>}
                </div>
              )}
            </div>

            <select className="lang-select" aria-label={t("common.langLabel")} value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANG_OPTIONS.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
            </select>

            <span className="health-pill" title={`Backend ${health} (${API_BASE})`}>
              <span className={`health-dot ${health}`} />
              {health === "checking" ? t("common.connecting") : health === "ok" ? "API online" : t("common.apiOffline")}
            </span>

            <div className="pop-anchor">
              <button className="icon-btn" aria-label={t("common.notifications")} onClick={() => setPop(pop === "notif" ? null : "notif")}>
                <Icon name="bell" size={19} />
                {notifications.length > 0 && <span className="dot-notif" />}
              </button>
              {pop === "notif" && (
                <div className="notif-panel" aria-label={t("common.notifications")}>
                  <h4>Notifications</h4>
                  {notifications.length ? notifications.map((n) => (
                    <button key={n.id} className="notif-item" onClick={() => { if (n.sessionId) localStorage.setItem("interviewprep.sessionId.v1", n.sessionId); go(n.target); }}>
                      {n.title}<small>{n.sub}</small>
                    </button>
                  )) : <p className="hint" style={{ padding: "4px 10px 10px", margin: 0 }}>{t("notif.empty")}</p>}
                </div>
              )}
            </div>

            <button className="icon-btn" aria-label={t("settings.title")} onClick={() => setModal("settings")}><Icon name="settings" size={19} /></button>
            <button className="top-avatar" aria-label={`${displayName}`} title={displayName} onClick={() => setModal("settings")}>{initials}</button>
          </div>
        </header>

        <main>{children}</main>
        <footer className="app-footer">{t("footer.note")}</footer>
      </div>

      {modal === "settings" && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t("settings.title")} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2 style={{ margin: 0 }}>{t("settings.title")}</h2>
              <button className="icon-btn" aria-label={t("help.close")} onClick={() => setModal(null)}><Icon name="x" size={18} /></button>
            </div>
            <p className="hint">{t("settings.desc")}</p>
            <div className="meta">
              <span>{t("settings.backend")} : <strong>{API_BASE}</strong></span>
              <span>{t("settings.status")} : <strong>{health === "ok" ? t("common.online") : health === "bad" ? t("common.offline") : t("common.connecting")}</strong></span>
              <span>{t("settings.sessionsStored")} : <strong>{sessions.length}</strong></span>
            </div>
            <div className="row">
              <button className="btn secondary" disabled={!sessions.length || exporting} onClick={exportSessionsJson}>
                {exporting ? t("settings.exporting") : t("settings.export")}
              </button>
              <button className="btn danger" onClick={clearLocalData}>{t("settings.clear")}</button>
            </div>
            <p className="hint">{t("settings.note")}</p>
          </div>
        </div>
      )}

      {modal === "help" && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t("help.title")} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2 style={{ margin: 0 }}>{t("help.title")}</h2>
              <button className="icon-btn" aria-label={t("help.close")} onClick={() => setModal(null)}><Icon name="x" size={18} /></button>
            </div>
            <p><strong>{t("help.how")}</strong></p>
            <ol className="plain-list">
              <li>{t("help.s1")}</li>
              <li>{t("help.s2")}</li>
              <li>{t("help.s3")}</li>
              <li>{t("help.s4")}</li>
              <li>{t("help.s5")}</li>
            </ol>
            <p className="hint">{t("help.note")}</p>
            <div className="row">
              <button className="btn" onClick={() => { setModal(null); go("dashboard"); }}>{t("help.goDashboard")}</button>
              <button className="btn secondary" onClick={() => { setModal(null); go("mock"); }}>{t("help.goMock")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
