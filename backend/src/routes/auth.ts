import { Router } from "express";
import { prisma } from "../db";
import { AuthService } from "../services/AuthService";
import { authMiddleware } from "../middleware/authMiddleware";

export const authRouter = Router();

const authService = new AuthService(prisma);

// POST /api/auth/register
authRouter.post("/auth/register", async (req, res) => {
  const { email, password, displayName } = req.body as {
    email?: string;
    password?: string;
    displayName?: string;
  };

  if (typeof email !== "string" || typeof password !== "string" || typeof displayName !== "string") {
    return res.status(400).json({ error: "Укажите email, password и displayName" });
  }

  const result = await authService.register(email, password, displayName);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  return res.status(201).json({ token: result.token, user: result.user });
});

// POST /api/auth/login
authRouter.post("/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Укажите email и password" });
  }

  const result = await authService.login(email, password);
  if (!result.ok) {
    return res.status(401).json({ error: result.error });
  }
  return res.json({ token: result.token, user: result.user });
});

// GET /api/auth/me
authRouter.get("/auth/me", authMiddleware, async (req, res) => {
  const user = await authService.getUserById(req.userId!);
  if (!user) return res.status(404).json({ error: "Пользователь не найден" });
  return res.json({ user });
});
