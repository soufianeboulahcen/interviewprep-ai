// Small text utilities shared by the analysis services. Everything here is
// pure string work — results always point back to the literal source text.

export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive whole-phrase match for a term/alias (tolerant to JS vs "JavaScript"). */
export function termRegex(term) {
  const t = term.trim();
  // Short all-caps-ish aliases (JS, TS, ML, K8s handled) need their own boundaries;
  // longer terms match as a phrase.
  // The "." in the lookbehind stops short aliases like JS/TS from matching
  // inside names such as "Vue.js".
  return new RegExp(`(?<![A-Za-z0-9.])${escapeRegExp(t)}(?![A-Za-z0-9])`, "i");
}

export function containsTerm(text, term) {
  return termRegex(term).test(text || "");
}

/** Split into non-empty lines, keeping original order. */
export function toLines(text) {
  return (text || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*·◦]+/, "").trim())
    .filter(Boolean);
}

/** First line containing any alias of a skill — the evidence snippet. */
export function findEvidenceLine(text, aliases) {
  for (const line of toLines(text)) {
    for (const alias of aliases) {
      if (containsTerm(line, alias)) return line.length > 220 ? line.slice(0, 220) + "…" : line;
    }
  }
  return null;
}

/** Sentence-ish chunks (for fallback evidence in dense paragraphs). */
export function toSentences(text) {
  return (text || "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function findEvidence(text, aliases) {
  return findEvidenceLine(text, aliases) || findEvidenceSentence(text, aliases);
}

export function findEvidenceSentence(text, aliases) {
  for (const s of toSentences(text)) {
    for (const alias of aliases) {
      if (containsTerm(s, alias)) return s.length > 220 ? s.slice(0, 220) + "…" : s;
    }
  }
  return null;
}
