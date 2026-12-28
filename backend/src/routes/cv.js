import { Router } from "express";
import { uploadCv, MAX_CV_SIZE_BYTES } from "../middleware/uploadCv.js";
import { HttpError } from "../utils/httpError.js";
import { extractPdfText } from "../utils/pdfText.js";

export const cvRouter = Router();

// POST /api/cv/text  { text, fileName? } — saisie directe du CV en texte
// (alternative au PDF). Même forme de réponse que l'upload PDF.
// Le contenu n'est jamais journalisé.
cvRouter.post("/text", (req, res, next) => {
  try {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (text.length < 100) {
      throw new HttpError(400, "Le texte du CV est trop court (100 caractères minimum). Collez le contenu complet de votre CV.");
    }
    if (text.length > 200_000) {
      throw new HttpError(413, "Le texte du CV est trop volumineux (200 000 caractères maximum).");
    }
    const fileName = typeof req.body?.fileName === "string" && req.body.fileName.trim()
      ? req.body.fileName.trim().slice(0, 120)
      : "CV saisi en texte";
    res.json({
      fileName,
      sizeBytes: Buffer.byteLength(text, "utf8"),
      maxSizeBytes: MAX_CV_SIZE_BYTES,
      pages: 1,
      source: "text",
      characterCount: text.length,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      text,
    });
  } catch (err) { next(err); }
});

// POST /api/cv/upload  (multipart/form-data, field: "cv")
cvRouter.post("/upload", (req, res, next) => {
  uploadCv(req, res, async (uploadErr) => {
    if (uploadErr) return next(uploadErr);
    try {
      const file = req.file;
      if (!file) {
        throw new HttpError(400, 'No file received. Send a PDF in the "cv" form field.');
      }
      // Magic-byte check: real PDFs start with "%PDF-"
      const header = file.buffer.subarray(0, 5).toString("utf8");
      if (!header.startsWith("%PDF-")) {
        throw new HttpError(400, "The file is not a valid PDF (invalid header).");
      }

      let parsed;
      try {
        parsed = await extractPdfText(file.buffer);
      } catch {
        throw new HttpError(422, "No extractable text found in this PDF. It may be corrupted or scanned-image only (no embedded text). If it is a scanned image, please upload a text-based PDF.");
      }
      const text = parsed.text;

      res.json({
        fileName: file.originalname,
        sizeBytes: file.size,
        maxSizeBytes: MAX_CV_SIZE_BYTES,
        pages: parsed.numpages,
        characterCount: text.length,
        wordCount: text.split(/\s+/).filter(Boolean).length,
        text,
      });
    } catch (err) {
      next(err);
    }
  });
});
