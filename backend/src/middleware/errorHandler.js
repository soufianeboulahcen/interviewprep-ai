import { HttpError } from "../utils/httpError.js";

// Central error handler: always returns JSON { error, details? }
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = err.status || 500;
  let message = err.message || "Internal server error";
  let details = err.details;

  // Multer errors (file too large, wrong type, unexpected field)
  if (err.name === "MulterError") {
    status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "File is too large. Maximum size is 5 MB."
        : `Upload error: ${err.message}`;
  }
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    status = 400;
    message = "Invalid JSON in request body.";
  }
  // Jamais de contenu utilisateur (CV, réponses) dans les logs : statut + message uniquement.
  if (status >= 500) console.error(`[${status}] ${err.message}`);

  res.status(status).json({ error: message, ...(details ? { details } : {}) });
}

export function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}
