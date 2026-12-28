import multer from "multer";
import { HttpError } from "../utils/httpError.js";

export const MAX_CV_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

// Keep the file in memory: we only need its text, we never persist the CV to disk.
const storage = multer.memoryStorage();

function fileFilter(req, file, cb) {
  const isPdfMime = file.mimetype === "application/pdf";
  const isPdfName = /\.pdf$/i.test(file.originalname || "");
  if (isPdfMime && isPdfName) return cb(null, true);
  cb(new HttpError(400, "Only PDF files are accepted."));
}

export const uploadCv = multer({
  storage,
  limits: { fileSize: MAX_CV_SIZE_BYTES, files: 1 },
  fileFilter,
}).single("cv");
