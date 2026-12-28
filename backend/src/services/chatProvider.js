import { HttpError } from "../utils/httpError.js";
import { sanitizeAiText } from "./promptGuard.js";

// Groq provider via its OpenAI-compatible Chat Completions API.
// The API key lives ONLY on the backend (env var) and is never logged or
// returned to the frontend. Base URL is overridable (GROQ_BASE_URL) so the
// integration can be tested against a local mock without real credentials.

export function llmConfig() {
  return {
    provider: process.env.LLM_PROVIDER || "groq",
    apiKey: process.env.GROQ_API_KEY || "",
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    baseUrl: (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
  };
}

export function isLlmConfigured() {
  return Boolean(llmConfig().apiKey);
}

export function llmStatus() {
  const c = llmConfig();
  return { configured: Boolean(c.apiKey), provider: c.provider, model: c.model };
}

/**
 * Send messages ([{role, content}]) to the provider; returns assistant text.
 * Errors are mapped to HttpError with safe messages — provider payloads and
 * keys are never echoed, and conversation content is never logged.
 */
export async function chatCompletion(messages) {
  const { apiKey, model, baseUrl } = llmConfig();
  if (!apiKey) {
    throw new HttpError(503, "AI provider is not configured on the server (missing GROQ_API_KEY in backend/.env).", ["llm_not_configured"]);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let res;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, temperature: 0.4 }),
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === "AbortError") throw new HttpError(504, "AI provider timed out after 30s. Please try again.");
    throw new HttpError(502, "Could not reach the AI provider. Please try again in a moment.");
  }
  clearTimeout(timer);

  if (!res.ok) {
    // Drain body without logging it (it may contain request echoes).
    try { await res.text(); } catch { /* ignore */ }
    if (res.status === 429) throw new HttpError(429, "AI provider rate limit reached. Wait a few seconds and try again.");
    if (res.status === 401 || res.status === 403) throw new HttpError(502, "AI provider rejected the server credentials. Check GROQ_API_KEY in backend/.env.");
    throw new HttpError(502, `AI provider returned an error (HTTP ${res.status}). Please try again.`);
  }

  const data = await res.json().catch(() => null);
  const rawText = data?.choices?.[0]?.message?.content?.trim();
  if (!rawText) throw new HttpError(502, "AI provider returned an empty response. Please try again.");
  // Zéro Markdown brut : toute réponse IA est nettoyée avant retour/stockage.
  return sanitizeAiText(rawText);
}
