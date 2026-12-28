import { PrismaClient } from "@prisma/client";

// Интеграционные тесты запускают сервер на отдельной временной базе.
export const prisma = new PrismaClient(
  process.env.GAME_DATABASE_URL ? { datasourceUrl: process.env.GAME_DATABASE_URL } : undefined
);
