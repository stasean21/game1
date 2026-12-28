import { sections } from "./content";
import { chapters } from "./development";

// Исходные группы остаются доступны через поиск.
const chapterById: Record<string, number> = {
  base: 1,
  lobby: 3,
  editor: 4,
  round: 5,
  buzz: 8,
  score: 5,
  media: 13,
  data: 15,
  future: 17,
  progress: 17,
};
const overrides: Record<string, [number, string, string]> = {
  "Файлы в редакторе ведущего": [4, "0.8", ""],
  "Макет центра разработки": [17, "0.2", ""],
  "Макет Apple Light": [16, "0.3", ""],
  "Студия ведущего": [6, "0.8", ""],
  "Табло для зрителей": [7, "0.8", ""],
  "Вход и пульт команды": [8, "0.8", ""],
  "Проверки версии 0.4": [15, "0.4", ""],
  "Карта проекта": [17, "", ""],
  "Связь и повторный вход": [3, "0.4", "Высокий"],
  "Регистрация команды": [3, "0.4", ""],
  "Текст, ответ и стоимость": [4, "0.4", "Высокий"],
  "Прокси и проверка связи": [15, "0.4", "Высокий"],
  "Готовность к старту": [4, "0.4", "Высокий"],
  "Медиа на общем экране": [13, "0.8", "Высокий"],
  "Права ведущего и скрытые ответы": [15, "0.4", "Критический"],
  "Проверка спорных нажатий": [15, "0.4", "Критический"],
  "Полный сценарий в автотестах": [15, "0.4", "Высокий"],
  "Библиотека наборов": [4, "0.7", ""],
  "Кот в мешке и аукцион": [5, "0.9", ""],
  "Статистика партии": [10, "1.1", ""],
};
const original = sections.flatMap((s) =>
  s.items.map((item, index) => {
    const [chapter, version, priority] = overrides[item.title] ?? [chapterById[s.id], "", ""];
    return {
      ...item,
      chapter,
      version,
      priority,
      id: s.id.toUpperCase() + "-" + (index + 1),
      legacy: s.title,
    };
  }),
);
const additions = chapters.flatMap((c, i) =>
  c.tasks.map(([title, detail, next, priority, version, completedSource, partial], j) => ({
    chapter: i + 1,
    id: "R" + (i + 1) + "-" + (j + 1),
    version: version ?? c.version,
    title,
    detail,
    next,
    priority: priority ?? "",
    intro: c.goal,
    status: partial ? "Частично" : completedSource ? "Готово" : "В планах",
    source: completedSource ?? "",
    legacy: "",
  })),
);
export const entries = [...original, ...additions].map((a) => ({
  ...a,
  section: chapters[a.chapter - 1].title,
}));
export type Entry = (typeof entries)[number];
export const statuses = ["Готово", "Частично", "В планах"];
export const totals = (items: Entry[]) => statuses.map((s) => items.filter((a) => a.status === s).length);
