import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { PrismaClient } from "@prisma/client";
import { AuthRepository, type UserData } from "../repositories/AuthRepository";

// ── Константы ─────────────────────────────────────────────────────────────────

const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret-change-me";
const JWT_EXPIRES_IN = "7d";
const BCRYPT_ROUNDS = 10;

export type PublicUser = {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
};

export type AuthResult =
  | { ok: true; token: string; user: PublicUser }
  | { ok: false; error: string };

type JwtPayload = { userId: string };

function toPublicUser(user: UserData): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
  };
}

// ── AuthService ───────────────────────────────────────────────────────────────

export class AuthService {
  private readonly authRepository: AuthRepository;

  constructor(prisma: PrismaClient) {
    this.authRepository = new AuthRepository(prisma);
  }

  async register(email: string, password: string, displayName: string): Promise<AuthResult> {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password || !displayName.trim()) {
      return { ok: false, error: "Заполните email, пароль и имя" };
    }
    if (password.length < 6) {
      return { ok: false, error: "Пароль должен быть не короче 6 символов" };
    }

    const existing = await this.authRepository.findByEmail(normalizedEmail);
    if (existing) {
      return { ok: false, error: "Пользователь с таким email уже существует" };
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await this.authRepository.createUser({
      email: normalizedEmail,
      passwordHash,
      displayName: displayName.trim(),
    });

    return { ok: true, token: this.signToken(user.id), user: toPublicUser(user) };
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.authRepository.findByEmail(normalizedEmail);
    if (!user) {
      return { ok: false, error: "Неверный email или пароль" };
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return { ok: false, error: "Неверный email или пароль" };
    }

    return { ok: true, token: this.signToken(user.id), user: toPublicUser(user) };
  }

  // Проверяет JWT и возвращает userId, либо null если токен невалиден/просрочен
  verifyToken(token: string): string | null {
    try {
      const payload = jwt.verify(token, JWT_SECRET) as JwtPayload;
      return payload.userId;
    } catch {
      return null;
    }
  }

  async getUserById(userId: string): Promise<PublicUser | null> {
    const user = await this.authRepository.findById(userId);
    return user ? toPublicUser(user) : null;
  }

  private signToken(userId: string): string {
    const payload: JwtPayload = { userId };
    return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  }
}
