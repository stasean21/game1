import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { randomBytes } from "crypto";

// ── Константы ─────────────────────────────────────────────────────────────────

const uploadsDir = path.join(process.cwd(), "uploads");

// MIME → mediaType
const MIME_MAP: Record<string, "image" | "audio" | "video"> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "video/mp4": "video",
  "video/webm": "video",
  "audio/x-wav": "audio",
  "audio/ogg": "audio",
  "audio/mp4": "audio",
};

// Максимальный размер по типу
const SIZE_LIMITS: Record<"image" | "audio" | "video", number> = {
  image: 10 * 1024 * 1024,   //  10 MB
  audio: 20 * 1024 * 1024,   //  20 MB
  video: 100 * 1024 * 1024,  // 100 MB
};

// ── Multer конфигурация ───────────────────────────────────────────────────────

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const extensions: Record<string, string> = {
      "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
      "audio/mpeg": ".mp3", "audio/wav": ".wav", "video/mp4": ".mp4",
      "audio/x-wav": ".wav", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "video/webm": ".webm",
    };
    const ext = extensions[file.mimetype];
    cb(null, `${Date.now()}_${randomBytes(4).toString("hex")}${ext}`);
  },
});

const upload = multer({
  storage,
  // Глобальный лимит 100 MB; пер-тип проверяется после загрузки
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (MIME_MAP[file.mimetype]) {
      cb(null, true);
    } else {
      // Передаём ошибку — multer вернёт её в next()
      cb(new Error(`Unsupported file type: ${file.mimetype}. Allowed: jpg, png, webp, mp3, wav, ogg, m4a, mp4, webm`));
    }
  },
});

// ── Router ───────────────────────────────────────────────────────────────────

export const uploadRouter = Router();

// POST /api/games/:gameId/upload
// Content-Type: multipart/form-data; field name: "file"
// Ответ: { mediaType, mediaUrl }
uploadRouter.post(
  "/upload",
  // Шаг 1: запустить multer, перехватить ошибки до следующего хендлера
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({ error: "File too large (global 100 MB limit)" });
        }
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof Error) {
        return res.status(400).json({ error: err.message });
      }
      return next();
    });
  },
  // Шаг 2: проверить per-type размер и вернуть результат
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file provided (field name: file)" });
    }

    const mediaType = MIME_MAP[req.file.mimetype];
    if (req.file.size === 0) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: "Файл пуст" });
    }
    if (!mediaType) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: "Unsupported MIME type" });
    }

    const maxBytes = SIZE_LIMITS[mediaType];
    if (req.file.size > maxBytes) {
      fs.unlink(req.file.path, () => {});
      return res.status(413).json({
        error: `File too large for ${mediaType}. Max: ${maxBytes / 1024 / 1024} MB`,
      });
    }

    return res.status(201).json({
      mediaType,
      mediaUrl: `/uploads/${req.file.filename}`,
    });
  }
);
