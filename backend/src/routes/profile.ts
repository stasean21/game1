import { Router } from "express";
import { prisma } from "../db";
import { authMiddleware } from "../middleware/authMiddleware";
import { QuestionSetRepository } from "../repositories/QuestionSetRepository";

// ── Router ───────────────────────────────────────────────────────────────────
//
// Этап 16: статистика для личного кабинета (количество игр/наборов, последние игры).
// Game не хранит ownerId напрямую — принадлежность определяется через
// Game.questionSetId → QuestionSet.ownerId.

export const profileRouter = Router();

const questionSetRepository = new QuestionSetRepository(prisma);

profileRouter.use("/profile", authMiddleware);

profileRouter.get("/profile/stats", async (req, res) => {
  try {
    const sets = await questionSetRepository.findByOwner(req.userId!);
    const setIds = sets.map((s) => s.id);

    const publishedCount = sets.filter((s) => s.isPublic).length;
    const totalForks = sets.reduce((sum, s) => sum + s.forkCount, 0);
    const totalPlays = sets.reduce((sum, s) => sum + s.playCount, 0);

    if (setIds.length === 0) {
      return res.json({ setsCount: 0, gamesCount: 0, recentGames: [], publishedCount, totalForks, totalPlays });
    }

    const games = await prisma.game.findMany({
      where: { questionSetId: { in: setIds } },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    const gamesCount = await prisma.game.count({
      where: { questionSetId: { in: setIds } },
    });

    const setTitleById = new Map(sets.map((s) => [s.id, s.title]));

    return res.json({
      setsCount: sets.length,
      gamesCount,
      recentGames: games.map((g) => ({
        id: g.id,
        status: g.status,
        questionSetTitle: g.questionSetId ? setTitleById.get(g.questionSetId) ?? null : null,
        createdAt: Number(g.createdAt),
      })),
      publishedCount,
      totalForks,
      totalPlays,
    });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});
