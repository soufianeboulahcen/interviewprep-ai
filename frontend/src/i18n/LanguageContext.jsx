import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { translations, SUPPORTED_LANGS } from "./translations.js";

const STORAGE_KEY = "interviewprep.lang.v1";
const LanguageContext = createContext({ lang: "fr", setLang: () => {}, t: (k) => k, isRTL: false });

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED_LANGS.includes(saved) ? saved : "fr"; // Français par défaut
    } catch { return "fr"; }
  });

  const setLang = useCallback((next) => {
    if (!SUPPORTED_LANGS.includes(next)) return;
    setLangState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
  }, []);

  // RTL automatique : dir/lang sur <html> (reflété sur le conteneur via Layout).
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const t = useCallback((key, vars) => {
    const dict = translations[lang] || translations.fr;
    let text = dict[key] ?? translations.fr[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
    return text;
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, t, isRTL: lang === "ar" }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
