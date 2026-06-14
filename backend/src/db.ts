import { PrismaClient } from "@prisma/client";

// Singleton PrismaClient.
// Пока нигде не подключён — подготовлен для следующего этапа миграции.
export const prisma = new PrismaClient();
