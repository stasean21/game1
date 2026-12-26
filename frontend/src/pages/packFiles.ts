import type { Item, Pack } from "./Library";
import Papa from "papaparse";
export type FilePack = Pick<Pack, "topics" | "title">;
export const fields = {
  difficulty: "Сложность",
  aliases: "Допустимые ответы",
  hint: "Подсказка",
  explanation: "Пояснение",
  text2: "Вопрос 2",
  answer2: "Ответ 2",
  text3: "Вопрос 3",
  answer3: "Ответ 3",
};
const keys = Object.keys(fields) as (keyof typeof fields)[];
const headers = [
  "Пакет",
  "Раунд",
  "Номер темы",
  "Тема",
  "Номер вопроса",
  "Цена",
  "Тип",
  "Вопрос",
  "Ответ",
  ...Object.values(fields),
  "Тип медиа",
  "Медиа",
];
const classicHeaders = headers.filter((h) => h !== "Раунд" && h !== "Цена");
function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function exportPack({ title, topics }: FilePack, format: string) {
  const classic = topics.length === 20;
  const filename = title + "." + format;
  if (format === "json")
    return download(
      new Blob(
        [JSON.stringify({ version: classic ? 2 : 1, title, topics }, null, 2)],
        {
          type: "application/json",
        },
      ),
      filename,
    );
  const rows = [
    classic ? classicHeaders : headers,
    ...topics.flatMap((t, i) =>
      t.items.map((q, j) => [
        title,
        ...(classic ? [i + 1] : [Math.floor(i / 5) + 1, (i % 5) + 1]),
        t.name,
        j + 1,
        ...(classic ? [] : [q.price]),
        q.type,
        q.text,
        q.answer,
        ...keys.map((k) => q[k] ?? ""),
        q.media?.type ?? "",
        q.media?.url ?? "",
      ]),
    ),
  ];
  if (format === "csv") {
    const safe = rows.map((row) =>
      row.map((v) =>
        typeof v === "string" && /^[=+@'\-\t\r]/.test(v) ? "'" + v : v,
      ),
    );
    return download(
      new Blob(
        ["\uFEFF", Papa.unparse(safe, { delimiter: ";", quotes: true })],
        { type: "text/csv;charset=utf-8" },
      ),
      filename,
    );
  }
  const write = (await import("write-excel-file")).default;
  await write(
    rows.map((row, i) =>
      row.map((value) => ({
        value,
        fontWeight: i === 0 ? ("bold" as const) : undefined,
      })),
    ),
    {
      fileName: filename,
      stickyRowsCount: 1,
      columns: (classic ? classicHeaders : headers).map((h) => ({
        width: h === "Вопрос" ? 52 : 22,
      })),
    },
  );
}
export async function readPack(file: File): Promise<FilePack> {
  if (file.size > 5 * 1024 * 1024) throw Error("Файл больше 5 МБ");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "json") {
    const data = JSON.parse(await file.text());
    if (
      ![1, 2].includes(data?.version) ||
      !Array.isArray(data.topics) ||
      data.topics.length !== (data.version === 2 ? 20 : 15)
    )
      throw Error("Для JSON версии 2 нужно 20 тем, версии 1 — 15");
    return { title: data.title, topics: data.topics };
  }
  let rows: string[][];
  if (ext === "csv") {
    const result = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    if (result.errors.length)
      throw Error("Проверьте CSV, строка " + ((result.errors[0].row ?? 0) + 1));
    rows = result.data.map((row) =>
      row.map((v) => v.replace(/^'(?=[=+@'\-\t\r])/, "")),
    );
  } else if (ext === "xlsx") {
    const read = (await import("read-excel-file")).default;
    rows = (await read(file)).map((row) => row.map((v) => String(v ?? "")));
  } else throw Error("Выберите .xlsx, .csv или .json");
  const classic = rows[0]?.[1] === "Номер темы";
  const expected = classic ? classicHeaders : headers;
  if (
    !rows[0] ||
    rows[0].length !== expected.length ||
    expected.some((h, i) => h !== rows[0][i])
  )
    throw Error(
      "Заголовки не совпадают. Экспортируйте любой пакет как образец.",
    );
  const size = classic ? 20 : 15;
  if (rows.length !== size * 5 + 1)
    throw Error("Нужно " + size * 5 + " строк с вопросами и строка заголовков");
  const topics = Array.from({ length: size }, () => ({
    name: "",
    items: [] as Item[],
  }));
  const title = rows[1][0];
  rows.slice(1).forEach((row, index) => {
    // Старый формат хранит номер раунда и цену. В новом обе величины назначает игра.
    const [pack, r, t, name, n, price, type, text, answer] = classic
      ? [
          row[0],
          "",
          row[1],
          row[2],
          row[3],
          String(+row[3] * 100),
          ...row.slice(4, 7),
        ]
      : row;
    const extrasIndex = classic ? 7 : 9;
    function fail(reason: string): never {
      throw Error("Строка " + (index + 2) + " · " + reason);
    }
    if (pack !== title) fail("Разные названия пакета");
    if (!/^[1-5]$/.test(n)) fail("Номер вопроса должен быть от 1 до 5");
    if (
      classic
        ? !/^([1-9]|1[0-9]|20)$/.test(t)
        : !/^[123]$/.test(r) || !/^[1-5]$/.test(t)
    )
      fail("Проверьте номер темы");
    const topic = topics[classic ? +t - 1 : (+r - 1) * 5 + (+t - 1)];
    if (topic.items[+n - 1]) fail("Ячейка уже заполнена");
    if (topic.items.length && topic.name !== name)
      fail("Названия одной темы отличаются");
    if (
      !/^\d+$/.test(price) ||
      +price < 100 ||
      +price % 100 ||
      topic.items.some((q) => q.price === +price)
    )
      fail("Проверьте цену и её уникальность в теме");
    topic.name = name;
    const q: Item = { price: +price, type, text, answer };
    keys.forEach((key, i) => {
      if (row[extrasIndex + i]) q[key] = row[extrasIndex + i];
    });
    const [kind, url] = row.slice(extrasIndex + keys.length);
    if (kind || url)
      q.media = { type: kind as NonNullable<Item["media"]>["type"], url };
    topic.items[+n - 1] = q;
  });
  return { title, topics };
}
