import { SKILL_CATALOG } from "./skillCatalog.js";
import { findEvidence, toLines, containsTerm } from "./textEvidence.js";

const catalogByName = new Map(SKILL_CATALOG.map((s) => [s.name, s]));
const EXPERIENCE_LINE_RE = /\b(project|experience|developed|built|designed|implemented|led|managed|created|worked|contributed|delivered|launched|responsible for|achieved|improved)\b/i;
const EDUCATION_LINE_RE = /\b(bachelor|master|ph\.?d|b\.?s\.?c|m\.?s\.?c|degree|diploma|university|college|licence|engineering school|school of)\b/i;

/** Best-effort candidate name: first short line that does not look like a heading/contact line. */
export function extractCandidateName(cvText) {
  for (const rawLine of toLines(cvText).slice(0, 6)) {
    const line = rawLine.split(/\s+[-–—|]\s+/)[0].trim();
    const words = line.split(/\s+/);
    if (words.length >= 2 && words.length <= 5 && !/@/.test(line) && !/\b(cv|curriculum|resume|developer|engineer|designer|manager|contact|phone)\b/i.test(line)) {
      return line.trim();
    }
  }
  return null;
}

/**
 * Compare CV text against a job analysis. A requirement is "matched" ONLY if
 * an alias literally appears in the CV; the matching line is quoted as evidence.
 * @param {string} cvText
 * @param {ReturnType<import('./jobAnalysis.js').analyzeJobDescription>} job
 */
export function matchCvToJob(cvText, job) {
  const evaluate = (skillEntry) => {
    const skill = catalogByName.get(skillEntry.name);
    const aliases = skill ? skill.aliases : [skillEntry.name];
    const evidence = findEvidence(cvText, aliases);
    return {
      name: skillEntry.name,
      category: skillEntry.category,
      level: skillEntry.level, // mandatory | optional (from JD analysis)
      status: evidence ? "matched" : "missing",
      explanation: evidence
        ? `Mentioned in your CV: “${evidence}”`
        : `Not mentioned in your CV — the job description asks for it (“${skillEntry.evidence}”). This does not prove you lack it; it only means the CV does not show it.`,
      cvEvidence: evidence,
      jobEvidence: skillEntry.evidence,
    };
  };

  const technical = job.technicalSkills.map(evaluate);
  const soft = job.softSkills.map(evaluate);
  const all = [...technical, ...soft];

  // Weighted score: mandatory counts double. Optional-only gaps hurt less.
  const weight = (r) => (r.level === "mandatory" ? 2 : 1);
  const totalWeight = all.reduce((acc, r) => acc + weight(r), 0);
  const matchedWeight = all.filter((r) => r.status === "matched").reduce((acc, r) => acc + weight(r), 0);
  const scorePercent = totalWeight ? Math.round((matchedWeight / totalWeight) * 100) : null;

  // ---- Qualifications: degree/cert mentions in CV
  const educationLines = toLines(cvText).filter((l) => EDUCATION_LINE_RE.test(l));
  const qualifications = (job.qualifications || []).map((q) => {
    const hit = educationLines.find((l) => containsAnyDegreeWord(l, q.text)) || null;
    return {
      requirement: q.text,
      type: q.type,
      status: hit ? "mentioned" : "not_mentioned",
      explanation: hit
        ? `Your CV mentions: “${hit}”`
        : "No matching education/certification line was found in your CV for this requirement.",
      cvEvidence: hit,
      jobEvidence: q.evidence,
    };
  });

  // ---- Relevant experience / project lines from the CV
  const matchedNames = all.filter((r) => r.status === "matched").map((r) => catalogByName.get(r.name)).filter(Boolean);
  const relevant = [];
  const seen = new Set();
  for (const line of toLines(cvText)) {
    if (line.length < 20 || line.length > 400) continue;
    const tags = matchedNames
      .filter((s) => s.aliases.some((a) => containsTerm(line, a)))
      .map((s) => s.name);
    if (EXPERIENCE_LINE_RE.test(line) || tags.length) {
      const key = line.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      relevant.push({
        text: line.length > 280 ? line.slice(0, 280) + "…" : line,
        relatedSkills: tags,
      });
    }
    if (relevant.length >= 10) break;
  }

  return {
    candidateName: extractCandidateName(cvText),
    scorePercent,
    summary: {
      totalRequirements: all.length,
      matched: all.filter((r) => r.status === "matched").length,
      missing: all.filter((r) => r.status === "missing").length,
      mandatoryMatched: technical.concat(soft).filter((r) => r.level === "mandatory" && r.status === "matched").length,
      mandatoryTotal: all.filter((r) => r.level === "mandatory").length,
    },
    technical,
    soft,
    qualifications,
    educationEvidence: educationLines.slice(0, 5),
    relevantExperience: relevant,
    yearsRequired: job.yearsRequired ?? null,
  };
}

const DEGREE_SYNONYMS = [
  ["bachelor", "bachelor's", "bachelors", "bsc", "bsc.", "b.s.", "bs"],
  ["master", "master's", "masters", "msc", "msc.", "m.s.", "ms"],
  ["phd", "ph.d", "ph.d.", "doctorate"],
  ["licence"],
  ["diploma"],
];

function containsAnyDegreeWord(line, requirement) {
  const text = (requirement || "").toLowerCase();
  const groups = DEGREE_SYNONYMS.filter((g) => g.some((w) => text.includes(w)));
  if (!groups.length) {
    const words = text.match(/\b(bachelor|master|licence|diploma|degree)\w*/g) || [];
    return words.some((w) => containsTerm(line, w));
  }
  return groups.some((g) => g.some((w) => containsTerm(line, w)));
}
