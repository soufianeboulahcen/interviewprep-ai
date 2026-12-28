import { Router } from "express";
import { analyzeJobDescription } from "../services/jobAnalysis.js";
import { matchCvToJob } from "../services/matching.js";
import { generateQuestions } from "../services/questions.js";
import { HttpError } from "../utils/httpError.js";

export const analysisRouter = Router();

function validateInputs(body) {
  const errors = [];
  const cvText = body?.cvText;
  const job = body?.jobDescription ?? body?.job ?? {};
  const description = typeof job === "string" ? job : job?.description;
  if (typeof cvText !== "string" || !cvText.trim()) errors.push("cvText is required (extracted CV text from Day 1 upload).");
  else if (cvText.trim().length < 50) errors.push("cvText is too short (minimum 50 characters).");
  else if (cvText.length > 100000) errors.push("cvText is too long (maximum 100,000 characters).");
  if (typeof description !== "string" || !description.trim()) errors.push("jobDescription.description is required.");
  else if (description.trim().length < 50) errors.push("jobDescription.description must be at least 50 characters.");
  if (errors.length) throw new HttpError(400, "Validation failed.", errors);
  return {
    cvText: cvText.trim(),
    jobInput: typeof job === "string" ? { description: job } : job,
  };
}

/**
 * POST /api/analysis/match
 * Body: { cvText, jobDescription: { title?, company?, description } }
 * Returns { jobAnalysis, matching, questions } — all grounded in the inputs.
 */
analysisRouter.post("/match", (req, res, next) => {
  try {
    const { cvText, jobInput } = validateInputs(req.body);
    const jobAnalysis = analyzeJobDescription(jobInput);
    const matching = matchCvToJob(cvText, jobAnalysis);
    const questions = generateQuestions(jobAnalysis, matching);
    res.json({ jobAnalysis, matching, questions });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/interview/questions — same pipeline, questions only.
 */
analysisRouter.post("/questions", (req, res, next) => {
  try {
    const { cvText, jobInput } = validateInputs(req.body);
    const jobAnalysis = analyzeJobDescription(jobInput);
    const matching = matchCvToJob(cvText, jobAnalysis);
    res.json(generateQuestions(jobAnalysis, matching));
  } catch (err) {
    next(err);
  }
});
