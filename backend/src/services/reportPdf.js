import PDFDocument from "pdfkit";
import { buildReport } from "./report.js";

// ============================================================
// Palette & constantes (modèle académique / booktabs)
// ============================================================
const NAVY = "#003366";      // Bleu Marine principal
const GRAY = "#6b7280";      // Gris texte secondaire
const INK  = "#111827";      // Noir presque pour le corps
const LINE = "#d1d5db";      // Filets horizontaux fins
const CM   = 28.34646;       // 1 cm en points PostScript
const MARG = 1.5 * CM;       // Marge 1,5 cm sur tous les côtés
const PAGE_W = 595.28;       // A4 width (pt)
const PAGE_H = 841.89;       // A4 height (pt)
const CONTENT_W = PAGE_W - 2 * MARG;
const BODY_SIZE = 9.5;       // Police corps 9,5 pt
const SMALL_SIZE = 8;        // Police petites notes 8 pt
const LINE_H = 1.35;         // Interligne

// Largeurs de colonnes pour le tableau détaillé (somme = ~16,4 cm < 18 cm dispo)
const COL_NUM   = 0.6 * CM;  // N°
const COL_QUEST = 5.5 * CM;  // Question & Type
const COL_SCORE = 1.8 * CM;  // Score / Statut
const COL_ANALY = 8.5 * CM;  // Analyse & Axes d'amélioration

// ============================================================
// Formatage
// ============================================================
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function scoreOutOfTen(s) {
  if (s === null || s === undefined) return "Non répondu";
  return `${Math.round(s / 10)}/10`;
}

function esc(txt) {
  return String(txt ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ============================================================
// Deux passes : d'abord compter les pages, puis renderer
// ============================================================
export async function streamReportPdf(res, session) {
  const report = buildReport(session);

  // Pass 1 — compter le nombre total de pages (nécessaire pour "Page X / Y")
  const totalPages = await countPages(report);

  // Pass 2 — rendu final vers la réponse HTTP
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="bilan-entretien-${session.id.slice(0, 8)}.pdf"`);

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARG, bottom: MARG, left: MARG, right: MARG },
    info: {
      Title: `Bilan final de préparation à l'entretien — ${report.targetJob.title || "Poste"}`,
      Author: "InterviewPrep",
      Subject: "Bilan d'entretien blanc",
    },
  });

  doc.pipe(res);
  renderContent(doc, report, totalPages);
  doc.end();
}

// ---------- Pass 1 : compter les pages ----------

function countPages(report) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: MARG, bottom: MARG, left: MARG, right: MARG },
    });
    let pages = 1;
    doc.on("pageAdded", () => { pages += 1; });
    doc.on("end", () => resolve(pages));
    renderContent(doc, report, null); // totalPages inconnu à la passe 1
    doc.end();
  });
}

// ============================================================
// Mise en page — en-tête / pied de page
// ============================================================

function drawHeader(doc, report, pageNum, totalPages, isFirstPage) {
  const { width, height } = doc.page;
  const y = doc.y; // position actuelle (début du contenu de la page)

  // Filet supérieur (0,4 pt)
  doc.strokeColor(LINE).lineWidth(0.4);
  doc.moveTo(MARG, y).lineTo(width - MARG, y).stroke();

  if (isFirstPage) {
    // Titre centré page 1
    doc.font("Helvetica-Bold").fontSize(15).fillColor(NAVY);
    doc.text("Bilan final de préparation à l'entretien", MARG, y + 8, {
      width: CONTENT_W, align: "center",
    });
    doc.font("Helvetica").fontSize(10).fillColor(GRAY);
    doc.text(
      `Poste visé : ${esc(report.targetJob.title || "—")} — InterviewPrep`,
      MARG, y + 30, { width: CONTENT_W, align: "center" }
    );
    doc.y = y + 58; // sauter sous le sous-titre
  } else {
    // En-tête pages suivantes : InterviewPrep (gauche) | Bilan — Poste (droite)
    doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY);
    doc.text("InterviewPrep", MARG, y + 6);
    doc.font("Helvetica").fontSize(9).fillColor(GRAY);
    doc.text(
      `Bilan d'entretien — ${esc(report.targetJob.title || "—")}`,
      MARG, y + 6,
      { width: CONTENT_W, align: "right" }
    );
    doc.y = y + 20;
  }
}

function drawFooter(doc, pageNum, totalPages) {
  const { width, height } = doc.page;
  const footerY = height - MARG + 10;

  // Filet de séparation (0,4 pt)
  doc.strokeColor(LINE).lineWidth(0.4);
  doc.moveTo(MARG, footerY - 6).lineTo(width - MARG, footerY - 6).stroke();

  doc.font("Helvetica").fontSize(SMALL_SIZE).fillColor(GRAY);
  doc.text(`Page ${pageNum} / ${totalPages}`, MARG, footerY, {
    width: CONTENT_W, align: "center",
  });
}

// ============================================================
// Vérification d'espace (saut de page manuel avec en-tête)
// ============================================================

function ensureSpace(doc, needed, ctx) {
  const { height } = doc.page;
  const footerReserve = 40; // réserver la zone du pied de page
  if (doc.y + needed > height - MARG - footerReserve) {
    drawFooter(doc, ctx.pageNum, ctx.totalPages);
    doc.addPage();
    ctx.pageNum += 1;
    drawHeader(doc, ctx.report, ctx.pageNum, ctx.totalPages, false);
  }
}

// ============================================================
// Rendu du contenu
// ============================================================

function renderContent(doc, report, totalPages) {
  const ctx = { report, pageNum: 1, totalPages };
  const { width } = doc.page;

  // ---------- En-tête page 1 ----------
  drawHeader(doc, report, 1, totalPages, true);

  // ---------- Section 1 : Informations générales ----------
  ensureSpace(doc, 70, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("1. Informations générales", MARG, doc.y);
  doc.moveDown(0.25);

  const candidate = report.candidateProfile?.name || "—";
  const poste = report.targetJob?.title || "—";
  const dateS = fmtDate(report.session?.finishedAt || report.session?.createdAt);
  const score = report.summary?.overallIndicativeScore;
  const answered = report.summary?.answeredCount ?? 0;
  const total = report.summary?.totalQuestions ?? 0;

  // Tableau 2 colonnes sans bordures (lignes horizontales uniquement sous l'en-tête si besoin — ici pas de bordure)
  const rowH = 18;
  const colX = [MARG, MARG + CONTENT_W / 2];
  const colW = CONTENT_W / 2;

  const rows = [
    [`Candidat :`, candidate, `Poste visé :`, poste],
    [`Date de session :`, dateS, `Score global :`, score === null ? "— / 100" : `${score}/100 (${answered}/${total} répondues)`],
  ];

  rows.forEach((row, ri) => {
    ensureSpace(doc, rowH + 4, ctx);
    // Pas de bordure verticale, seulement un léger espacement entre lignes
    doc.font("Helvetica-Bold").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(row[0], colX[0], doc.y, { width: colW / 2, align: "left" });
    doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(row[1], colX[0] + colW / 2, doc.y, { width: colW / 2, align: "left" });
    doc.font("Helvetica-Bold").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(row[2], colX[1], doc.y, { width: colW / 2, align: "left" });
    doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(row[3], colX[1] + colW / 2, doc.y, { width: colW / 2, align: "left" });
    doc.moveDown(0.85);
  });

  // ---------- Section 2 : Synthèse et adéquation CV / Poste ----------
  ensureSpace(doc, 50, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("2. Synthèse et adéquation CV / Poste", MARG, doc.y);
  doc.moveDown(0.25);

  const matchPct = report.matching?.scorePercent;
  const matchSummary = report.matching?.summary;
  let synth = "";
  if (matchPct !== null && matchSummary) {
    synth = `Adéquation profil / poste estimée à ${matchPct}% (${matchSummary.matched}/${matchSummary.totalRequirements} exigences détectées dans le CV, dont ${matchSummary.mandatoryMatched}/${matchSummary.mandatoryTotal} obligatoires). `;
  } else {
    synth = "Aucune exigence de poste n'a pu être rapprochée automatiquement du CV pour calculer un score d'adéquation. ";
  }
  synth += "Ce bilan est une aide à la préparation : les scores sont des signaux indicatifs issus des seuls textes des réponses, ce ne sont pas des mesures objectives d'employabilité ni de compétence réelle.";

  doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
  doc.text(synth, MARG, doc.y, { width: CONTENT_W, lineHeight: LINE_H, align: "justify" });
  doc.moveDown(0.5);

  // ---------- Section 3 : Évaluation détaillée question par question ----------
  ensureSpace(doc, 60, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("3. Évaluation détaillée question par question", MARG, doc.y);
  doc.moveDown(0.25);

  const interview = report.interview || [];
  if (interview.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(SMALL_SIZE).fillColor(GRAY);
    doc.text("Aucune question d'évaluation enregistrée pour cette session.", MARG, doc.y, {
      width: CONTENT_W,
    });
    doc.moveDown(0.5);
  } else {
    // Largeurs réelles des colonnes
    const wNum = COL_NUM;
    const wQuest = COL_QUEST;
    const wScore = COL_SCORE;
    const wAnaly = COL_ANALY;

    const xNum = MARG;
    const xQuest = MARG + wNum;
    const xScore = xQuest + wQuest;
    const xAnaly = xScore + wScore;

    // Hauteur d'en-tête de tableau
    const headerH = 16;
    const rowPad = 6;

    // Calcul de la hauteur de chaque ligne (texte pouvant tenir sur plusieurs lignes)
    function estLines(text, font, size, width) {
      if (!text) return 1;
      const words = String(text).split(/\s+/);
      let lines = 1;
      let cur = "";
      for (const w of words) {
        const t = cur ? cur + " " + w : w;
        const wd = doc.widthOfString(t, { font, size });
        if (wd > width - 4) {
          lines += 1;
          cur = w;
        } else {
          cur = t;
        }
      }
      return lines;
    }

    // Pré-calcul des hauteurs de lignes
    const rowHeights = interview.map((item) => {
      const qText = `${item.question.question} (${item.question.category === "hr" ? "RH" : item.question.category === "technical" ? "Technique" : item.question.category === "behavioral" ? "Comportemental" : item.question.category === "projects" ? "Projets" : item.question.category})`;
      const aText = item.answer || "—";
      const evalTxt = item.evaluation
        ? (item.evaluation.weaknesses?.slice(0, 2).join("; ") || item.evaluation.band || "")
        : "";
      const l1 = estLines(qText, "Helvetica", BODY_SIZE, wQuest - 4);
      const l2 = estLines(evalTxt, "Helvetica", BODY_SIZE, wAnaly - 4);
      const l3 = estLines(aText, "Helvetica-Oblique", SMALL_SIZE, wQuest - 4);
      const maxLines = Math.max(l1, l2, l3);
      return Math.max(headerH, maxLines * (BODY_SIZE * LINE_H) + rowPad);
    });

    const totalTableH = headerH + rowHeights.reduce((a, b) => a + b, 0) + 10; // + bottom rule margin
    ensureSpace(doc, totalTableH + 20, ctx);

    // Dessiner le tableau (booktabs : filets horizontaux seulement)
    let ty = doc.y;

    // --- Ligne supérieure (0,8 pt) ---
    doc.strokeColor(NAVY).lineWidth(0.8);
    doc.moveTo(MARG, ty).lineTo(MARG + wNum + wQuest + wScore + wAnaly, ty).stroke();
    ty += 4;

    // --- En-tête de colonnes ---
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(NAVY);
    doc.text("N°", xNum, ty, { width: wNum, align: "center" });
    doc.text("Question posée & Type", xQuest, ty, { width: wQuest, align: "left" });
    doc.text("Score / Statut", xScore, ty, { width: wScore, align: "center" });
    doc.text("Analyse & Axes d'amélioration", xAnaly, ty, { width: wAnaly, align: "left" });
    ty += headerH - 4;

    // --- Filet sous l'en-tête (0,4 pt) ---
    doc.strokeColor(LINE).lineWidth(0.4);
    doc.moveTo(MARG, ty).lineTo(MARG + wNum + wQuest + wScore + wAnaly, ty).stroke();
    ty += 6;

    // --- Lignes de données ---
    interview.forEach((item, i) => {
      const rh = rowHeights[i];
      ensureSpace(doc, rh + 8, ctx); // vérifier qu'on a assez de place pour cette ligne

      const catMap = {
        hr: "RH", technical: "Technique", behavioral: "Comportemental",
        projects: "Projets", role: "Poste",
      };
      const catLabel = catMap[item.question.category] || item.question.category;
      const qLine = `${item.question.question} — ${catLabel}`;
      const scoreTxt = scoreOutOfTen(item.evaluation?.overallScore);
      const evalTxt = item.evaluation
        ? (item.evaluation.weaknesses?.slice(0, 2).join("; ") || item.evaluation.band || "")
        : "";

      // N° (centré verticalement)
      doc.font("Helvetica").fontSize(9).fillColor(INK);
      doc.text(String(i + 1), xNum, ty, { width: wNum, align: "center" });

      // Question (gras pour le texte, italique pour la réponse si présente)
      doc.font("Helvetica-Bold").fontSize(BODY_SIZE).fillColor(INK);
      doc.text(qLine, xQuest, ty, { width: wQuest, align: "left" });

      // Score
      const isGood = item.evaluation?.overallScore !== null && item.evaluation.overallScore >= 70;
      const isMixed = item.evaluation?.overallScore !== null && item.evaluation.overallScore >= 50;
      doc.font("Helvetica-Bold").fontSize(9).fillColor(isGood ? "#16794C" : isMixed ? "#8A5A12" : "#B3261E");
      doc.text(scoreTxt, xScore, ty, { width: wScore, align: "center" });

      // Analyse
      doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
      doc.text(evalTxt || "—", xAnaly, ty, { width: wAnaly, align: "left" });

      ty += rh;
    });

    // --- Filet inférieur (0,8 pt) ---
    doc.strokeColor(NAVY).lineWidth(0.8);
    doc.moveTo(MARG, ty).lineTo(MARG + wNum + wQuest + wScore + wAnaly, ty).stroke();
    doc.y = ty + 10;
  }

  // ---------- Section 4 : Points forts ----------
  ensureSpace(doc, 40, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("4. Points forts identifiés", MARG, doc.y);
  doc.moveDown(0.25);
  const strengths = report.bilan?.pointsForts?.length
    ? report.bilan.pointsForts
    : ["Aucun point fort détecté pour l'instant."];
  strengths.forEach((s, i) => {
    ensureSpace(doc, 16, ctx);
    doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(`•  ${esc(s)}`, MARG, doc.y, { width: CONTENT_W, lineHeight: LINE_H, indent: 10, align: "justify" });
    doc.moveDown(0.2);
  });

  // ---------- Section 5 : Axes à travailler ----------
  ensureSpace(doc, 40, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("5. Axes à travailler", MARG, doc.y);
  doc.moveDown(0.25);
  const axes = report.bilan?.axesAmelioration?.length
    ? report.bilan.axesAmelioration
    : ["Aucun axe récurrent détecté pour l'instant."];
  axes.forEach((s, i) => {
    ensureSpace(doc, 16, ctx);
    doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(`•  ${esc(s)}`, MARG, doc.y, { width: CONTENT_W, lineHeight: LINE_H, indent: 10, align: "justify" });
    doc.moveDown(0.2);
  });

  // ---------- Section 6 : Plan d'action et recommandations ----------
  ensureSpace(doc, 40, ctx);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(NAVY);
  doc.text("6. Plan d'action et recommandations", MARG, doc.y);
  doc.moveDown(0.25);
  const recos = report.bilan?.recommandations?.length
    ? report.bilan.recommandations
    : ["Aucune recommandation spécifique pour l'instant."];
  recos.forEach((s, i) => {
    ensureSpace(doc, 18, ctx);
    doc.font("Helvetica-Bold").fontSize(BODY_SIZE).fillColor(NAVY);
    doc.text(`${i + 1}.`, MARG, doc.y, { width: 20, align: "left" });
    doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);
    doc.text(esc(s), MARG + 20, doc.y, { width: CONTENT_W - 20, lineHeight: LINE_H, align: "justify" });
    doc.moveDown(0.25);
  });

  // ---------- Pied de page final ----------
  drawFooter(doc, ctx.pageNum, ctx.totalPages);
}
