// Mode vocal natif — 100 % API du navigateur, zéro coût API externe.
// Lecture : window.speechSynthesis. Dictée : SpeechRecognition / webkitSpeechRecognition.

export const VOICE_LOCALE = { fr: "fr-FR", en: "en-US", de: "de-DE", ar: "ar-SA" };
export const voiceLocale = (lang) => VOICE_LOCALE[lang] || VOICE_LOCALE.fr;

export function isTtsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking() {
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

/** Lit `text` à voix haute dans la langue choisie. Retourne false si non pris en charge. */
export function speakText(text, lang) {
  if (!isTtsSupported() || !text?.trim()) return false;
  stopSpeaking();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voiceLocale(lang);
  // Choisir une voix de la langue si le navigateur en expose une.
  try {
    const voices = window.speechSynthesis.getVoices();
    const wanted = u.lang.slice(0, 2).toLowerCase();
    const match = voices.find((v) => v.lang?.toLowerCase().startsWith(wanted));
    if (match) u.voice = match;
  } catch { /* voix par défaut */ }
  window.speechSynthesis.speak(u);
  return true;
}

export function isSttSupported() {
  return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Démarre la dictée micro. onText(texteFinal) est appelé pour chaque segment final reconnu.
 * Retourne une fonction stop() — ou null si le navigateur ne supporte pas la dictée.
 */
export function startDictation({ lang, onText, onError, onEnd }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const rec = new SR();
  rec.lang = voiceLocale(lang);
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = (e) => {
    let delta = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) delta += e.results[i][0].transcript;
    }
    if (delta.trim()) onText(delta.trim() + " ");
  };
  rec.onerror = (e) => { if (e.error && e.error !== "aborted") onError?.(e.error); };
  rec.onend = () => onEnd?.();
  try { rec.start(); } catch { onError?.("start_failed"); return null; }
  return () => { try { rec.stop(); } catch { /* déjà arrêté */ } };
}
