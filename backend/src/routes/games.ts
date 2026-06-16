import { Router } from "express";
import { prisma } from "../db";
import { store } from "../store";
import { createGame } from "../gameEngine";
import { QuestionSetRepository } from "../repositories/QuestionSetRepository";
import { QuestionSetConverter } from "../services/QuestionSetConverter";
import { authMiddleware } from "../middleware/authMiddleware";

// ── Router ───────────────────────────────────────────────────────────────────
//
// Этап 16: создание игровой сессии из набора вопросов (QuestionSet).

export const gamesRouter = Router();

const questionSetRepository = new QuestionSetRepository(prisma);
const questionSetConverter = new QuestionSetConverter(prisma);

// POST /api/games/create-from-set — создать игру из набора текущего пользователя
gamesRouter.post("/games/create-from-set", authMiddleware, async (req, res) => {
  try {
    const { questionSetId } = req.body as { questionSetId?: string };
    if (typeof questionSetId !== "string" || !questionSetId) {
      return res.status(400).json({ error: "Укажите questionSetId" });
    }

    const set = await questionSetRepository.findById(questionSetId);
    if (!set || set.ownerId !== req.userId) {
      return res.status(404).json({ error: "Набор не найден" });
    }

    const allThemes = await questionSetConverter.createGameContent(questionSetId);
    if (!allThemes) return res.status(404).json({ error: "Набор не найден" });

    const game = await createGame(allThemes, questionSetId);
    await questionSetRepository.incrementPlayCount(questionSetId);
    return res.status(201).json({ gameId: game.id, hostToken: game.hostToken });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/games/:gameId/source-set — набор, из которого создана игра (для HostPage)
gamesRouter.get("/games/:gameId/source-set", async (req, res) => {
  try {
    const game = await store.getGame(req.params.gameId);
    if (!game) return res.status(404).json({ error: "Игра не найдена" });

    if (!game.questionSetId) return res.json({ questionSet: null });

    const set = await questionSetRepository.findById(game.questionSetId);
    if (!set) return res.json({ questionSet: null });

    return res.json({
      questionSet: {
        id: set.id,
        title: set.title,
        themesCount: set.themes.length,
        questionsCount: set.themes.reduce((sum, t) => sum + t.questions.length, 0),
      },
    });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});
