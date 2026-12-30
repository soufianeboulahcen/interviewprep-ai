import "dotenv/config";
import express from "express";
import cors from "cors";
import { cvRouter } from "./routes/cv.js";
import { jobDescriptionRouter } from "./routes/jobDescription.js";
import { analysisRouter } from "./routes/analysis.js";
import { interviewRouter } from "./routes/interview.js";
import { assistantRouter } from "./routes/assistant.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();
const PORT = process.env.PORT || 4001;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5174";

// Parse FRONTEND_ORIGIN : accepte plusieurs origines séparées par des virgules,
// nettoie les espaces et les slashs finaux (ex: "http://localhost:5174, https://mon-projet.vercel.app").
const corsOrigins = FRONTEND_ORIGIN
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.disable("x-powered-by");
// Minimal security headers (no external dependency needed for an MVP API).
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
app.use(cors({ origin: corsOrigins, methods: ["GET", "POST", "PATCH", "DELETE"], allowedHeaders: ["Content-Type"] }));
app.use(express.json({ limit: "512kb" }));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "ai-interview-prep-backend", timestamp: new Date().toISOString() });
});

app.use("/api/cv", cvRouter);
app.use("/api/job-description", jobDescriptionRouter);
app.use("/api/analysis", analysisRouter);
app.use("/api/interview", analysisRouter); // questions endpoint lives at /api/interview/questions
app.use("/api/interview", interviewRouter); // Day 3: sessions / answers / evaluation / report
app.use("/api/assistant", assistantRouter); // AI Assistant chatbot (separate from Mock Interviewer)

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend listening on http://0.0.0.0:${PORT} (frontend origin: ${FRONTEND_ORIGIN})`);
});
