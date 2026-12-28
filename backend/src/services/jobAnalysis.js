import { SKILL_CATALOG } from "./skillCatalog.js";
import { termRegex, toLines, findEvidence } from "./textEvidence.js";

const RESPONSIBILITY_HEADERS = /\b(responsibilities|responsibility|what you'?ll do|what you will do|duties|main tasks|key tasks|the role|your mission|your role)\b/i;
const REQUIRED_HEADERS = /\b(requirements?|qualifications?|what you bring|must[- ]have|required experience|skills? (required|needed)|profile|who you are)\b/i;
const OPTIONAL_HEADERS = /\b(nice[- ]to[- ]have|nice to have|preferred|would be (a )?plus|bonus|optional|good to have)\b/i;
const OPTIONAL_INLINE = /\b(preferred|nice[- ]to[- ]have|nice to have|a plus|bonus|optional|would be great)\b/i;

const DEGREE_RE = /\b(bachelor|master|ph\.?d\.?|b\.?s\.?c\.?|m\.?s\.?c\.?|licence|diploma|degree|bachelors?|masters?)\b[^.\n]*/i;
const CERT_RE = /\b(certif\w+|PMP|AWS Certified|PMP|CAPM|Scrum Master|CSM)\b[^.\n]*/i;

function classifyLines(description) {
  const lines = toLines(description);
  const sections = []; // { name: 'intro'|'responsibilities'|'required'|'optional'|'other', lines: [] }
  let current = { name: "intro", lines: [] };
  sections.push(current);
  for (const raw of lines) {
    const line = raw.trim();
    const isShortHeader = line.length <= 70 && !/[.!?]$/.test(line);
    if (isShortHeader && OPTIONAL_HEADERS.test(line)) {
      current = { name: "optional", lines: [] };
    } else if (isShortHeader && RESPONSIBILITY_HEADERS.test(line)) {
      current = { name: "responsibilities", lines: [] };
    } else if (isShortHeader && REQUIRED_HEADERS.test(line)) {
      current = { name: "required", lines: [] };
    } else {
      current.lines.push(line);
      continue;
    }
    sections.push(current);
  }
  return { lines, sections };
}

function skillsInSection(section) {
  const text = section.lines.join("\n");
  return SKILL_CATALOG.filter((s) => s.aliases.some((a) => termRegex(a).test(text)));
}

/**
 * Analyze a job description.
 * @param {{title?:string, company?:string, description:string}} input
 * Returns title/responsibilities/skills (mandatory vs optional only when the
 * text explicitly marks optional content)/qualifications/experience.
 */
export function analyzeJobDescription({ title = "", company = "", description = "" }) {
  const { lines, sections } = classifyLines(description);

  // ---- Title: provided title wins; otherwise first short line / "X wanted" pattern.
  let resolvedTitle = (title || "").trim();
  if (!resolvedTitle) {
    const wanted = description.match(/(?:hiring|seeking|looking for|recruiting)(?:\s+an?|\s+the)?\s+([A-Z][A-Za-z0-9 /&\-]{2,50})/);
    resolvedTitle = wanted ? wanted[1].trim() : "";
  }
  if (!resolvedTitle) {
    const first = lines.find((l) => l.length >= 3 && l.length <= 70 && !/[.!?]$/.test(l));
    resolvedTitle = first || "";
  }

  // ---- Responsibilities
  let responsibilities = sections
    .filter((s) => s.name === "responsibilities")
    .flatMap((s) => s.lines);
  if (!responsibilities.length) {
    // Fallback: bullet-like lines starting with an action verb.
    const verbStart = /^(design|develop|build|implement|create|manage|lead|maintain|analyze|analyse|support|write|test|deploy|deliver|drive|collaborate|ensure|own|run|oversee|conduct|prepare|present)\b/i;
    responsibilities = lines.filter((l) => l.length > 15 && l.length <= 260 && verbStart.test(l));
  }
  responsibilities = [...new Set(responsibilities)].slice(0, 12);

  // ---- Skills with mandatory/optional split (explicit context only)
  const optionalSectionSkills = new Set();
  const requiredSectionSkills = new Set();
  for (const s of sections) {
    if (s.name === "optional") skillsInSection(s).forEach((sk) => optionalSectionSkills.add(sk.name));
    if (s.name === "required") skillsInSection(s).forEach((sk) => requiredSectionSkills.add(sk.name));
  }

  const technical = [];
  const soft = [];
  for (const skill of SKILL_CATALOG) {
    const evidence = findEvidence(description, skill.aliases);
    if (!evidence) continue;
    const explicitlyOptional =
      optionalSectionSkills.has(skill.name) || OPTIONAL_INLINE.test(evidence);
    const entry = {
      name: skill.name,
      category: skill.category,
      level: explicitlyOptional ? "optional" : "mandatory",
      evidence,
    };
    (skill.category === "technical" ? technical : soft).push(entry);
  }

  // ---- Experience (years) & qualifications
  const yearsMatches = [...description.matchAll(/(\d{1,2})\s*\+?\s*years?\s*(?:of\s+)?(?:experience)?/gi)]
    .map((m) => parseInt(m[1], 10))
    .filter((n) => n > 0 && n <= 40);
  const yearsRequired = yearsMatches.length ? Math.max(...yearsMatches) : null;

  const qualifications = [];
  for (const line of lines) {
    const deg = line.match(DEGREE_RE);
    const cert = line.match(CERT_RE);
    if (deg) qualifications.push({ type: "education", text: deg[0].trim(), evidence: line });
    else if (cert) qualifications.push({ type: "certification", text: cert[0].trim(), evidence: line });
  }
  const seenQ = new Set();
  const dedupedQuals = qualifications.filter((q) => {
    const k = q.text.toLowerCase();
    return seenQ.has(k) ? false : (seenQ.add(k), true);
  }).slice(0, 8);

  return {
    title: resolvedTitle || null,
    company: (company || "").trim() || null,
    responsibilities,
    technicalSkills: technical,
    softSkills: soft,
    qualifications: dedupedQuals,
    yearsRequired,
    characterCount: description.length,
    wordCount: description.trim().split(/\s+/).filter(Boolean).length,
  };
}
