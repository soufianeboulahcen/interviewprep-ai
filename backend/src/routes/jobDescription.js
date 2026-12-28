import { Router } from "express";
import { HttpError } from "../utils/httpError.js";
import { analyzeJobDescription } from "../services/jobAnalysis.js";

export const jobDescriptionRouter = Router();

// POST /api/job-description  { title?, company?, description }
// Day 1: validates + echoes a normalized payload. AI analysis arrives Day 2.
jobDescriptionRouter.post("/", (req, res, next) => {
  try {
    const { title, company, description } = req.body ?? {};
    const errors = [];
    if (typeof description !== "string" || !description.trim()) {
      errors.push("description is required.");
    } else if (description.trim().length < 50) {
      errors.push("description must be at least 50 characters.");
    } else if (description.length > 20000) {
      errors.push("description must be at most 20,000 characters.");
    }
    if (title !== undefined && typeof title !== "string") errors.push("title must be a string.");
    if (company !== undefined && typeof company !== "string") errors.push("company must be a string.");
    if (errors.length) throw new HttpError(400, "Validation failed.", errors);

    const text = description.trim();
    res.status(201).json({
      title: (title || "").trim(),
      company: (company || "").trim(),
      description: text,
      characterCount: text.length,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      receivedAt: new Date().toISOString(),
      // Day 2: structured analysis of the same description.
      analysis: analyzeJobDescription({ title, company, description: text }),
    });
  } catch (err) {
    next(err);
  }
});
