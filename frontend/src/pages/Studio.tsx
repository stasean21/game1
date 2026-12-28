import { hostKeys } from "../hostKeys";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { PublicGameState, QuestionMedia } from "../types";
import "./studio.css";
const paths = {
  logo: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 15h6m-3-3v6",
  ok: "M4 12l5 5L20 6",
  right: "M4 12h16m-7-7 7 7-7 7",
  left: "M15 5l-7 7 7 7",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
  tv: "M3 4h18v14H3zM8 21h8m-4-3v3",
  lock: "M6 10h12q2 0 2 2v8H4v-8q0-2 2-2M8 10V7a4 4 0 1 1 8 0v3",
  pen: "M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4",
  close: "M6 6L18 18M6 18L18 6",
  photo: "M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.1",
  orb: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M5 10C-7 23 25 14 22 7q-1-2-5-1",
  music: "M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 1-3-3h3M20 15a3 3 0 1 1-3-3h3",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15",
  science: "M9 3h6M10 3v7L4 20q0 1 2 1h12q2 0 2-1l-6-10V3M7 15h10",
  film: "M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4",
  info: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.1",
  save: "M5 3h12l4 4v17H3V3zM8 3v6h8V3M8 21v-7h8v7",
};
const data = [
  [
    "Звезда, ближайшая к Земле|Солнце",
    "Красная планета Солнечной системы|Марс",
    "Какая планета вращается вокруг своей оси дольше, чем вокруг Солнца?|Венера",
    "Самый крупный спутник Юпитера|Ганимед",
    "Какой спутник Сатурна имеет плотную атмосферу?|Титан",
  ],
  [
    "Сколько струн у скрипки?|Четыре",
    "Кто написал «Лебединое озеро»?|Пётр Чайковский",
    "Как называется коллектив из пяти музыкантов?|Квинтет",
    "Какой композитор написал «Лунную сонату»?|Людвиг ван Бетховен",
    "Кто написал оперу «Кармен»?|Жорж Бизе",
  ],
  [
    "Столица Италии|Рим",
    "Самая высокая гора Земли над уровнем моря|Эверест",
    "В какой стране находится Киото?|Япония",
    "Столица Канады|Оттава",
    "Какой пролив разделяет Азию и Северную Америку?|Берингов",
  ],
  [
    "Формула воды|H₂O",
    "Сколько костей обычно в скелете взрослого человека?|206",
    "Каким символом обозначают золото?|Au",
    "Как называется наука о грибах?|Микология",
    "Какая частица переносит электромагнитное взаимодействие?|Фотон",
  ],
  [
    "Кто снял «Титаник» 1997 года?|Джеймс Кэмерон",
    "Как называется сценарий в рисунках?|Раскадровка",
    "В каком городе вручают «Золотую пальмовую ветвь»?|Канны",
    "Кто написал музыку к фильму «Интерстеллар»?|Ханс Циммер",
    "Какая студия выпустила «Историю игрушек»?|Pixar",
  ],
];
const titles = ["Космос", "Музыка", "География", "Наука", "Кино"];
const palette = ["#076bed", "#ac4cdc", "#119e69", "#ef822a", "#df4275"],
  symbols = ["orb", "music", "map", "science", "film"];
type Q = {
  id: string;
  themeId: string;
  text: string;
  answer: string;
  price: number;
  status: "AVAILABLE";
  type: string;
  media?: QuestionMedia;
  mediaType?: QuestionMedia["type"];
  mediaUrl?: string;
};
type Theme = { id: string; title: string; questions: Q[] };
export type Draft = { title: string; allThemes: Theme[] };
export type GameItem = {
  id: string;
  title: string;
  status: string;
  updatedAt: number;
  isFinished: boolean;
  teamsCount: number;
};
function id() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) =>
    x.toString(16),
  ).join("-");
}
function blank(themeId: string, price: number): Q {
  return {
    id: id(),
    themeId,
    price,
    text: "",
    answer: "",
    type: "NORMAL",
    status: "AVAILABLE",
  };
}
function prepare(source: Theme[] = [], example = false) {
  const used = new Set(source.flatMap((g) => g.questions.map((q) => q.id)));
  return Array.from({ length: Math.max(15, source.length) }, (_, i) => {
    const existing = source[i];
    const themeId = existing?.id ?? id();
    const questions = [...(existing?.questions ?? [])];
    while (questions.length < 5) {
      const j = questions.length;
      let price = (j + 1) * 100;
      while (questions.some((q) => q.price === price)) price += 100;
      const q = blank(themeId, price);
      while (used.has(q.id)) q.id = id();
      if (example && i * 5 + j < 22) [q.text, q.answer] = data[i][j].split("|");
      questions.push(q);
    }
    return {
      id: themeId,
      title: existing?.title ?? (example ? (titles[i] ?? "") : ""),
      questions,
    };
  });
}
function icon(k: string) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[k as keyof typeof paths]} />
    </svg>
  );
}
function Header({ children }: { children: ReactNode }) {
  return (
    <header>
      <nav>
        <div className="logo">{icon("logo")}</div>
        <a
          href="/dashboard"
          style={{ color: "inherit", textDecoration: "none" }}
          title="В кабинет"
        >
          <strong>Своя игра</strong>
        </a>
        <span className="role">Ведущий</span>
        <div className="push" />
        {children}
      </nav>
    </header>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row">
        <h3>{title}</h3>
        <button className="push pen" aria-label="Закрыть" onClick={close}>
          {icon("close")}
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Cover({ title }: { title: string }) {
  return (
    <div className="cover">
      <div className="mark row">{icon("logo")} Своя игра</div>
      <h2
        style={{
          fontSize:
            (title.length > 24 ? 4.9 : title.length > 16 ? 6.7 : 10) + "cqw",
        }}
      >
        {title.trim() || "Новая игра"}
      </h2>
      <p>3 раунда · 75 вопросов</p>
    </div>
  );
}
export function CreateStudio({
  games,
  create,
  remove,
  enabled,
  error,
}: {
  games: GameItem[] | null;
  create: (draft: Draft) => void;
  remove: (id: string) => void;
  enabled: boolean;
  error: string | null;
}) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [example, setExample] = useState(false);
  const [panel, setPanel] = useState<"cover" | "games" | null>(null);
  return (
    <div className="studio">
      <Header>
        <Link className="small navtext" to="/roadmap">
          Дорожная карта
        </Link>
        <button onClick={() => setPanel("games")}>
          {icon("save")} Мои игры
        </button>
      </Header>
      <main>
        <div className="top">
          <h1>Новая игра</h1>
          <p className="small">
            Дайте игре название или{" "}
            <a href="/library">выберите пакет из библиотеки</a>.
          </p>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="layout">
          <section className="card form">
            <label htmlFor="title">Название игры</label>
            <input
              id="title"
              placeholder="Например, Вечер пятницы"
              maxLength={40}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="label space">Содержание</div>
            <div>
              {["С чистого листа", "С примерами вопросов"].map((name, i) => (
                <button
                  key={i}
                  className="choice"
                  aria-pressed={example === !!i}
                  onClick={() => setExample(!!i)}
                >
                  <span className="ico">{icon(i ? "grid" : "file")}</span>
                  <span>
                    {name}
                    <small>
                      {i
                        ? "5 тем и 22 вопроса для редактирования"
                        : "Пустые темы во всех трёх раундах"}
                    </small>
                  </span>
                  <i className="radio push">{icon("ok")}</i>
                </button>
              ))}
            </div>
            <div className="row bottom">
              <small>Шаг 1 из 2</small>
              <button
                className="blue push"
                disabled={!enabled || !title.trim()}
                onClick={() =>
                  create({
                    title: title.trim(),
                    allThemes: prepare([], example),
                  })
                }
              >
                К вопросам {icon("right")}
              </button>
            </div>
          </section>
          <section className="card preview">
            <div className="row">
              <h3>Обложка игры</h3>
              <button
                className="push plain"
                aria-label="Увеличить обложку"
                onClick={() => setPanel("cover")}
              >
                {icon("expand")}
              </button>
            </div>
            <Cover title={title} />
            <div className="rules">
              <div>
                <b>3</b>
                <small>раунда</small>
              </div>
              <div>
                <b>5 × 5</b>
                <small>поле раунда</small>
              </div>
              <div>
                <b>30 с</b>
                <small>на вопрос</small>
              </div>
            </div>
          </section>
        </div>
        <div className="row hint">
          {icon("info")}Черновики сохраняются на сервере. Открывайте их в этом
          браузере через «Мои игры».
        </div>
      </main>
      {panel && (
        <Modal
          close={() => setPanel(null)}
          title={panel === "cover" ? "Обложка игры" : "Мои игры"}
        >
          {panel === "cover" ? (
            <Cover title={title} />
          ) : !games ? (
            "Загрузка…"
          ) : !games.length ? (
            "Игр пока нет."
          ) : (
            [...games]
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .map((g) => {
                const mine = !!hostKeys.get(g.id);
                return (
                  <div key={g.id} className="library">
                    <div>
                      <b>{g.title || g.id}</b>
                      <br />
                      <small>
                        {g.status === "LOBBY"
                          ? "Черновик"
                          : g.isFinished
                            ? "Завершена"
                            : "Идёт"}{" "}
                        · {g.id} · Команд: {g.teamsCount} ·{" "}
                        {new Date(g.updatedAt).toLocaleDateString("ru-RU")}
                      </small>
                    </div>
                    <button
                      onClick={() => window.open("/display/" + g.id, "_blank")}
                    >
                      Табло
                    </button>
                    {mine && !g.isFinished && (
                      <button
                        className="blue"
                        onClick={() => navigate("/host/" + g.id)}
                      >
                        Продолжить
                      </button>
                    )}
                    {mine && (
                      <button
                        className="danger"
                        onClick={() => {
                          if (
                            confirm("Удалить игру «" + (g.title || g.id) + "»?")
                          )
                            remove(g.id);
                        }}
                      >
                        Удалить
                      </button>
                    )}
                  </div>
                );
              })
          )}
        </Modal>
      )}
    </div>
  );
}
function complete(g: Theme, q: Q) {
  return !!(
    g.title.trim() &&
    q.text.trim() &&
    q.answer.trim() &&
    Number.isInteger(q.price) &&
    q.price > 0 &&
    q.price <= 2147483647 &&
    g.questions.filter((v) => v.price === q.price).length === 1
  );
}
function count(g: Theme) {
  return g.questions.filter((q) => complete(g, q)).length;
}
function headers(gameId: string) {
  return {
    Authorization: "Bearer " + hostKeys.get(gameId),
  };
}
type EditorProps = {
  game: PublicGameState;
  connected: boolean;
  externalError: string | null;
  start: (revision: string) => void;
  remove: (id: string) => void;
  testTeam: () => void;
  display: () => void;
};
type Snapshot = Draft & { revision: string; classic?: boolean };
export function EditorStudio(props: EditorProps) {
  const [saved, setSaved] = useState<Snapshot>();
  const [error, setError] = useState("");
  const gameId = props.game.gameId;
  useEffect(() => {
    let active = true;
    fetch("/api/games/" + gameId + "/editor", { headers: headers(gameId) })
      .then(async (r) => {
        const value = await r.json();
        if (!r.ok) throw Error(value.error);
        if (active)
          setSaved({
            title: value.title || gameId,
            revision: value.revision,
            classic: value.classic,
            allThemes: prepare(value.allThemes),
          });
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [gameId]);
  return saved ? (
    <Editor {...props} initial={saved} />
  ) : (
    <div className="studio">
      <main>{error || "Загружаем вопросы…"}</main>
    </div>
  );
}
function Editor({
  initial,
  game,
  connected,
  externalError,
  start,
  remove,
  testTeam,
  display,
}: EditorProps & { initial: Snapshot }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(initial);
  const [saved, setSaved] = useState<Draft>(initial);
  const [revision, setRevision] = useState(initial.revision);
  const [index, select] = useState(0),
    [j, setJ] = useState(0);
  const [panel, setPanel] = useState<"preview" | "price" | "title" | null>(
    null,
  );
  const [value, setValue] = useState("");
  const [answer, showAnswer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { title, allThemes: groups } = draft;
  const g = groups[index],
    q = g.questions[j],
    r = Math.floor(index / 5);
  const total = groups.reduce((n, v) => n + count(v), 0),
    needed = groups.length * 5;
  const dirty = draft !== saved;
  const url = "/api/games/" + game.gameId;
  const media =
    q.media ??
    (q.mediaType && q.mediaUrl
      ? { type: q.mediaType, url: q.mediaUrl }
      : undefined);
  const validPrice =
    Number.isInteger(+value) &&
    +value > 0 &&
    +value <= 2147483647 &&
    !g.questions.some((x) => x !== q && x.price === +value);
  const ready = groups.every((v) => v.questions.length === 5 && count(v) === 5);
  const blocked = !connected
    ? "Нет связи"
    : busy
      ? "Сохранение…"
      : !ready
        ? "Заполните все вопросы"
        : dirty
          ? "Сохраните изменения"
          : !game.teams.length
            ? "Ждём подключения команд"
            : "Всё готово";
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  useEffect(() => {
    document
      .querySelector(".studio .topic.on")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index]);
  function go(i: number, k = 0) {
    select(i);
    setJ(k);
    setError("");
  }
  function editTheme(update: (v: Theme) => Theme) {
    setDraft((prev) => ({
      ...prev,
      allThemes: prev.allThemes.map((v) => (v.id === g.id ? update(v) : v)),
    }));
  }
  function editQuestion(fields: Partial<Q>) {
    editTheme((v) => ({
      ...v,
      questions: v.questions.map((x) =>
        x.id === q.id ? { ...x, ...fields } : x,
      ),
    }));
  }
  function jump() {
    const i = groups.findIndex((v) => count(v) !== v.questions.length);
    if (i >= 0)
      go(
        i,
        groups[i].questions.findIndex((x) => !complete(groups[i], x)),
      );
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url + "/editor", {
        method: "PUT",
        headers: {
          ...headers(game.gameId),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...draft, draft: true, revision }),
      });
      const info = await res.json();
      if (!res.ok) throw Error(info.error);
      setSaved(draft);
      setRevision(info.revision);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось сохранить черновик",
      );
    } finally {
      setBusy(false);
    }
  }
  async function attach(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(url + "/upload", {
        method: "POST",
        headers: headers(game.gameId),
        body,
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      editQuestion({
        mediaType: result.mediaType,
        mediaUrl: result.mediaUrl,
        media: { url: result.mediaUrl, type: result.mediaType },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setBusy(false);
    }
  }
  const last = j === g.questions.length - 1;
  const end = last && index === groups.length - 1;
  return (
    <div className="studio">
      <Header>
        <small className="navtext">{game.gameId}</small>
        <button onClick={display}>{icon("tv")} Общий экран</button>
      </Header>
      <main>
        <div className="top row editorTitle">
          <button
            className="back"
            aria-label="К играм"
            onClick={() => {
              if (
                !busy &&
                (!dirty || confirm("Выйти без сохранения изменений?"))
              )
                navigate("/host");
            }}
          >
            {icon("left")}
          </button>
          <div>
            <div className="row">
              <h1>{title}</h1>
              <button
                className="pen"
                aria-label="Название игры"
                onClick={() => {
                  setValue(title);
                  setPanel("title");
                }}
              >
                {icon("pen")}
              </button>
            </div>
            <div className="small">Редактор вопросов</div>
          </div>
          <div className="row saved push" role="status">
            {busy ? (
              "Обработка…"
            ) : dirty ? (
              "Есть изменения"
            ) : (
              <>{icon("ok")}Черновик сохранён</>
            )}
          </div>
          <button className="blue" onClick={save} disabled={!connected || busy}>
            Сохранить<span className="navtext">черновик</span>
          </button>
        </div>
        {(error || externalError) && (
          <p className="alert" role="alert">
            {error || externalError}
          </p>
        )}
        <div className="layout editor">
          <aside className="card left">
            <div className="tabs">
              {Array.from({ length: Math.ceil(groups.length / 5) }, (_, i) => (
                <button
                  className={i === r ? "on" : ""}
                  key={i}
                  onClick={() => go(i * 5)}
                >
                  {initial.classic
                    ? i * 5 + 1 + "–" + (i * 5 + 5)
                    : i < 3
                      ? "Раунд " + (i + 1)
                      : "Резерв " + (i - 2)}
                </button>
              ))}
            </div>
            <h3>
              {initial.classic
                ? "Темы пакета"
                : r < 3
                  ? "Темы раунда"
                  : "Запасные темы"}
            </h3>
            <div id="topics">
              {groups.slice(r * 5, r * 5 + 5).map((v, i) => (
                <button
                  className={"topic " + (g === v ? "on" : "")}
                  key={v.id}
                  onClick={() => go(r * 5 + i)}
                >
                  <span
                    className="ico"
                    style={{ color: palette[i], background: palette[i] + "16" }}
                  >
                    {icon(symbols[i])}
                  </span>
                  <span className="cut">
                    {v.title.trim() || "Тема " + (i + 1)}
                  </span>
                  <small className={"push " + (count(v) === 5 ? "done" : "")}>
                    {count(v) === 5 && v.questions.length === 5
                      ? icon("ok")
                      : count(v) + " / 5"}
                  </small>
                </button>
              ))}
            </div>
            <div className="counter">
              <div className="row">
                <b>
                  {total} из {needed}
                </b>
                <small className="push">
                  {Math.round((total / needed) * 100)}%
                </small>
              </div>
              <div className="track">
                {groups.map((v) => (
                  <div key={v.id} className="empty">
                    <div style={{ width: count(v) * 20 + "%" }} />
                  </div>
                ))}
              </div>
              <small>Готовых вопросов</small>
            </div>
          </aside>
          <section className="card edit">
            <div className="row">
              <input
                aria-label="Название темы"
                className="themeName"
                id="theme"
                size={
                  g.title ? Math.max(5, Math.min(25, g.title.length + 1)) : 14
                }
                value={g.title}
                placeholder="Название темы"
                onChange={(e) => {
                  const title = e.target.value;
                  editTheme((v) => ({ ...v, title }));
                }}
              />
              <button
                aria-label="Переименовать тему"
                className="pen"
                onClick={() =>
                  document.querySelector<HTMLInputElement>("#theme")?.select()
                }
              >
                {icon("pen")}
              </button>
              <button
                className="plain push"
                aria-label="Предпросмотр"
                onClick={() => {
                  showAnswer(false);
                  setPanel("preview");
                }}
              >
                {icon("tv")}
                <span className="navtext">Предпросмотр</span>
              </button>
            </div>
            <div className="prices">
              {g.questions.map((v, k) => (
                <button
                  key={v.id}
                  className={
                    (q === v ? "on " : "") + (v.price > 9999 ? "long" : "")
                  }
                  onClick={() => go(index, k)}
                >
                  <i className={complete(g, v) ? "" : "missing"} />
                  {initial.classic ? k + 1 : v.price}
                </button>
              ))}
            </div>
            {g.questions.length > 5 && (
              <button
                className="danger"
                onClick={() => {
                  if (confirm("Удалить выбранный лишний вопрос?")) {
                    editTheme((v) => ({
                      ...v,
                      questions: v.questions.filter((x) => x.id !== q.id),
                    }));
                    setJ(0);
                  }
                }}
              >
                В теме больше 5 вопросов. Удалить выбранный
              </button>
            )}
            <div className="field">
              <div className="row">
                <label htmlFor="text">Вопрос</label>
                {initial.classic ? (
                  <small className="push">
                    По раундам · {q.price} / {2 * q.price} / {3 * q.price}
                  </small>
                ) : (
                  <button
                    className="plain push"
                    onClick={() => {
                      setValue(String(q.price));
                      setPanel("price");
                    }}
                  >
                    {q.price} очков {icon("pen")}
                  </button>
                )}
              </div>
              <textarea
                id="text"
                rows={2}
                placeholder="Введите вопрос"
                value={q.text}
                onChange={(e) => editQuestion({ text: e.target.value })}
              />
            </div>
            <div className="field">
              <div className="row">
                <label htmlFor="answer">Правильный ответ</label>
                <small className="row push">
                  {icon("lock")}
                  <span className="navtext">До показа виден только вам</span>
                </small>
              </div>
              <input
                id="answer"
                placeholder="Введите правильный ответ"
                value={q.answer}
                onChange={(e) => editQuestion({ answer: e.target.value })}
              />
            </div>
            <input
              hidden
              type="file"
              id="media"
              accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,video/mp4"
              onChange={(e) => {
                attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="row">
              <button
                className="attach"
                disabled={busy}
                onClick={() => document.getElementById("media")?.click()}
              >
                {media?.type === "image" ? (
                  <img alt="" src={media.url} />
                ) : (
                  <span className="ico">{icon("photo")}</span>
                )}
                <span>
                  <b>{media ? "Заменить файл" : "Добавить медиа"}</b>
                  <small>
                    {media
                      ? media.url.split("/").pop()
                      : "Фото, аудио или видео"}
                  </small>
                </span>
              </button>
              {media && (
                <button
                  aria-label="Удалить файл"
                  disabled={busy}
                  style={{ marginBottom: 22 }}
                  onClick={() =>
                    editQuestion({
                      media: undefined,
                      mediaUrl: undefined,
                      mediaType: undefined,
                    })
                  }
                >
                  {icon("close")}
                </button>
              )}
            </div>
            <div className="row bottom">
              <button
                disabled={!index && !j}
                onClick={() =>
                  j
                    ? go(index, j - 1)
                    : go(index - 1, groups[index - 1].questions.length - 1)
                }
              >
                {icon("left")} Назад
              </button>
              <button className="plain" disabled={ready} onClick={jump}>
                К незаполненному
              </button>
              <button
                className="blue push"
                onClick={() =>
                  end
                    ? document.getElementById("lobby")?.scrollIntoView()
                    : last
                      ? go(index + 1)
                      : go(index, j + 1)
                }
              >
                {end
                  ? "К запуску"
                  : last
                    ? "Следующая тема"
                    : "Следующий вопрос"}{" "}
                {icon("right")}
              </button>
            </div>
          </section>
        </div>
        <details className="tools">
          <summary>Управление вопросами и темами</summary>
          <div className="row">
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm("Очистить этот вопрос вместе с ответом и вложением?")
                ) {
                  editTheme((v) => ({
                    ...v,
                    questions: v.questions.map((x) =>
                      x === q ? blank(v.id, x.price) : x,
                    ),
                  }));
                }
              }}
            >
              Очистить вопрос
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    "Удалить содержимое темы вместе со всеми её вопросами?",
                  )
                )
                  return;
                if (!initial.classic && index >= 15) {
                  setDraft({
                    ...draft,
                    allThemes: groups.filter((v) => v !== g),
                  });
                  go(index - 1);
                } else {
                  editTheme((v) => ({
                    ...v,
                    title: "",
                    questions: [100, 200, 300, 400, 500].map((n) =>
                      blank(v.id, n),
                    ),
                  }));
                  setJ(0);
                }
              }}
            >
              {!initial.classic && index >= 15
                ? "Удалить запасную тему"
                : "Очистить тему"}
            </button>
            {!initial.classic && (
              <button
                disabled={busy}
                onClick={() => {
                  const themeId = id();
                  setDraft({
                    ...draft,
                    allThemes: [
                      ...groups,
                      {
                        id: themeId,
                        title: "",
                        questions: [100, 200, 300, 400, 500].map((n) =>
                          blank(themeId, n),
                        ),
                      },
                    ],
                  });
                  go(groups.length);
                }}
              >
                Добавить запасную тему
              </button>
            )}
          </div>
        </details>
        <section id="lobby" className="card lobby">
          <h3>Команды · {game.teams.length}/3</h3>
          {game.teams.map((v) => (
            <div key={v.id} className="team row">
              <span
                className={v.connected ? "online" : ""}
                title={v.connected ? "На связи" : "Нет связи"}
              >
                ●
              </span>
              {v.name}
              <button
                aria-label={"Удалить " + v.name}
                onClick={() => remove(v.id)}
              >
                {icon("close")}
              </button>
            </div>
          ))}
          {game.teams.length < 3 && (
            <button className="plain" onClick={testTeam}>
              + Тестовая команда
            </button>
          )}
          <small className="push">{blocked}</small>
          <button
            className="blue"
            disabled={
              !ready || dirty || busy || !connected || !game.teams.length
            }
            onClick={() => start(revision)}
          >
            Начать игру {icon("right")}
          </button>
        </section>
      </main>
      {panel && (
        <Modal
          title={
            panel === "preview"
              ? "Экран зрителей"
              : panel === "price"
                ? "Стоимость вопроса"
                : "Название игры"
          }
          close={() => setPanel(null)}
        >
          {panel === "preview" ? (
            <>
              <div className="screen">
                <b>
                  {g.title || "Тема"} ·{" "}
                  {initial.classic ? "Вопрос " + (j + 1) : q.price + " очков"}
                </b>
                <h2>{q.text || "Текст вопроса"}</h2>
                {media &&
                  !answer &&
                  (media.type === "image" ? (
                    <img src={media.url} alt="Иллюстрация к вопросу" />
                  ) : media.type === "audio" ? (
                    <audio controls src={media.url} />
                  ) : (
                    <video controls src={media.url} />
                  ))}
                {answer && <h3>{q.answer || "Ответ не заполнен"}</h3>}
              </div>
              {!answer && (
                <button className="blue" onClick={() => showAnswer(true)}>
                  Показать ответ
                </button>
              )}
            </>
          ) : (
            <>
              {panel === "title" && <Cover title={value} />}
              <input
                type={panel === "price" ? "number" : "text"}
                maxLength={40}
                aria-label={panel === "title" ? "Название" : "Цена"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              {panel === "price" && !validPrice && (
                <p className="alert">
                  Укажите уникальную целую цену от 1 до 2 147 483 647
                </p>
              )}
              <button
                className="blue"
                disabled={panel === "price" ? !validPrice : !value.trim()}
                onClick={() => {
                  if (panel === "price") editQuestion({ price: +value });
                  else setDraft((prev) => ({ ...prev, title: value.trim() }));
                  setPanel(null);
                }}
              >
                Применить
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
