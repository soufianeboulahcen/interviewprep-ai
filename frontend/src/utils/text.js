// Nettoyage d'affichage des réponses IA : aucun Markdown brut (#, **, __, `)
// ne doit apparaître à l'écran. Le serveur nettoie déjà à la source ;
// ce filet de sécurité s'applique aussi aux contenus déterministes/anciens stockés.

export function stripMarkdown(text) {
  return String(text ?? "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}#{1,6}\s*$/gm, "")
    .replace(/`([^`]+)`/g, "$1");
}

/** Extrait les phrases interrogatives d'un texte (suggestions du Coach IA). */
export function extractQuestions(text, max = 3) {
  const clean = stripMarkdown(text);
  const parts = clean.match(/[^.!?\n]{3,}?\?/g) || [];
  return parts.map((q) => q.trim()).filter((q) => q.length >= 12).slice(0, max);
}
