import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Tabs, Icon } from "./Organizer";
import { examples } from "./packExamples";
import type { QuestionMedia } from "../types";
import "./library.css";

import { exportPack, readPack, fields, type FilePack } from "./packFiles";
const playable = ["Обычный", "Аукцион", "Кот в мешке", "Ва-банк", "Блиц"];
export type Item = Partial<Record<keyof typeof fields, string>> & {
  text: string;
  answer: string;
  price: number;
  type: string;
  media?: QuestionMedia;
};
type Topic = { name: string; items: Item[] };
export type Pack = {
  id: string;
  title: string;
  topics: Topic[];
  favorite: boolean;
  revision: number;
  cover: number;
  games: { id: string; title: string; status: string }[];
};
type LibraryData = { types: string[]; packs: Pack[] };
type Panel =
  | "import"
  | "export"
  | "new"
  | "copy"
  | "detail"
  | "launch"
  | "edit"
  | "rename";

function makeTopics(sample: boolean, type: string): Topic[] {
  return examples.map(([name, qs, answers, lead]) => ({
    name: sample ? name : "",
    items: qs.split("|").map((q, i) => ({
      price: (i + 1) * 100,
      type,
      text: sample ? lead + " — " + q + "?" : "",
      answer: sample ? answers.split("|")[i] : "",
    })),
  }));
}
const filled = (q: Item) =>
  !!(
    q.text.trim() &&
    q.answer.trim() &&
    (q.type !== "Блиц" ||
      [q.text2, q.text3, q.answer2, q.answer3].every((v) => v?.trim()))
  );
const count = (p: FilePack) =>
  p.topics.reduce(
    (n, t) => n + (t.name.trim() ? t.items.filter(filled).length : 0),
    0,
  );
function gap(p: Pack) {
  let special: { i: number; j: number } | undefined;
  for (const [i, t] of p.topics.entries()) {
    const j = t.items.findIndex((q) => !t.name.trim() || !filled(q));
    if (j >= 0) return { i, j };
    if (!special) {
      const index = t.items.findIndex((q) => !playable.includes(q.type));
      if (index >= 0) special = { i, j: index };
    }
  }
  return special;
}
async function request<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const upload = data instanceof FormData;
  const response = await fetch("/api/packs" + path, {
    method,
    headers: upload ? {} : { "Content-Type": "application/json" },
    body: upload ? data : JSON.stringify(data),
  });
  if (response.status === 401) {
    location.reload();
    throw Error("Войдите в аккаунт");
  }
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => ({}))).error ||
        "Не удалось сохранить изменения",
    );
  return response.json();
}
function Modal({
  title,
  busy,
  close,
  children,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="title">
        <h2>{title}</h2>
        <button
          className="circle"
          aria-label="Закрыть"
          disabled={busy}
          onClick={close}
        >
          <Icon i={6} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Library() {
  const [preview, previewFile] = useState<FilePack>();
  const [data, set] = useState<LibraryData>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [panel, show] = useState<Panel>();
  const [filter, choose] = useState(0);
  const [search, query] = useState("");
  const [current, select] = useState("");
  const [page, change] = useState(0);
  const [cell, edit] = useState({ i: 0, j: 0 });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/packs", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        set(await res.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn("Не удалось открыть библиотеку. Обновите страницу.");
      });
    return () => controller.abort();
  }, []);
  if (!data) return <main>{error || "Загрузка…"}</main>;
  const { types, packs } = data;
  const selected = packs.find((p) => p.id === current);
  const ready = packs.filter((p) => !gap(p)).length;
  const visible = packs.filter(
    (p) =>
      [true, !gap(p), !!gap(p), p.favorite][filter] &&
      [p.title, ...p.topics.map((t) => t.name)].some((v) =>
        v.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  function display(mode?: Panel) {
    warn("");
    show(mode);
  }
  function open(p: Pack, mode: Panel) {
    select(p.id);
    change(Math.floor((gap(p)?.i ?? 0) / 5));
    display(mode);
  }
  function pick(i: number, j: number) {
    edit({ i, j });
    change(Math.floor(i / 5));
    display("edit");
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Не удалось выполнить действие");
    } finally {
      wait(false);
    }
  }
  async function update(p: Pack) {
    const next = await request<Pack>("/" + p.id, "PUT", {
      title: p.title,
      revision: p.revision,
      topics: p.topics,
      favorite: p.favorite,
    });
    set({
      types,
      packs: packs.map((old) => (old.id === next.id ? next : old)),
    });
  }
  function titleForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const title = String(values.get("title")).trim();
    if (!title) return warn("Введите название");
    run(async () => {
      if (panel === "launch" && selected) {
        const result = await request<{ id: string }>(
          "/" + selected.id + "/games",
          "POST",
          { title, revision: selected.revision },
        );
        location.assign("/host/" + result.id);
      } else if (panel === "rename" && selected) {
        await update({ ...selected, title });
        display("detail");
      } else {
        const topics =
          panel === "copy" && selected
            ? values.has("expand")
              ? [
                  ...selected.topics.map((t) => ({
                    ...t,
                    items: [...t.items]
                      .sort((a, b) => a.price - b.price)
                      .map((q, i) => ({ ...q, price: (i + 1) * 100 })),
                  })),
                  ...makeTopics(false, types[0]).slice(15),
                ]
              : selected.topics
            : makeTopics(values.has("sample"), types[0]);
        const created = await request<Pack>("", "POST", { title, topics });
        set({ types, packs: [created, ...packs] });
        choose(0);
        query("");
        open(created, "detail");
      }
    });
  }
  const alert = error && <p role="alert">{error}</p>;
  const missing = selected && gap(selected);
  return (
    <div className="library">
      <main>
        <div className="title">
          <div>
            <h1>Библиотека</h1>
            <p>
              Всего пакетов · {packs.length}　Готовы · {ready}　Черновики ·{" "}
              {packs.length - ready}
            </p>
          </div>
          <div className="fileActions">
            <button
              disabled={busy}
              onClick={() => {
                select("");
                previewFile(undefined);
                display("import");
              }}
            >
              Импорт
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                select("");
                display("new");
              }}
            >
              ＋ Новый пакет
            </button>
          </div>
        </div>
        <div className="bar">
          <Tabs
            names={["Все пакеты", "Готовые", "Черновики", "Избранное"]}
            value={filter}
            change={choose}
          />
          <label className="search">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
            <input
              type="search"
              aria-label="Поиск по названию или теме"
              placeholder="Поиск по названию или теме"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </label>
        </div>
        {!panel && alert}
        <div className="grid">
          {visible.map((p) => {
            const draft = !!gap(p);
            return (
              <article key={p.id}>
                <button
                  className="cover"
                  aria-label={"Открыть " + p.title}
                  onClick={() => open(p, "detail")}
                >
                  <img
                    alt=""
                    className="art"
                    src={"/packs/" + p.cover + ".svg"}
                  />
                </button>
                <button
                  className="star"
                  disabled={busy}
                  aria-label={"В избранное · " + p.title}
                  aria-pressed={p.favorite}
                  onClick={() =>
                    run(() => update({ ...p, favorite: !p.favorite }))
                  }
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  >
                    <path d="m12 2 3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z" />
                  </svg>
                </button>
                <div className="info">
                  <div className="row">
                    <button className="name" onClick={() => open(p, "detail")}>
                      {p.title}
                    </button>
                    <span className={draft ? "tag draft" : "tag"}>
                      {draft ? "Черновик" : "Готов"}
                    </span>
                  </div>
                  <p>
                    {p.topics.length} тем · {draft ? count(p) + " из " : ""}
                    {p.topics.length * 5} вопросов
                  </p>
                  <footer>
                    <small>
                      {p.games.length
                        ? "Игр · " + p.games.length
                        : "Ещё не играли"}
                    </small>
                    <button
                      className="action"
                      onClick={() => open(p, draft ? "detail" : "launch")}
                    >
                      {draft ? "Продолжить" : "Создать игру"}
                    </button>
                  </footer>
                </div>
              </article>
            );
          })}
          {!visible.length && (
            <div className="blank">
              <h3>
                {packs.length
                  ? "Нет подходящих пакетов"
                  : "Соберите первый пакет"}
              </h3>
              <p>
                {packs.length
                  ? "Попробуйте другой запрос или фильтр."
                  : "Начните с чистого поля или возьмите 100 примеров. Один пакет можно использовать в нескольких играх."}
              </p>
            </div>
          )}
        </div>
        {panel && (
          <Modal
            key={panel}
            title={
              panel === "detail"
                ? selected!.title
                : {
                    import: "Импорт пакета",
                    export: "Экспорт пакета",
                    new: "Новый пакет",
                    copy: "Копия пакета",
                    rename: "Название пакета",
                    edit: "Редактор вопроса",
                    launch: "Создать игру",
                  }[panel]
            }
            busy={busy}
            close={() => display()}
          >
            {panel === "import" ? (
              <>
                <p>
                  Выберите JSON, Excel или CSV до 5 МБ. Для шаблона
                  экспортируйте любой пакет. Медиа переносятся по ссылкам на
                  этом сервере.
                </p>
                <input
                  aria-label="Файл пакета"
                  type="file"
                  accept=".xlsx,.csv,.json"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    previewFile(undefined);
                    if (file)
                      run(async () => {
                        const draft = await readPack(file);
                        previewFile(
                          await request<FilePack>("/preview", "POST", draft),
                        );
                      });
                  }}
                />
                {preview && (
                  <>
                    <h3>{preview.title}</h3>
                    <p>
                      Заполнено {count(preview)} из {preview.topics.length * 5}{" "}
                      · Будет создан отдельный пакет
                    </p>
                    {Array.from(
                      { length: preview.topics.length / 5 },
                      (_, i) => i,
                    ).map((r) => (
                      <p key={r}>
                        Темы {r * 5 + 1}–{r * 5 + 5} ·{" "}
                        {preview.topics
                          .slice(r * 5, r * 5 + 5)
                          .map((t) => t.name || "Без темы")
                          .join(", ")}
                      </p>
                    ))}
                    <footer>
                      <button
                        disabled={busy}
                        className="primary"
                        onClick={() =>
                          run(async () => {
                            const created = await request<Pack>(
                              "",
                              "POST",
                              preview,
                            );
                            set({ types, packs: [created, ...packs] });
                            choose(0);
                            query("");
                            open(created, "detail");
                          })
                        }
                      >
                        Импортировать
                      </button>
                    </footer>
                  </>
                )}
              </>
            ) : panel === "export" && selected ? (
              <>
                <p>
                  {selected.title} · {selected.topics.length * 5} ячеек. Файл
                  содержит ответы и ссылки на медиа. Для открытия вложений нужен
                  исходный сервер.
                </p>
                <div className="fileActions">
                  {["xlsx", "csv", "json"].map((ext) => (
                    <button
                      key={ext}
                      disabled={busy}
                      onClick={() => run(() => exportPack(selected, ext))}
                    >
                      {ext === "xlsx" ? "Excel (.xlsx)" : ext.toUpperCase()}
                    </button>
                  ))}
                </div>
                <footer>
                  <button onClick={() => display("detail")}>К пакету</button>
                </footer>
              </>
            ) : panel === "detail" && selected ? (
              <>
                <p>
                  <button
                    style={{ float: "right" }}
                    onClick={() => display("export")}
                  >
                    Экспорт
                  </button>
                  {selected.topics.length} тем · Заполнено {count(selected)} из{" "}
                  {selected.topics.length * 5}
                </p>
                <progress
                  aria-label="Заполненность"
                  style={{ width: "100%", height: 8, accentColor: "#0674ef" }}
                  value={count(selected)}
                  max={selected.topics.length * 5}
                />
                <Tabs
                  names={Array.from(
                    { length: selected.topics.length / 5 },
                    (_, i) => i * 5 + 1 + "–" + (i * 5 + 5),
                  )}
                  value={page}
                  change={change}
                />
                {selected.topics.slice(page * 5, page * 5 + 5).map((t, k) => {
                  const i = page * 5 + k;
                  return (
                    <div className="topic" key={i}>
                      <button className="theme" onClick={() => pick(i, 0)}>
                        {t.name || "Тема " + (i + 1)}
                      </button>
                      {t.items.map((q, j) => (
                        <button
                          key={j}
                          aria-label={
                            (t.name || "Тема " + (i + 1)) +
                            (selected.topics.length === 20
                              ? " · вопрос " + (j + 1)
                              : " за " + q.price)
                          }
                          title={q.type}
                          className={t.name && filled(q) ? "" : "missing"}
                          onClick={() => pick(i, j)}
                        >
                          {selected.topics.length === 20 ? j + 1 : q.price}
                          {q.type !== types[0] ? " *" : ""}
                        </button>
                      ))}
                    </div>
                  );
                })}
                <p>
                  {selected.topics.some((t) =>
                    t.items.some((q) => q.type !== types[0]),
                  )
                    ? "* Особый вопрос. В игре доступны аукцион, кот в мешке, блиц и ва-банк."
                    : selected.topics.length === 20
                      ? "Номер вопроса определяет стоимость в каждом раунде."
                      : "Нажмите на цену, чтобы открыть вопрос и ответ."}
                </p>
                <footer>
                  <button onClick={() => display("rename")}>
                    Переименовать
                  </button>
                  <button onClick={() => display("copy")}>Сделать копию</button>
                  {missing ? (
                    <button
                      className="primary"
                      onClick={() => pick(missing.i, missing.j)}
                    >
                      {count(selected) === selected.topics.length * 5
                        ? "К особому вопросу"
                        : "К пропуску"}
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => display("launch")}
                    >
                      Создать игру
                    </button>
                  )}
                </footer>
                {selected.games.map((g) => (
                  <div className="option" key={g.id}>
                    <strong>{g.title}</strong>
                    <a href={"/host/" + g.id}>
                      {g.id} ·{" "}
                      {g.status === "LOBBY"
                        ? "Черновик"
                        : g.status === "GAME_OVER"
                          ? "Завершена"
                          : "Идёт"}
                    </a>
                  </div>
                ))}
              </>
            ) : panel === "edit" && selected ? (
              <QuestionEditor
                pack={selected}
                types={types}
                i={cell.i}
                j={cell.j}
                busy={busy}
                warn={warn}
                back={() => display("detail")}
                run={run}
                save={async (topics) => {
                  await update({ ...selected, topics });
                  display("detail");
                }}
              />
            ) : (
              <form onSubmit={titleForm}>
                {panel === "launch" && (
                  <div className="note">
                    {selected?.title} · {selected && selected.topics.length * 5}{" "}
                    вопросов
                  </div>
                )}
                <label>
                  {panel === "launch" ? "Название игры" : "Название пакета"}
                  <input
                    name="title"
                    autoFocus
                    maxLength={40}
                    required
                    defaultValue={
                      panel === "copy"
                        ? selected?.title.slice(0, 32) + " · копия"
                        : (selected?.title ?? "")
                    }
                  />
                </label>
                {panel === "new" && (
                  <label className="example">
                    <input type="checkbox" name="sample" />
                    Заполнить примерами · 100 вопросов
                  </label>
                )}
                <p>
                  {panel === "launch"
                    ? "Откроется новая игра с копией вопросов, без команд и очков. Сначала можно проверить набор в студии."
                    : panel === "copy"
                      ? "У копии будет своя история игр."
                      : "20 тем по 5 вопросов. Темы выбирают во время игры."}
                </p>
                {panel === "copy" && selected?.topics.length === 15 && (
                  <label className="example">
                    <input type="checkbox" name="expand" />
                    Расширить до 20 тем. Вопросы выстроятся по цене, пять новых
                    тем будут пустыми.
                  </label>
                )}
                <footer>
                  {selected && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => display("detail")}
                    >
                      К пакету
                    </button>
                  )}
                  <button disabled={busy} className="primary">
                    {panel === "launch"
                      ? "Создать игру"
                      : panel === "copy"
                        ? "Создать копию"
                        : panel === "rename"
                          ? "Сохранить"
                          : "К вопросам"}
                  </button>
                </footer>
              </form>
            )}
            {alert}
          </Modal>
        )}
      </main>
    </div>
  );
}
const formats = [
  [
    "Фото",
    "image/jpeg,image/png,image/webp",
    "M3 4H21V20H3ZM3 17l6-6 4 4 3-3 5 5M16 8h.1",
  ],
  ["Видео", "video/mp4,video/webm", "M3 6H16V18H3ZM16 10l5-3v10l-5-3"],
  [
    "Аудио",
    "audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4",
    "M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3",
  ],
];
function QuestionEditor({
  pack,
  i,
  j,
  types,
  busy,
  back,
  run,
  warn,
  save,
}: {
  pack: Pack;
  i: number;
  j: number;
  types: string[];
  busy: boolean;
  back: () => void;
  run: (fn: () => Promise<void>) => void;
  warn: (error: string) => void;
  save: (topics: Topic[]) => Promise<void>;
}) {
  const topic = pack.topics[i],
    item = topic.items[j];
  const [media, attach] = useState(item.media);
  const [type, select] = useState(item.type);
  const [search, query] = useState("");
  const picker = useRef<HTMLDetailsElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const price = useRef<HTMLInputElement>(null);
  const [amount, track] = useState(item.price);
  function choose(accept: string) {
    const input = file.current!;
    input.accept = accept;
    input.value = "";
    input.click();
  }
  function step(delta: number) {
    price.current!.stepUp(delta);
    track(price.current!.valueAsNumber);
    warn("");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const name = String(f.get("theme")).trim(),
      text = String(f.get("question")).trim(),
      answer = String(f.get("answer")).trim();
    const value =
      pack.topics.length === 20 ? (j + 1) * 100 : Number(f.get("price"));
    if (topic.items.some((q, k) => k !== j && q.price === value))
      return warn("Такая стоимость уже есть в этой теме. Укажите другую.");
    const topics = pack.topics.map((t, k) =>
      k !== i
        ? t
        : {
            name,
            items: t.items.map((q, m) =>
              m !== j
                ? q
                : {
                    text,
                    answer,
                    price: value,
                    type,
                    media,
                    ...Object.fromEntries(
                      Object.keys(fields).map((k) => [
                        k,
                        String(f.get(k) ?? "").trim() || undefined,
                      ]),
                    ),
                  },
            ),
          },
    );
    run(() => save(topics));
  }
  const options = types.filter((name) =>
    name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    const dialog = picker.current!.closest("dialog")!;
    function dismiss(e: Event) {
      if (!picker.current?.open) return;
      if (e.type === "cancel") {
        e.preventDefault();
        e.stopPropagation();
      } else if (picker.current.contains(e.target as Node)) return;
      picker.current.open = false;
    }
    dialog.addEventListener("cancel", dismiss, true);
    dialog.addEventListener("click", dismiss, true);
    return () => {
      dialog.removeEventListener("cancel", dismiss, true);
      dialog.removeEventListener("click", dismiss, true);
    };
  }, []);
  return (
    <form id="editor" onSubmit={submit}>
      <div className="fields">
        <label>
          Тема
          <input
            name="theme"
            maxLength={40}
            placeholder="Название темы"
            defaultValue={topic.name}
          />
        </label>
        <div>
          <span className="caption">Тип вопроса</span>
          <details
            className="picker"
            ref={picker}
            onToggle={(e) => {
              if (e.currentTarget.open) {
                query("");
                e.currentTarget.querySelector("input")?.focus();
              }
            }}
          >
            <summary aria-label="Тип вопроса">
              <span>{type}</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M5 9l7 7 7-7" />
              </svg>
            </summary>
            <div className="menu">
              <input
                type="search"
                aria-label="Поиск типа"
                placeholder="Найти тип вопроса"
                value={search}
                onChange={(e) => query(e.target.value)}
                onKeyDown={(e) => {
                  if (["Enter", "ArrowDown"].includes(e.key)) {
                    e.preventDefault();
                    picker.current?.querySelector("button")?.focus();
                  }
                }}
              />
              <div className="choices">
                {options.map((name) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={type === name}
                    onClick={() => {
                      select(name);
                      picker.current!.open = false;
                      picker.current?.querySelector("summary")?.focus();
                    }}
                  >
                    {name}
                    {!playable.includes(name) && <small> · черновик</small>}
                    {type === name ? " ✓" : ""}
                  </button>
                ))}
                {!options.length && "Ничего не найдено"}
              </div>
            </div>
          </details>
        </div>
        {pack.topics.length === 20 ? (
          <div className="price-field">
            <label htmlFor="byRound">Цена по раундам</label>
            <input
              id="byRound"
              readOnly
              value={[1, 2, 3].map((r) => r * (j + 1) * 100).join(" / ")}
            />
          </div>
        ) : (
          <div className="price-field">
            <label htmlFor="price">Стоимость</label>
            <div className="price-step">
              <button
                type="button"
                disabled={amount <= 100}
                onClick={() => step(-1)}
              >
                −100
              </button>
              <input
                id="price"
                ref={price}
                type="number"
                min="100"
                max="2147483600"
                required
                step="100"
                inputMode="numeric"
                name="price"
                defaultValue={item.price}
                onChange={(e) => {
                  track(e.target.valueAsNumber);
                  warn("");
                }}
              />
              <button
                type="button"
                disabled={amount >= 2147483600}
                onClick={() => step(1)}
              >
                +100
              </button>
            </div>
          </div>
        )}
      </div>
      {!playable.includes(type) && (
        <small>Пока этот тип можно сохранить только в черновике.</small>
      )}
      <label>
        Вопрос
        <textarea
          name="question"
          placeholder="Введите текст вопроса"
          rows={3}
          maxLength={500}
          defaultValue={item.text}
        />
      </label>
      <div>
        <div className="caption">
          Медиа к вопросу <small>Необязательно</small>
        </div>
        <input
          hidden
          ref={file}
          type="file"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            if (!selected) return;
            if (
              !selected.size ||
              !e.target.accept.split(",").includes(selected.type)
            )
              return warn("Проверьте размер и формат файла");
            const form = new FormData();
            form.append("file", selected);
            run(async () => {
              const result = await request<{
                mediaType: QuestionMedia["type"];
                mediaUrl: string;
              }>("/" + pack.id + "/upload", "POST", form);
              attach({ type: result.mediaType, url: result.mediaUrl });
            });
          }}
        />
        {media ? (
          <div id="preview">
            {media.type === "image" ? (
              <img src={media.url} alt="Иллюстрация к вопросу" />
            ) : media.type === "audio" ? (
              <audio controls src={media.url} />
            ) : (
              <video controls src={media.url} />
            )}
            <div className="row">
              <small>{media.url.split("/").pop()}</small>
              <button
                type="button"
                disabled={busy}
                onClick={() => choose(formats.map((k) => k[1]).join(","))}
              >
                Заменить
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => attach(undefined)}
              >
                Удалить
              </button>
            </div>
          </div>
        ) : (
          <div className="uploads">
            {formats.map(([label, accept, path]) => (
              <button
                type="button"
                disabled={busy}
                key={label}
                onClick={() => choose(accept)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                >
                  <path d={path} />
                </svg>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <label>
        Ответ
        <input
          name="answer"
          placeholder="Правильный ответ"
          maxLength={240}
          defaultValue={item.answer}
        />
      </label>
      {type === "Блиц" && (
        <>
          <small>
            Три вопроса по 10 секунд. Цена за каждый. Медиа и подсказка
            относятся к первому вопросу, пояснение появится в конце серии.
          </small>
          {(["text2", "answer2", "text3", "answer3"] as const).map((k) => (
            <label key={k}>
              {fields[k]}
              <input
                name={k}
                maxLength={k.startsWith("text") ? 500 : 240}
                defaultValue={item[k]}
              />
            </label>
          ))}
        </>
      )}
      <details className="extraFields">
        <summary>Дополнительно</summary>
        <label>
          Сложность
          <select name="difficulty" defaultValue={item.difficulty ?? ""}>
            <option value="">Не указана</option>
            {["Лёгкая", "Средняя", "Сложная"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {(["aliases", "hint", "explanation"] as const).map((k) => (
          <label key={k}>
            {fields[k]}
            <input
              name={k}
              maxLength={500}
              defaultValue={item[k]}
              placeholder={
                k === "aliases"
                  ? "Для ведущего"
                  : k === "hint"
                    ? "По команде ведущего"
                    : "После показа ответа"
              }
            />
          </label>
        ))}
      </details>
      <footer>
        <button type="button" disabled={busy} onClick={back}>
          Назад
        </button>
        <button disabled={busy} className="primary">
          {busy ? "Обработка…" : "Сохранить"}
        </button>
      </footer>
    </form>
  );
}
