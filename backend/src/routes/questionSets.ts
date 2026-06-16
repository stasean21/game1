import { Router } from "express";
import { prisma } from "../db";
import { QuestionSetRepository, type QuestionSetInput } from "../repositories/QuestionSetRepository";
import { authMiddleware } from "../middleware/authMiddleware";

// ── Router ───────────────────────────────────────────────────────────────────
//
// CRUD для библиотеки наборов вопросов (QuestionSet → ThemeTemplate → QuestionTemplate).
// Не связано с игровыми сессиями (Game) — отдельный контент.
//
// Этап 15: каждый набор принадлежит пользователю (ownerId).
// Все маршруты защищены authMiddleware — пользователь видит/редактирует/удаляет
// только свои наборы.

export const questionSetsRouter = Router();

const repo = new QuestionSetRepository(prisma);

const VALID_MEDIA_TYPES = new Set(["image", "audio", "video"]);

function validateInput(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return "Некорректные данные";
  const { title, themes } = body as Record<string, unknown>;

  if (typeof title !== "string" || !title.trim()) return "Укажите название набора";
  if (!Array.isArray(themes)) return "themes должен быть массивом";

  const { isPublic } = body as Record<string, unknown>;
  if (isPublic !== undefined && typeof isPublic !== "boolean")
    return "isPublic должен быть булевым значением";

  for (const theme of themes as Record<string, unknown>[]) {
    if (typeof theme.title !== "string" || !theme.title.trim())
      return "У каждой темы должно быть название";
    if (!Array.isArray(theme.questions)) return "questions должен быть массивом";

    for (const q of theme.questions as Record<string, unknown>[]) {
      if (typeof q.text !== "string") return "У вопроса должно быть поле text";
      if (typeof q.answer !== "string") return "У вопроса должно быть поле answer";
      if (typeof q.price !== "number") return "У вопроса должно быть числовое поле price";
      if (q.mediaType !== undefined && q.mediaType !== null && !VALID_MEDIA_TYPES.has(q.mediaType as string))
        return "Некорректный mediaType. Допустимо: image, audio, video";
    }
  }

  return null;
}

questionSetsRouter.use("/question-sets", authMiddleware);

// GET /api/question-sets — только наборы текущего пользователя
questionSetsRouter.get("/question-sets", async (req, res) => {
  try {
    const sets = await repo.findByOwner(req.userId!);
    res.json(
      sets.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        themesCount: s.themes.length,
        questionsCount: s.themes.reduce((sum, t) => sum + t.questions.length, 0),
      }))
    );
  } catch {
    res.status(500).json({ error: "Failed to load question sets" });
  }
});

// GET /api/question-sets/:id
questionSetsRouter.get("/question-sets/:id", async (req, res) => {
  try {
    const set = await repo.findById(req.params.id);
    if (!set || set.ownerId !== req.userId) return res.status(404).json({ error: "Набор не найден" });
    return res.json(set);
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/question-sets
questionSetsRouter.post("/question-sets", async (req, res) => {
  try {
    const validationError = validateInput(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    const created = await repo.create(req.userId!, req.body as QuestionSetInput);
    return res.status(201).json(created);
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/question-sets/:id
questionSetsRouter.put("/question-sets/:id", async (req, res) => {
  try {
    const validationError = validateInput(req.body);
    if (validationError) return res.status(400).json({ error: validationError });

    const existing = await repo.findById(req.params.id);
    if (!existing || existing.ownerId !== req.userId) return res.status(404).json({ error: "Набор не найден" });

    const updated = await repo.update(req.params.id, req.body as QuestionSetInput);
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/question-sets/:id
questionSetsRouter.delete("/question-sets/:id", async (req, res) => {
  try {
    const existing = await repo.findById(req.params.id);
    if (!existing || existing.ownerId !== req.userId) return res.status(404).json({ error: "Набор не найден" });

    await repo.delete(req.params.id);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});
