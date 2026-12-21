import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import type { RequestHandler, Express } from "express";
import type { IncomingMessage } from "node:http";
import { prisma } from "./db";
import { Prisma } from "@prisma/client";

const lifetime = 7 * 24 * 60 * 60 * 1000;
const cookie = "quiz_session";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const derive = (text: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(
      text,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
export function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return (
      new URL(origin).host === req.headers.host &&
      req.headers["sec-fetch-site"] !== "cross-site"
    );
  } catch {
    return false;
  }
}
export function sessionId(req: IncomingMessage) {
  const token = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  return token ? hash(token) : "";
}
export async function account(req: IncomingMessage) {
  const id = sessionId(req);
  if (!id) return null;
  const session = await prisma.session.findUnique({
    where: { id },
    select: {
      expiresAt: true,
      organizer: { select: { id: true, email: true, name: true } },
    },
  });
  return session && session.expiresAt > BigInt(Date.now()) ? session : null;
}
export const requireAccount: RequestHandler = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try {
    const active = await account(req);
    if (!active)
      return res.status(401).json({ error: "Войдите в аккаунт организатора" });
    res.locals.owner = active.organizer;
    next();
  } catch (err) {
    next(err);
  }
};
const limits = new Map<string, { expires: number; count: number }>();
const throttle: RequestHandler = (req, res, next) => {
  const now = Date.now(),
    key = req.ip ?? "local";
  for (const [ip, item] of limits) if (item.expires <= now) limits.delete(ip);
  const item = limits.get(key) ?? { expires: now + 60000, count: 0 };
  limits.set(key, item);
  if (++item.count > 15)
    return res
      .status(429)
      .json({ error: "Слишком много попыток. Повторите через минуту" });
  next();
};
export function accounts(app: Express, disconnect: (id: string) => void) {
  app.get("/api/account", requireAccount, (_req, res) =>
    res.json(res.locals.owner),
  );
  app.post("/api/account/logout", async (req, res, next) => {
    try {
      const id = sessionId(req);
      await prisma.session.deleteMany({ where: { id } });
      if (id) disconnect(id);
      res.clearCookie(cookie, { path: "/" }).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });
  for (const mode of ["register", "login"]) {
    app.post("/api/account/" + mode, throttle, async (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const body = req.body ?? {};
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const password = body.password;
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        typeof password !== "string" ||
        password.length < 10 ||
        password.length > 256 ||
        (mode === "register" && (!name || name.length > 60))
      ) {
        return res
          .status(400)
          .json({
            error: "Проверьте почту, имя и пароль от 10 до 256 символов",
          });
      }
      try {
        let user;
        if (mode === "register") {
          const salt = randomBytes(16).toString("hex");
          const key = await derive(password, salt);
          user = await prisma.organizer.create({
            data: { email, name, password: salt + ":" + key.toString("hex") },
          });
        } else {
          user = await prisma.organizer.findUnique({ where: { email } });
          const [salt, saved] = user?.password.split(":") ?? ["unknown", ""];
          const key = await derive(password, salt);
          if (!user || !timingSafeEqual(key, Buffer.from(saved, "hex")))
            return res.status(401).json({ error: "Неверная почта или пароль" });
        }
        const token = randomBytes(32).toString("hex"),
          id = sessionId(req);
        await prisma.$transaction([
          prisma.session.deleteMany({
            where: { OR: [{ id }, { expiresAt: { lte: BigInt(Date.now()) } }] },
          }),
          prisma.session.create({
            data: {
              id: hash(token),
              organizerId: user.id,
              expiresAt: BigInt(Date.now() + lifetime),
            },
          }),
        ]);
        if (id) disconnect(id);
        res.cookie(cookie, token, {
          httpOnly: true,
          sameSite: "lax",
          secure: req.secure || process.env.COOKIE_SECURE === "true",
          maxAge: lifetime,
          path: "/",
        });
        res.json({ id: user.id, name: user.name, email: user.email });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        )
          return res
            .status(409)
            .json({ error: "Этот адрес уже зарегистрирован" });
        next(err);
      }
    });
  }
}
