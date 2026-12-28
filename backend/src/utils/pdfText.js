import pdfjsPkg from "pdfjs-dist/legacy/build/pdf.js";

const { getDocument } = pdfjsPkg;

/**
 * Extract PDF text via pdfjs-dist (legacy Node build), with retries on a
 * fresh copy of the bytes.
 *
 * Why not pdf-parse? During Day 4 testing its bundled pdfjs build
 * intermittently threw "bad XRef entry" on valid PDFs and occasionally
 * returned a previous document's text (cross-request contamination).
 * Direct pdfjs-dist use (fresh Uint8Array per call + doc.destroy()) was
 * stable across repeated alternating valid/blank parses. Retries remain as
 * a belt-and-braces guard; genuinely unreadable/text-less PDFs fail every
 * attempt and surface as a 422.
 */
export async function extractPdfText(buffer, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    let doc = null;
    try {
      const data = new Uint8Array(Buffer.from(buffer));
      doc = await getDocument({ data, useSystemFonts: true, disableWorker: true }).promise;
      let text = "";
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        for (const item of content.items) {
          text += item.str;
          text += item.hasEOL ? "\n" : " ";
        }
        text += "\n";
        page.cleanup();
      }
      const trimmed = text.trim();
      if (trimmed) return { text: trimmed, numpages: doc.numPages };
      lastError = new Error("PDF contains no extractable text");
    } catch (err) {
      lastError = err;
    } finally {
      if (doc) { try { await doc.destroy(); } catch { /* already closed */ } }
    }
  }
  throw lastError;
}
