import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

// Conversation persistence: same pattern as interview sessions (services/store.js)
// but a SEPARATE file (backend/data/chats.json) — the AI Assistant is fully
// independent from Mock Interviews (different data, APIs and responsibilities).
// Atomic writes (temp + rename); a corrupt file resets to empty instead of crashing.

const here = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.INTERVIEW_DATA_DIR || join(here, "..", "..", "data");
const FILE = join(DATA_DIR, "chats.json");

function readAll() {
  try {
    if (!existsSync(FILE)) return [];
    const parsed = JSON.parse(readFileSync(FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(items, null, 2));
  renameSync(tmp, FILE);
}

export const chatStore = {
  list() {
    return readAll()
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .map((c) => ({
        id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt,
        messageCount: (c.messages || []).length,
      }));
  },
  get(id) {
    return readAll().find((c) => c.id === id) || null;
  },
  create(conversation) {
    const all = readAll();
    all.push(conversation);
    writeAll(all);
    return conversation;
  },
  update(id, mutate) {
    const all = readAll();
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const updated = mutate(structuredClone(all[idx]));
    updated.updatedAt = new Date().toISOString();
    all[idx] = updated;
    writeAll(all);
    return updated;
  },
  remove(id) {
    const all = readAll();
    const next = all.filter((c) => c.id !== id);
    if (next.length === all.length) return false;
    writeAll(next);
    return true;
  },
  newId() {
    return randomUUID();
  },
};
