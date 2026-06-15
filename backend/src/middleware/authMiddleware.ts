import type { Request, Response, NextFunction } from "express";
import { AuthService } from "../services/AuthService";
import { prisma } from "../db";

// ── authMiddleware ───────────────────────────────────────────────────────────
//
// Проверяет заголовок Authorization: Bearer <token>.
// При успехе устанавливает req.userId = userId из токена.
// При ошибке — 401.

const authService = new AuthService(prisma);

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Требуется авторизация" });
  }

  const token = header.slice("Bearer ".length);
  const userId = authService.verifyToken(token);
  if (!userId) {
    return res.status(401).json({ error: "Неверный или просроченный токен" });
  }

  req.userId = userId;
  return next();
}
