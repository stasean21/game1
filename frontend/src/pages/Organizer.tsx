const paths = [
  "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  "M7 4v16l13-8Z",
  "M4 12l5 5L20 6",
  "M13 21H3v-2a5 5 0 0 1 10 0v2M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8M15 4a4 4 0 0 1 0 7m1 3q5 0 5 7h-5",
  "M9 5l7 7-7 7",
  "M6 6l12 12M6 18L18 6",
  "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l4 2",
];
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
type Team = { id: string; name: string; size: number | null; score: number };
type Attempt = {
  teamId: string;
  scoreChange?: number;
  reactionMs?: number;
  result?: "CORRECT" | "WRONG";
};
const outcomes = {
  correct: "Верно",
  missed: "Все ошиблись",
  skip: "Пропуск",
  timeout: "Время вышло",
};
type Log = {
  round: number;
  theme: string;
  text: string;
  price?: number;
  openedAt: number;
  closedAt: number;
  attempts: Attempt[];
  outcome: keyof typeof outcomes;
};
type Game = {
  winnerId?: string;
  id: string;
  title: string;
  status: string;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  teams: Team[];
  history: Log[];
  scoreEvents: {
    teamId: string;
    delta: number;
    reason: string;
    round: number | null;
    createdAt: number;
  }[];
};
const colors = ["#1676ef", "#9656eb", "#0ab487", "#ed992d"];
const ink = (i: number) =>
  ({ "--c": colors[i % 4], "--d": colors[(i + 1) % 4] }) as CSSProperties;
const date = (n: number) =>
  new Date(n).toLocaleDateString("ru", { day: "numeric", month: "short" });
const day = (offset: number) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.setDate(d.getDate() + offset);
};
const started = (g: Game) => g.status !== "LOBBY";
const done = (g: Game) => g.status === "GAME_OVER";
const state = (g: Game) => (done(g) ? 1 : started(g) ? 2 : 3);
const labels = ["Все", "Завершена", "Идёт", "Черновик"];
const percent = (n: number, total: number) =>
  total ? Math.round((n * 100) / total) + "%" : "—";
const avg = (ns: number[]) =>
  ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : undefined;
const time = (ms?: number) =>
  ms === undefined
    ? "—"
    : ms < 60000
      ? (ms / 1000).toLocaleString("ru", { maximumFractionDigits: 2 }) + " с"
      : Math.floor(ms / 60000) + " мин";
const lengthMs = (g: Game) =>
  g.finishedAt && g.startedAt ? g.finishedAt - g.startedAt : undefined;
const size = (teams: Team[]) => teams.reduce((n, t) => n + (t.size ?? 0), 0);
const signed = (n: number) => (n > 0 ? "+" + n : String(n));
export function Icon({ i }: { i: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[i]} />
    </svg>
  );
}
export function Tabs({
  names,
  value,
  change,
  nav = false,
}: {
  names: string[];
  value: number;
  change: (i: number) => void;
  nav?: boolean;
}) {
  return (
    <div className={nav ? "nav row" : "tabs row"}>
      {names.map((n, i) => (
        <button
          type="button"
          key={n}
          aria-pressed={i === value}
          className={i === value ? "on" : ""}
          onClick={() => change(i)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
function Card({
  i,
  label,
  value,
  note,
}: {
  i: number;
  label: string;
  value: ReactNode;
  note: string;
}) {
  return (
    <article>
      <div className="row">
        <div className="icon" style={ink(i - 1)}>
          <Icon i={i} />
        </div>
        {label}
      </div>
      <b className="num">{value}</b>
      <small>{note}</small>
    </article>
  );
}
function Activity({
  list,
  period,
  select,
}: {
  list: Game[];
  period: number;
  select: (a: number, b: number) => void;
}) {
  const [metric, set] = useState(0);
  const step = [1, 5, 15][period];
  const keys = metric ? ["Команд", "Участников*"] : ["Запусков", "До финала"];
  const bars = Array.from({ length: period === 0 ? 7 : 6 }, (_, i) => {
    const from = 1 - [7, 30, 90][period] + i * step,
      a = day(from),
      b = day(from + step);
    const games = list.filter(
      (g) => g.startedAt && g.startedAt >= a && g.startedAt < b,
    );
    const teams = games.flatMap((g) => g.teams);
    return {
      a,
      b,
      values: metric
        ? [teams.length, size(teams)]
        : [games.length, games.filter(done).length],
    };
  });
  const scale = Math.max(
    1,
    Math.ceil(Math.max(...bars.flatMap((b) => b.values)) / 4),
  );
  return (
    <section>
      <div className="row">
        <h2>Активность</h2>
        <div className="push">
          <Tabs names={["Игры", "Участники"]} value={metric} change={set} />
        </div>
      </div>
      <div className="row legend">
        {keys.map((k, i) => (
          <span key={k}>
            <i className="key" style={ink(i * 2)} />
            {k}
          </span>
        ))}
        <span className="push">
          {period ? "По " + step + " дней" : "По дням"}
        </span>
      </div>
      <div className="plot">
        <div className="lines">
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} style={{ bottom: n * 25 + "%" }}>
              <span>{n * scale}</span>
            </div>
          ))}
        </div>
        <div className="bars">
          {bars.map(({ a, b, values }) => (
            <button
              key={a}
              onClick={() => select(a, b)}
              title={
                date(a) +
                " · " +
                keys.map((k, i) => k + " " + values[i]).join(", ")
              }
            >
              {values.map((v, i) => (
                <b
                  key={i}
                  style={{ ...ink(i * 2), height: (v * 25) / scale + "%" }}
                />
              ))}
              <small>{date(a)}</small>
            </button>
          ))}
        </div>
      </div>
      {!!metric && <small>* По указанным составам команд</small>}
    </section>
  );
}
function Claim() {
  const [error, warn] = useState("");
  return (
    <details className="claim">
      <summary>Привязать старую игру</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const id = String(new FormData(e.currentTarget).get("code"))
            .trim()
            .toUpperCase();
          const key = localStorage.getItem("hostToken_" + id);
          if (!key)
            return warn("Откройте кабинет в браузере, где создавали игру.");
          try {
            const res = await fetch(
              "/api/games/" + encodeURIComponent(id) + "/claim",
              { method: "POST", headers: { Authorization: "Bearer " + key } },
            );
            if (!res.ok) return warn("Игра недоступна или уже привязана.");
            localStorage.removeItem("hostToken_" + id);
            location.href = "/dashboard?history";
          } catch {
            warn("Проверьте соединение");
          }
        }}
      >
        <label>
          Перенос доступен один раз в браузере ведущего.
          <input name="code" placeholder="Код игры" required maxLength={6} />
        </label>
        {error && <span role="alert">{error}</span>}
        <button>Привязать к моему аккаунту</button>
      </form>
    </details>
  );
}
export function CabinetHeader({
  user,
  logout,
  page,
  navigate,
}: {
  user: { name: string; email: string };
  logout: () => void;
  page: number;
  navigate: (i: number) => void;
}) {
  return (
    <header>
      <nav>
        <div className="row">
          <span className="mark">
            <Icon i={0} />
          </span>
          <strong>Своя игра</strong>
        </div>
        <Tabs
          nav
          names={["Обзор", "Мои игры", "Библиотека", "Аналитика"]}
          value={page}
          change={navigate}
        />
        <div className="row">
          <small className="account" title={user.email}>
            {user.name}
          </small>
          <span className="avatar" title={user.email}>
            {user.name[0].toUpperCase()}
          </span>
          <button onClick={logout}>Выйти</button>
        </div>
      </nav>
    </header>
  );
}

export function Organizer({
  user,
  logout,
}: {
  user: { name: string; email: string };
  logout: () => void;
}) {
  const [games, set] = useState<Game[]>();
  const [failed, fail] = useState(false);
  const [page, go] = useState(
    location.search === "?history"
      ? 1
      : location.search === "?analytics"
        ? 2
        : 0,
  );
  const [period, choose] = useState(1);
  const [filter, status] = useState(0);
  const [search, query] = useState("");
  const [range, between] = useState<number[]>();
  const [current, open] = useState<Game>();
  useEffect(() => {
    let pending: AbortController | undefined;
    function refresh() {
      pending?.abort();
      const controller = (pending = new AbortController());
      fetch("/api/analytics", { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw Error();
          const rows: Game[] = await res.json();
          if (controller.signal.aborted) return;
          set(rows);
          open((previous) => rows.find((g) => g.id === previous?.id));
          fail(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) fail(true);
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      pending?.abort();
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!games)
    return (
      <main>
        {failed ? (
          <button onClick={() => location.reload()}>
            Не удалось загрузить игры. Повторить
          </button>
        ) : (
          "Загрузка…"
        )}
      </main>
    );
  const days = [7, 30, 90][period],
    from = day(1 - days);
  const created = games.filter((g) => g.createdAt >= from);
  const live = games.filter((g) => g.startedAt && g.startedAt >= from);
  const finished = live.filter(done),
    pct = percent(finished.length, live.length);
  const teams = live.flatMap((g) => g.teams);
  const duration = avg(finished.flatMap((g) => lengthMs(g) ?? []));
  function navigate(i: number) {
    go(i);
    between(undefined);
    status(0);
    query("");
  }
  const history = games.filter(
    (g) =>
      (!range ||
        (g.startedAt && g.startedAt >= range[0] && g.startedAt < range[1])) &&
      (!filter || state(g) === filter) &&
      (g.title + " " + g.id)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function rows(list: Game[]) {
    return list.length ? (
      <div className="table">
        <div className="line head">
          {["Название игры", "Создана", "Команды", "Время", "Статус", ""].map(
            (k) => (
              <span key={k}>{k}</span>
            ),
          )}
        </div>
        {list.map((g, i) => (
          <button className="line" key={g.id} onClick={() => open(g)}>
            <span className="row">
              <span className={"mini m" + (i % 3)} style={ink(i)} />
              <strong>{g.title || g.id}</strong>
            </span>
            <span>{date(g.createdAt)}</span>
            <span>{g.teams.length}</span>
            <span>{time(lengthMs(g))}</span>
            <span
              className="pill"
              style={
                {
                  "--ink": ["", "#087450", "#1066cb", "#606a7c"][state(g)],
                  "--bg": ["", "#e3f8ef", "#e5f1ff", "#eef0f4"][state(g)],
                } as CSSProperties
              }
            >
              {labels[state(g)]}
            </span>
            <Icon i={5} />
          </button>
        ))}
      </div>
    ) : (
      <p className="empty">
        {games?.length
          ? "По этим условиям игр нет"
          : "Здесь появятся ваши игры и отчёты"}
      </p>
    );
  }
  return (
    <>
      <CabinetHeader
        user={user}
        logout={logout}
        page={page === 2 ? 3 : page}
        navigate={(i) =>
          i === 2 ? location.assign("/library") : navigate(i === 3 ? 2 : i)
        }
      />
      <main>
        <div className="row top">
          <div>
            <div className="titlebar">
              <h1>{["Обзор игр", "Мои игры", "Аналитика"][page]}</h1>
              <a className="primary" href="/host">
                ＋ Создать игру
              </a>
            </div>
            <p className="muted sub">
              Кабинет организатора ·{" "}
              {page === 1
                ? "Вся история"
                : date(from) + " — " + date(Date.now())}
            </p>
          </div>
          {page !== 1 && (
            <div className="push">
              <Tabs
                names={["7 дней", "30 дней", "90 дней"]}
                value={period}
                change={choose}
              />
            </div>
          )}
        </div>
        {page === 0 ? (
          <>
            <div className="kpis">
              <Card
                i={1}
                label="Создано игр"
                value={created.length}
                note="Включая черновики"
              />
              <Card
                i={2}
                label="Проведено"
                value={live.length}
                note="Запущены за период"
              />
              <Card
                i={3}
                label="Завершено"
                value={finished.length}
                note="Из запущенных за период"
              />
              <Card
                i={4}
                label="Команд"
                value={teams.length}
                note="Участий за период"
              />
            </div>
            <div className="layout">
              <Activity
                list={live}
                period={period}
                select={(a, b) => {
                  navigate(1);
                  between([a, b]);
                }}
              />
              <section>
                <h2>До финала</h2>
                <div className="row donut">
                  <div
                    className="ring"
                    style={{
                      background: live.length
                        ? "conic-gradient(var(--green) " +
                          pct +
                          ",var(--blue) " +
                          pct +
                          ")"
                        : "var(--line)",
                    }}
                  >
                    <div>
                      <b>{pct}</b>
                      <small>завершено</small>
                    </div>
                  </div>
                  <div className="breakdown">
                    {["Завершены", "Идут"].map((k, i) => (
                      <div className="row" key={k}>
                        <i className="key" style={ink(i ? 0 : 2)} />
                        {k}
                        <b className="push">
                          {i ? live.length - finished.length : finished.length}
                        </b>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="note">
                  Завершено {finished.length} из {live.length} запущенных игр.
                  {duration !== undefined && (
                    <>Среднее время до финала — {time(duration)}.</>
                  )}
                </p>
              </section>
            </div>
            <section>
              <div className="row">
                <h2>Последние игры</h2>
                <button className="link push" onClick={() => navigate(1)}>
                  Все игры <Icon i={5} />
                </button>
              </div>
              {rows(created.slice(0, 5))}
            </section>
          </>
        ) : page === 1 ? (
          <section>
            <div className="row">
              <h2>
                {range
                  ? "Запуски за " + date(range[0]) + " — " + date(range[1] - 1)
                  : "История игр"}
              </h2>
              {range && (
                <button
                  className="link push"
                  onClick={() => between(undefined)}
                >
                  Сбросить интервал
                </button>
              )}
            </div>
            <div className="filters">
              <input
                type="search"
                placeholder="Название или код"
                aria-label="Поиск"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
              <Tabs names={labels} value={filter} change={status} />
            </div>
            {rows(history)}
          </section>
        ) : (
          <Analytics games={live} days={days} />
        )}
        {page !== 1 && games.some((g) => started(g) && !g.startedAt) && (
          <p className="note">
            Игры без даты запуска доступны в истории и исключены из статистики
            за период.
          </p>
        )}
        {page === 1 && <Claim />}
        {current && <Report g={current} close={() => open(undefined)} />}
      </main>
    </>
  );
}
function Analytics({ games, days }: { games: Game[]; days: number }) {
  const logs = games.flatMap((g) => g.history);
  const teams = games.flatMap((g) => g.teams);
  const signals = logs.flatMap((q) => q.attempts);
  const attempts = signals.filter((a) => a.result);
  const correct = attempts.filter((a) => a.result === "CORRECT").length;
  const recent = Array.from({ length: days }, (_, i) => day(i - days + 1));
  const themes = new Map<string, Log[]>(),
    prices = new Map<number, Attempt[]>();
  for (const q of logs) {
    if (!themes.has(q.theme)) themes.set(q.theme, []);
    themes.get(q.theme)!.push(q);
    if (q.price !== undefined) {
      if (!prices.has(q.price)) prices.set(q.price, []);
      prices.get(q.price)!.push(...q.attempts.filter((a) => a.result));
    }
  }
  function plot(title: string, data: [string, number][], total: number) {
    return (
      <section>
        <h2>{title}</h2>
        <div className="list">
          {data.map(([label, count], i) => (
            <div className="item" key={label}>
              <div className="row">
                {label}
                <b className="push">
                  {count} · {percent(count, total)}
                </b>
              </div>
              <div className="meter">
                <div
                  style={{
                    ...ink(i),
                    width: total ? percent(count, total) : 0,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }
  return (
    <>
      <div className="kpis">
        <Card
          i={1}
          label="Вопросов"
          value={logs.length}
          note="Закрыто, включая пропуски"
        />
        <Card
          i={3}
          label="Точность"
          value={percent(correct, attempts.length)}
          note="По оценённым попыткам"
        />
        <Card
          i={7}
          label="Реакция"
          value={time(avg(signals.flatMap((a) => a.reactionMs ?? [])))}
          note="От открытия кнопки"
        />
        <Card
          i={4}
          label="Участников"
          value={size(teams) || "—"}
          note={
            teams.some((t) => !t.size)
              ? "Только известные составы"
              : "По составам команд"
          }
        />
      </div>
      <div className="layout">
        {plot(
          "Исходы вопросов",
          Object.entries(outcomes).map(([k, v]) => [
            v,
            logs.filter((q) => q.outcome === k).length,
          ]),
          logs.length,
        )}
        {plot(
          "Ответы команд",
          [
            ["Верные", correct],
            ["Ошибки", attempts.length - correct],
          ],
          attempts.length,
        )}
      </div>
      <section>
        <h2>Точность по стоимости вопроса</h2>
        {!prices.size && (
          <p className="note">Здесь появятся результаты закрытых вопросов.</p>
        )}
        {[...prices]
          .sort(([a], [b]) => a - b)
          .map(([price, aa]) => (
            <div key={price} className="row item">
              {price} очков <small>Попыток · {aa.length}</small>
              <b className="push">
                {percent(
                  aa.filter((a) => a.result === "CORRECT").length,
                  aa.length,
                )}
              </b>
            </div>
          ))}
      </section>
      <div className="layout">
        <section>
          <h2>Популярные темы</h2>
          <p className="muted sub">Количество вопросов и доля решённых</p>
          {[...themes]
            .sort((a, b) => b[1].length - a[1].length)
            .slice(0, 8)
            .map(([name, qs]) => (
              <div key={name} className="row item">
                {name}
                <b className="push">
                  {qs.length} ·{" "}
                  {percent(
                    qs.filter((q) => q.outcome === "correct").length,
                    qs.length,
                  )}
                </b>
              </div>
            ))}
        </section>
        <section>
          <h2>Календарь запусков</h2>
          <div className="days">
            {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {recent.map((a, i) => {
              const n = games.filter(
                (g) =>
                  g.startedAt &&
                  g.startedAt >= a &&
                  g.startedAt < (recent[i + 1] ?? Infinity),
              ).length;
              return (
                <span
                  key={a}
                  title={date(a) + " · запусков " + n}
                  style={{
                    gridColumn: i ? undefined : new Date(a).getDay() || 7,
                    background: n ? "#c5deff" : "#f1f3f8",
                  }}
                >
                  {new Date(a).getDate()}
                  {n > 0 && <b> · {n}</b>}
                </span>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
function Scores({ g }: { g: Game }) {
  const series = g.teams.map((t) => {
    let score = 0;
    return [
      0,
      ...g.scoreEvents.map((e) => (score += e.teamId === t.id ? e.delta : 0)),
    ];
  });
  const max = Math.max(0, ...series.flat()),
    min = Math.min(0, ...series.flat());
  const y = (n: number) => 16 + (120 * (max - n)) / (max - min || 1);
  return (
    <>
      <h3>Счёт после каждой оценки и поправки</h3>
      <svg
        role="img"
        aria-label="Динамика очков команд"
        className="chart"
        viewBox="0 0 640 160"
      >
        {[...new Set([max, 0, min])].map((v) => (
          <g key={v}>
            <text x="0" y={y(v) + 4} fontSize="13" fill="#677182">
              {v}
            </text>
            <path
              d={"M54 " + y(v) + " H635"}
              stroke="#dce2ed"
              strokeDasharray="4 4"
            />
          </g>
        ))}
        {series.map((line, i) => (
          <polyline
            key={i}
            points={line
              .map((v, j) =>
                [54 + (j * 580) / (line.length - 1), y(v)].join(","),
              )
              .join(" ")}
            fill="none"
            stroke={colors[i % 4]}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        ))}
      </svg>
    </>
  );
}
function Report({ g, close }: { g: Game; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const team = (id: string) =>
    g.teams.find((t) => t.id === id)?.name ?? "Команда";
  const changes = g.scoreEvents.filter((e) => e.reason === "MANUAL_ADJUSTMENT");
  const rounds = [
    ...new Set([
      ...g.history.map((q) => q.round),
      ...g.scoreEvents.flatMap((e) => e.round ?? []),
    ]),
  ].sort();
  const winners = g.teams.filter((t) => g.winnerId ? t.id === g.winnerId : t.score === g.teams[0].score);
  return (
    <dialog ref={ref} onClose={close} aria-label="Отчёт об игре">
      <div className="row">
        <h2>{g.title || g.id}</h2>
        <button
          className="push"
          aria-label="Закрыть"
          onClick={() => ref.current?.close()}
        >
          <Icon i={6} />
        </button>
      </div>
      <p className="muted sub">
        {g.id} · {labels[state(g)]} ·{" "}
        {new Date(g.startedAt ?? g.createdAt).toLocaleString("ru")} ·{" "}
        {time(lengthMs(g))}
      </p>
      {done(g) && winners.length > 0 && (
        <h3 className="sub">
          {winners.length > 1 ? "Ничья" : "Победитель"} ·{" "}
          {winners.map((t) => t.name).join(", ")}
        </h3>
      )}
      <div className="ranking">
        {g.teams.map((t, i) => (
          <div key={t.id} style={ink(i)}>
            {1 + g.teams.filter((x) => x.score > t.score).length}. {t.name}
            <b>{t.score}</b>
            <small>Участников · {t.size ?? "—"}</small>
          </div>
        ))}
      </div>
      {!!g.scoreEvents.length && <Scores g={g} />}
      {rounds.map((r) => (
        <details className="review" key={r}>
          <summary>
            {r === 4 ? "Финал · изменение счёта" :
              <>Раунд {r} · вопросов закрыто {g.history.filter((q) => q.round === r).length}</>}
          </summary>
          <div className="ranking">
            {g.teams.map((t, i) => (
              <div key={t.id} style={ink(i)}>
                {t.name}
                <b>
                  {signed(
                    g.scoreEvents
                      .filter((e) => e.round === r && e.teamId === t.id)
                      .reduce((n, e) => n + e.delta, 0),
                  )}
                </b>
              </div>
            ))}
          </div>
          {g.history
            .filter((q) => q.round === r)
            .map((q, i) => (
              <div key={i} className="event">
                <strong>
                  {q.theme} · {q.price} · {outcomes[q.outcome]} ·{" "}
                  {time(q.closedAt - q.openedAt)}
                </strong>
                <p className="muted">{q.text}</p>
                {q.attempts.map((a, k) => (
                  <p key={k} className="sub">
                    {k === 0 ? "Первое нажатие" : "Далее"} · {team(a.teamId)} ·{" "}
                    {time(a.reactionMs)} ·{" "}
                    {a.scoreChange === undefined
                      ? "Без оценки"
                      : signed(a.scoreChange)}
                  </p>
                ))}
              </div>
            ))}
        </details>
      ))}
      {!!changes.length && (
        <details className="review">
          <summary>Поправки ведущего · {changes.length}</summary>
          {changes.map((e, i) => (
            <div className="event" key={i}>
              {new Date(e.createdAt).toLocaleTimeString("ru")} ·{" "}
              {team(e.teamId)} · {signed(e.delta)}
            </div>
          ))}
        </details>
      )}
      {started(g) && !g.startedAt && (
        <p className="note">
          Для старой партии доступна только сохранённая часть истории.
        </p>
      )}
      <div className="review">
        <a className="primary" href={"/host/" + g.id}>
          {done(g)
            ? "Открыть итоги"
            : started(g)
              ? "Продолжить игру"
              : "Открыть черновик"}
        </a>
      </div>
    </dialog>
  );
}
