import { sessionStore } from "./store.js";
import { summarizeSession } from "./report.js";
import { ANTI_INJECTION_RULE, NO_MARKDOWN_RULE, wrapCandidateData, strictLangRule, normalizeLangue } from "./promptGuard.js";

// Builds the system prompt for the assistant from REAL stored application
// data only:
//  - context sent by the frontend from this browser's storage (CV text, job
//    description, compact matching summary) — capped to what is relevant;
//  - the latest interview session summary read server-side from the session
//    store (evaluations are already stored there).
// Rules encoded in the prompt: never invent candidate facts, say when a
// document/analysis is unavailable, separate facts from recommendations.

const MAX_CV_CHARS = 8000;
const MAX_JD_CHARS = 5000;
const MAX_HISTORY = 12;

function str(v, max) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

export function buildSystemPrompt(rawContext) {
  const ctx = rawContext && typeof rawContext === "object" && !Array.isArray(rawContext) ? rawContext : {};
  const cvText = str(ctx.cvText, MAX_CV_CHARS).trim();
  const job = ctx.job && typeof ctx.job === "object" ? ctx.job : {};
  const jdText = str(job.description, MAX_JD_CHARS).trim();
  const match = ctx.matchSummary && typeof ctx.matchSummary === "object" ? ctx.matchSummary : null;

  const parts = [
    "You are an expert career coach and recruiter inside InterviewPrep AI. Your posture is demanding yet kind: you help the candidate prepare seriously for their interview using ONLY their real CV and the real job description on file.",
    "CORE RULES:",
    "- Ground every answer in the CV and job description provided below. Never invent skills, experience, employers, or dates that are not in those documents. If a document is missing, say so clearly instead of guessing.",
    "- Separate FACTS (quoted/paraphrased from their documents or evaluations) from RECOMMENDATIONS (your coaching advice).",
    "- When the user submits a draft answer, evaluate it on a scale of 10: say what is good, what is missing, and propose a rewritten version ready for oral delivery.",
    "- When giving example answers, use placeholders like [your project] — never fabricate personal experience for them.",
    "- Refer to evaluation scores only as indicative rehearsal feedback, never as measures of employability.",
    "- End every response with a short, concrete suggestion for the next logical step in their preparation.",
    "- Be concise, concrete, and encouraging. Answer in the user's language.",
    "- Réponds en français par défaut, sauf si l’utilisateur écrit dans une autre langue.",
    strictLangRule(normalizeLangue(ctx.langue || "fr")),
    ANTI_INJECTION_RULE,
    NO_MARKDOWN_RULE,
  ];

  if (cvText) parts.push(wrapCandidateData("cv", `CANDIDATE CV (extracted text, may be truncated)\n${cvText}`));
  else parts.push("\n--- CANDIDATE CV ---\nNot available: the user has not uploaded/extracted a CV in this browser yet.");

  if (jdText) parts.push(wrapCandidateData("fiche_de_poste", `JOB DESCRIPTION\nTitle: ${str(job.title, 200) || "(unspecified)"}\nCompany: ${str(job.company, 200) || "(unspecified)"}\n${jdText}`));
  else parts.push("\n--- JOB DESCRIPTION ---\nNot available: the user has not saved a job description yet.");

  if (match && (Array.isArray(match.matched) || typeof match.scorePercent === "number")) {
    const matched = (match.matched || []).filter((x) => typeof x === "string").slice(0, 30).join(", ");
    const missing = (match.missing || []).filter((x) => typeof x === "string").slice(0, 30).join(", ");
    parts.push(`\n--- CV-TO-JOB MATCHING (computed by the app; "matched" = literally mentioned in CV) ---\nScore: ${typeof match.scorePercent === "number" ? match.scorePercent + "%" : "unknown"}\nMatched: ${matched || "(none listed)"}\nNot mentioned in CV: ${missing || "(none listed)"}`);
  } else {
    parts.push("\n--- CV-TO-JOB MATCHING ---\nNot available yet: run the analysis on the Questions page first.");
  }

  // Server-side: latest interview session performance (from real evaluations).
  try {
    const latest = sessionStore.list().find((s) => (s.answers || []).some((a) => a.evaluation));
    if (latest) {
      const sum = summarizeSession(latest);
      parts.push(`\n--- LATEST INTERVIEW PERFORMANCE (from stored evaluations; indicative only) ---\nSession: ${latest.jobAnalysis?.title || "mock interview"}, ${sum.answeredCount}/${sum.totalQuestions} answered, overall indicative score: ${sum.overallIndicativeScore ?? "n/a"}/100 (not a measure of employability).\nBy category: ${JSON.stringify(sum.categoryAverages)}\nBy criterion: ${JSON.stringify(sum.criteriaAverages)}\nFrequent weaknesses: ${sum.topWeaknesses.map((w) => w.text).join("; ") || "(none recorded)"}`);
    } else {
      parts.push("\n--- INTERVIEW PERFORMANCE ---\nNo evaluated mock interview exists yet.");
    }
  } catch { /* performance context is optional */ }

  return parts.join("\n");
}

export function buildMessages(conversation, userContent, rawContext) {
  const history = (conversation.messages || [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content }));
  return [
    { role: "system", content: buildSystemPrompt(rawContext) },
    ...history,
    { role: "user", content: userContent },
  ];
}
