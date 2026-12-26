import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import type { Game } from "./types";
import { GameRepository } from "./repositories/GameRepository";

// Адаптер над GameRepository.
// Публичный API (getGame/setGame/deleteGame/getAllGames) сохранён.
// Методы стали async — gameEngine.ts и index.ts добавляют await.

const repo = new GameRepository(prisma);

export const store = {

  async createGame(game: Game): Promise<void> {
    await repo.create(game);
  },

  async getGame(id: string): Promise<Game | undefined> {
    const game = await repo.findById(id);
    return game ?? undefined;
  },

  // Upsert: пробуем update; если записи нет (P2025) — create.
  async setGame(game: Game): Promise<void> {
    try {
      await repo.update(game);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2025"
      ) {
        await repo.create(game);
      } else {
        throw e;
      }
    }
  },

  async deleteGame(id: string): Promise<void> {
    await repo.delete(id);
  },

  async getAllGames(): Promise<Game[]> {
    return repo.findAll();
  },
};
