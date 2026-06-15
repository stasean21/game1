import { Router } from "express";
import { prisma } from "../db";
import { QuestionSetRepository } from "../repositories/QuestionSetRepository";
import { authMiddleware } from "../middleware/authMiddleware";

// ── Router ───────────────────────────────────────────────────────────────────
//
// Этап 17: публичная библиотека наборов вопросов.
// Пользователи могут публиковать свои наборы (isPublic), просматривать чужие
// опубликованные наборы и копировать их себе (fork).

export const libraryRouter = Router();

const repo = new QuestionSetRepository(prisma);

// GET /api/library — публичные наборы (isPublic = true)
libraryRouter.get("/library", async (_req, res) => {
  try {
    const items = await repo.findPublic();
    return res.json(items);
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/library/:id — полный публичный набор
libraryRouter.get("/library/:id", async (req, res) => {
  try {
    const set = await repo.findPublicById(req.params.id);
    if (!set) return res.status(404).json({ error: "Набор не найден" });
    return res.json(set);
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/library/:id/fork — скопировать публичный набор себе
libraryRouter.post("/library/:id/fork", authMiddleware, async (req, res) => {
  try {
    const source = await repo.findPublicById(req.params.id);
    if (!source) return res.status(404).json({ error: "Набор не найден" });

    const copy = await repo.fork(req.params.id, req.userId!);
    return res.status(201).json({ questionSetId: copy.id });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});
