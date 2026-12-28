import { createHash } from "node:crypto";
import type { Game, Theme } from "./types";

export const modes = new Map<string,import("./types").QuestionType>([
  ["Обычный","NORMAL"],["Аукцион","AUCTION"],["Кот в мешке","BAG"],["Блиц","BLITZ"],["Ва-банк","BANK"]
]);
export function extras(q: import("./types").Extras) {
  const {difficulty,aliases,hint,explanation,text2,answer2,text3,answer3}=q;
  return {difficulty,aliases,hint,explanation,text2,answer2,text3,answer3};
}
export function checkExtras(q: import("./types").Extras, blitz:boolean) {
  for (const [k,v] of Object.entries(extras(q))) {
    if (v !== undefined && (typeof v !== "string" || v.length > (k.startsWith("answer") ? 240 : 500))) return "Проверьте дополнительные поля";
  }
  if (q.difficulty && !["Лёгкая","Средняя","Сложная"].includes(q.difficulty)) return "Неизвестная сложность";
  if (blitz && ![q.text2,q.text3,q.answer2,q.answer3].every(nonempty)) return "Заполните все три вопроса блица и ответы";
}
const MAX_SCORE = 2 ** 31 - 1; // Prisma Int

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// Меняется только при изменении набора, а не при подключении команды.
// Поддерживаем старые записи, где медиа хранилось только в плоских полях.
export function editorRevision(themes: Theme[], title = ""): string {
  const serialized = JSON.stringify([title, themes], (_key, value) => {
    if (value?.mediaType && value.mediaUrl && !value.media) {
      return { ...value, media: { type: value.mediaType, url: value.mediaUrl } };
    }
    return value;
  });
  return createHash("sha256").update(serialized).digest("hex");
}

// Неполные наборы разрешено сохранять. Размер поля проверяется при старте.
export function validateEditorThemes(themes: unknown, draft = false): string | null {
  if (!Array.isArray(themes) || !themes.length) return "Добавьте хотя бы одну тему";
  const validText = (value: unknown) => draft ? typeof value === "string" : nonempty(value);
  const themeIds = new Set<string>();
  const questionIds = new Set<string>();
  for (const [i, theme] of themes.entries()) {
    if (!nonempty(theme?.id) || themeIds.has(theme.id)) return `Тема №${i + 1}: нужен уникальный ID`;
    themeIds.add(theme.id);
    if (!validText(theme.title)) return `Тема №${i + 1}: укажите название`;
    if (!Array.isArray(theme.questions) || !theme.questions.length) return `В теме «${theme.title}» нет вопросов`;
    const prices = new Set<number>();
    for (const [j, q] of theme.questions.entries()) {
      const field = `Тема «${theme.title}», вопрос №${j + 1}`;
      if (!nonempty(q?.id) || questionIds.has(q.id)) return `${field}: нужен уникальный ID`;
      questionIds.add(q.id);
      if (q.themeId !== theme.id) return `${field}: неверная привязка к теме`;
      if (!validText(q.text)) return `${field}: укажите текст`;
      if (!validText(q.answer)) return `${field}: укажите ответ`;
      const extraError=checkExtras(q,!draft && q.type==="BLITZ");
      if(extraError) return field + ". " + extraError;
      if (q.status !== "AVAILABLE") return `${field}: вопрос должен быть доступен`;
      if (!Number.isSafeInteger(q.price) || q.price <= 0 || q.price > MAX_SCORE) {
        return `${field}: укажите целую цену от 1 до ${MAX_SCORE}`;
      }
      if (prices.has(q.price)) return `${field}: цена ${q.price} уже есть в теме`;
      prices.add(q.price);
    }
  }
  return null;
}

export function validateStart(game: Game, revision?: string): string | null {
  const { allThemes, settings } = game;
  if (revision !== undefined && revision !== editorRevision(allThemes, game.title)) {
    return "Набор изменился. Обновите редактор перед стартом.";
  }
  const invalid = validateEditorThemes(allThemes);
  if (invalid) return invalid;
  const { roundsCount, themesPerRound, questionsPerTheme } = settings;
  const missing = roundsCount * themesPerRound - allThemes.length;
  if (missing > 0) return `Недостаточно тем. Нужно ${roundsCount * themesPerRound}, не хватает ${missing}.`;
  const incomplete = allThemes.find(t => t.questions.length !== questionsPerTheme);
  if (incomplete) return `В теме «${incomplete.title}» должно быть вопросов: ${questionsPerTheme}.`;
  // Запасные темы не участвуют одновременно. Проверяем самый дорогой
  // возможный набор, чтобы результат игры помещался в поле счёта.
  const possibleScore = allThemes
    .map(t => t.questions.reduce((total, q) => total + q.price * (q.type==="BLITZ" ? 3 : 1), 0))
    .sort((a, b) => b - a)
    .slice(0, roundsCount * themesPerRound)
    .reduce((total, price) => total + price, 0);
  if (possibleScore > MAX_SCORE) return "Суммарная стоимость игрового поля превышает предел счёта";
  return null;
}

export function validSelection(game: Game, ids: unknown): boolean {
  return Array.isArray(ids) && ids.length <= game.settings.themesPerRound &&
    new Set(ids).size === ids.length &&
    ids.every(id => !game.usedThemeIds.includes(id) && game.allThemes.some(t => t.id === id));
}

// Старые произвольные поля могли иметь 20 тем, но фиксированные цены во всех раундах.
export function isClassic(game: Game) {
  return game.allThemes.length === 20 && game.settings.roundPrices[2]?.[0] === 200;
}

export function classicGrid(themes: Theme[]) {
  return themes.length === 20 && themes.every(t => t.questions.length === 5 &&
    t.questions.every((q,i) => q.price === (i+1)*100));
}
