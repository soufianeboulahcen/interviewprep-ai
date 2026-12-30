const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:4001").replace(/\/+$/, "");

async function parseJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.details) ? ` ${data.details.join(" ")}` : "";
    throw new Error((data.error || `Request failed (${res.status})`) + detail);
  }
  return data;
}

export async function checkHealth() {
  const res = await fetch(`${API_BASE}/api/health`);
  return parseJson(res);
}

export async function uploadCv(file, onProgress) {
  const form = new FormData();
  form.append("cv", file);
  // XMLHttpRequest gives real upload progress; fetch does not.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/cv/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || `Upload failed (${xhr.status})`));
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Erreur réseau : le backend tourne-t-il sur le port 4001 ?"));
    xhr.send(form);
  });
}

/** Saisie directe du CV en texte (alternative au PDF). */
export async function submitCvText(text, fileName) {
  const res = await fetch(`${API_BASE}/api/cv/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, fileName }),
  });
  return parseJson(res);
}

export async function submitJobDescription(payload) {
  const res = await fetch(`${API_BASE}/api/job-description`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

/**
 * Day 2: full pipeline — JD analysis + CV matching + question generation.
 * @param {string} cvText extracted CV text (Day 1)
 * @param {{title?:string, company?:string, description:string}} jobDescription
 */
export async function analyzeMatch(cvText, jobDescription) {
  const res = await fetch(`${API_BASE}/api/analysis/match`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cvText, jobDescription }),
  });
  return parseJson(res);
}

/* ---------- Day 3: interview sessions ---------- */

async function jsonRequest(path, method, payload) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  return parseJson(res);
}

export const createSession = (payload) => jsonRequest("/api/interview/sessions", "POST", payload);
export const listSessions = () => jsonRequest("/api/interview/sessions", "GET");
export const getSession = (id) => jsonRequest(`/api/interview/sessions/${id}`, "GET");
export const submitAnswer = (id, questionId, answer) =>
  jsonRequest(`/api/interview/sessions/${id}/answers`, "POST", { questionId, answer });
export const submitFollowUpAnswer = (id, questionId, answer) =>
  jsonRequest(`/api/interview/sessions/${id}/followup-answers`, "POST", { questionId, answer });
export const finishSession = (id) => jsonRequest(`/api/interview/sessions/${id}/finish`, "POST", {});
export const stopSession = (id) => jsonRequest(`/api/interview/sessions/${id}/stop`, "POST", {});
export const skipQuestion = (id, questionId) => jsonRequest(`/api/interview/sessions/${id}/skip`, "POST", { questionId });
export const generateNextQuestion = (id, payload = {}) => jsonRequest(`/api/interview/sessions/${id}/next-question`, "POST", payload);
export const getIndice = (id, payload = {}) => jsonRequest(`/api/interview/sessions/${id}/indice`, "POST", payload);
export const generateBilan = (id, payload = {}) => jsonRequest(`/api/interview/sessions/${id}/bilan`, "POST", payload);
export const deleteSession = (id) => jsonRequest(`/api/interview/sessions/${id}`, "DELETE");
export const purgeDemoSessions = () => jsonRequest("/api/interview/sessions/purge-demo", "POST", {});
export const restartSession = (id) => jsonRequest(`/api/interview/sessions/${id}/restart`, "POST", {});
export const getReport = (id) => jsonRequest(`/api/interview/sessions/${id}/report`, "GET");
export const getBilan = (id) => jsonRequest(`/api/interview/sessions/${id}/bilan`, "GET");

export async function downloadReportMd(id) {
  const res = await fetch(`${API_BASE}/api/interview/sessions/${id}/report.md`);
  if (!res.ok) throw new Error("Échec du téléchargement du bilan (.md).");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bilan-entretien-${id.slice(0, 8)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadReportPdf(id) {
  const res = await fetch(`${API_BASE}/api/interview/sessions/${id}/report.pdf`);
  if (!res.ok) throw new Error(`Report download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `interview-report-${id.slice(0, 8)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ---------- AI Assistant (separate from Mock Interviewer) ---------- */

export const getAssistantStatus = () => jsonRequest("/api/assistant/status", "GET");
export const listConversations = () => jsonRequest("/api/assistant/conversations", "GET");
export const createConversation = (title) => jsonRequest("/api/assistant/conversations", "POST", title ? { title } : {});
export const getConversation = (id) => jsonRequest(`/api/assistant/conversations/${id}`, "GET");
export const renameConversation = (id, title) => jsonRequest(`/api/assistant/conversations/${id}`, "PATCH", { title });
export const deleteConversation = (id) => jsonRequest(`/api/assistant/conversations/${id}`, "DELETE");
export const sendChatMessage = (id, content, context) =>
  jsonRequest(`/api/assistant/conversations/${id}/messages`, "POST", { content, context });

/** Assistant CV sécurisé : endpoint /chat (chips rapides) — contexte session SQLite ou textes fournis. */
export const chatAssistant = (payload) => jsonRequest("/api/assistant/chat", "POST", payload);

export { API_BASE };
