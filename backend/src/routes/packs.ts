import { Router, type RequestHandler } from "express";
import { randomUUID, randomInt } from "node:crypto";
import { access } from "node:fs/promises";
import type { QuestionPack } from "@prisma/client";
import { prisma } from "../db";
import type { QuestionMedia, Theme } from "../types";
import { createGame } from "../gameEngine";
import { uploadRouter } from "./upload";
const types = [
  "Обычный",
  "Аукцион",
  "Кот в мешке",
  "На скорость",
  "Блиц",
  "Суперблиц",
  "Ва-банк",
  "Двойная стоимость",
  "Секретный вопрос",
  "Ответ с вариантами",
  "Правда или ложь",
  "Числовой ответ",
  "Письменный ответ",
  "Вопрос для всех",
  "Вопрос капитану",
  "Найди ошибку",
  "Расставь по порядку",
  "Установи соответствие",
  "Угадай изображение",
  "Угадай мелодию",
  "Угадай фильм",
  "Постепенное открытие",
  "Вопрос с подсказками",
  "Финальная ставка",
];
import { checkExtras, extras, modes } from "../gameValidation";
type Item = import("../types").Extras & {
  text: string;
  answer: string;
  price: number;
  type: string;
  media?: QuestionMedia;
};
type Topic = { name: string; items: Item[] };
const formats = {
  image: /^\/uploads\/\d+_[a-f0-9]{8}\.(jpg|png|webp)$/,
  audio: /^\/uploads\/\d+_[a-f0-9]{8}\.(mp3|wav|ogg|m4a)$/,
  video: /^\/uploads\/\d+_[a-f0-9]{8}\.(mp4|webm)$/,
};
function validTitle(title: unknown): title is string {
  return (
    typeof title === "string" && !!title.trim() && title.trim().length <= 40
  );
}
function validate(topics: Topic[], launch = false) {
  if (!Array.isArray(topics) || ![15,20].includes(topics.length)) return "Нужно 20 тем или 15 для старого пакета";
  let sum = 0;
  for (const [i, t] of topics.entries()) {
    if (
      typeof t?.name !== "string" ||
      t.name.length > 40 ||
      !Array.isArray(t.items) ||
      t.items.length !== 5
    )
      return "Проверьте тему №" + (i + 1);
    const prices = new Set();
    for (const [j, q] of t.items.entries()) {
      const at = "Тема " + (i + 1) + ", вопрос " + (j + 1) + ". ";
      if (
        typeof q?.text !== "string" ||
        typeof q.answer !== "string" ||
        q.text.length > 500 ||
        q.answer.length > 240
      )
        return at + "Проверьте текст и ответ";
      if (!types.includes(q.type)) return at + "Неизвестный тип";
      if (!Number.isSafeInteger(q.price) || q.price < 100 || q.price % 100)
        return at + "Цена должна быть кратна 100";
      if(topics.length===20 && q.price!==(j+1)*100) return at+"Базовая цена должна соответствовать номеру вопроса";
      if (prices.has(q.price)) return at + "Такая цена уже есть в теме";
      prices.add(q.price);
      const extraError = checkExtras(q, launch && q.type === "Блиц");
      if (extraError) return at + extraError;
      sum += q.price * (q.type === "Блиц" ? 3 : 1);
      if (q.media !== undefined) {
        const m = q.media;
        if (
          !m ||
          typeof m.url !== "string" ||
          typeof m.type !== "string" ||
          !Object.prototype.hasOwnProperty.call(formats, m.type) ||
          !formats[m.type].test(m.url)
        )
          return at + "Неверное вложение";
      }
      if (launch && (!t.name.trim() || !q.text.trim() || !q.answer.trim()))
        return at + "Заполните тему, вопрос и ответ";
      if (launch && !modes.has(q.type))
        return at + "Тип пока доступен только в черновике";
    }
  }
  if (sum > 2147483647) return "Сумма цен превышает предел счёта";
}
function serialize(topics: Topic[]) {
  return JSON.stringify(
    topics.map((t) => ({
      name: t.name.trim(),
      items: t.items.map(({ text, answer, price, type, media, ...other }) => ({
        ...extras(other),
        text: text.trim(),
        answer: answer.trim(),
        price,
        type,
        media: media && { type: media.type, url: media.url },
      })),
    })),
  );
}
function snapshot(topics: Topic[]): Theme[] {
  return topics.map((t) => {
    const id = randomUUID();
    return {
      id,
      title: t.name,
      questions: t.items.map((q) => ({
        id: randomUUID(),
        themeId: id,
        price: q.price,
        text: q.text,
        answer: q.answer,
        type: modes.get(q.type)!,
        ...extras(q),
        status: "AVAILABLE",
        media: q.media,
        mediaType: q.media?.type,
        mediaUrl: q.media?.url,
      })),
    };
  });
}
const usage = {
  games: {
    select: { id: true, title: true, status: true },
    orderBy: { createdAt: "desc" as const },
  },
};
function present({ topicsJson, ownerId, ...rest }: QuestionPack) {
  return { ...rest, topics: JSON.parse(topicsJson) };
}
export const packs = Router();
const action =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
packs.get(
  "/",
  action(async (_req, res) => {
    const rows = await prisma.questionPack.findMany({
      where: { ownerId: res.locals.owner.id },
      include: usage,
      orderBy: { updatedAt: "desc" },
    });
    res.json({ types, packs: rows.map(present) });
  }),
);
packs.post("/preview", (req, res) => {
  const { title, topics } = req.body ?? {};
  if (!validTitle(title))
    return res.status(400).json({ error: "Проверьте название пакета" });
  const error = validate(topics);
  if (error) return res.status(400).json({ error });
  res.json({ title: title.trim(), topics: JSON.parse(serialize(topics)) });
});
packs.post(
  "/",
  action(async (req, res) => {
    const { title, topics } = req.body ?? {};
    if (!validTitle(title))
      return res.status(400).json({ error: "Введите название до 40 символов" });
    const error = validate(topics);
    if (error) return res.status(400).json({ error });
    const pack = await prisma.questionPack.create({
      data: {
        ownerId: res.locals.owner.id,
        title: title.trim(),
        cover: randomInt(6),
        topicsJson: serialize(topics),
      },
      include: usage,
    });
    res.status(201).json(present(pack));
  }),
);
packs.use(
  "/:id",
  action(async (req, res, next) => {
    const pack = await prisma.questionPack.findFirst({
      where: { id: req.params.id, ownerId: res.locals.owner.id },
    });
    if (!pack) return res.status(404).json({ error: "Пакет недоступен" });
    res.locals.pack = pack;
    next();
  }),
);
packs.use("/:id", uploadRouter);
const conflict = {
  error:
    "Пакет изменён в другой вкладке. Обновите страницу перед продолжением.",
};
packs.put(
  "/:id",
  action(async (req, res) => {
    const { title, topics, revision, favorite } = req.body ?? {};
    const pack: QuestionPack = res.locals.pack;
    if (revision !== pack.revision) return res.status(409).json(conflict);
    if (!validTitle(title) || typeof favorite !== "boolean")
      return res
        .status(400)
        .json({ error: "Проверьте название и настройки пакета" });
    const error = validate(topics);
    if (error) return res.status(400).json({ error });
    const result = await prisma.questionPack.updateMany({
      where: { id: pack.id, ownerId: pack.ownerId, revision },
      data: {
        title: title.trim(),
        topicsJson: serialize(topics),
        favorite,
        revision: { increment: 1 },
      },
    });
    if (!result.count) return res.status(409).json(conflict);
    const saved = await prisma.questionPack.findUniqueOrThrow({
      where: { id: pack.id },
      include: usage,
    });
    res.json(present(saved));
  }),
);
packs.post(
  "/:id/games",
  action(async (req, res) => {
    const pack: QuestionPack = res.locals.pack;
    const { title, revision } = req.body ?? {};
    if (revision !== pack.revision) return res.status(409).json(conflict);
    if (!validTitle(title))
      return res
        .status(400)
        .json({ error: "Введите название игры до 40 символов" });
    const topics: Topic[] = JSON.parse(pack.topicsJson);
    const error = validate(topics, true);
    if (error) return res.status(400).json({ error });
    for (const topic of topics)
      for (const q of topic.items)
        if (q.media) {
          try {
            await access("." + q.media.url);
          } catch {
            return res.status(400).json({
              error: "Вложение недоступно · " + topic.name + " · " + q.price,
            });
          }
        }
    const game = await createGame(
      title.trim(),
      snapshot(topics),
      pack.ownerId,
      pack.id,
    );
    res.status(201).json({ id: game.id });
  }),
);
