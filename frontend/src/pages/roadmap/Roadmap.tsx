import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { chapters, versions, workflow } from "./development";
import { entries, statuses, totals, type Entry } from "./catalog";
import "./roadmap.css";

const paths = {
  chart: "M4 20V10m5 10V4m6 16V8m5 12v-6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  spark: "M10 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2Zm8-1v6m-3-3h6",
  back: "M20 12H4m7-7-7 7 7 7",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  down: "m6 9 6 6 6-6",
  all: "m7 8 5-5 5 5M7 16l5 5 5-5",
  base: "m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5",
  lobby: "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 20v-1a7 5 0 0 1 14 0v1M17 5q5 3 0 6m1 4q4 1 3 5",
  editor: "M12 20H4V4h10M4 20h15v-7m-10 2 1-4L19 2l3 3-9 9Z",
  round: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  buzz: "M14 2 4 14h7l-1 8 10-12h-7z",
  score: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H3q0 6 5 6m9-6h4q0 6-5 6m-4 2v6m-4 0h8",
  media: "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.1",
  data: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  future: "M5 22V4c6-5 8 4 15 0v11c-7 4-9-5-15 0",
};
function Icon({ name }: { name: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name as keyof typeof paths]} />
    </svg>
  );
}

const counts = totals(entries);
const groups = chapters.map((chapter, i) => {
  const items = entries.filter((a) => a.chapter === i + 1);
  return { ...chapter, number: i + 1, total: items.length, counts: totals(items) };
});
const colors = ["#087fff", "#ffad22", "#a99af7"];
const normalize = (s: string) => s.toLowerCase().replace(/ё/g, "е");
const searchText = new Map(entries.map((a) => [a.id, normalize(Object.values(a).join(" "))]));
const columns = { title: "Функция", section: "Раздел", status: "Статус" };
type Column = keyof typeof columns;

function Progress({ onFilter }: { onFilter: (status: string) => void }) {
  return (
    <section>
      <div className="line">
        <h2>Готовность по пунктам</h2>
        <span className="muted">
          {counts[0]} из {entries.length}
        </span>
      </div>
      <div className="overview">
        <svg width="184" height="184" viewBox="0 0 184 184" aria-hidden="true">
          {counts.map((n, i) => {
            const start = (counts.slice(0, i).reduce((a, b) => a + b, 0) / entries.length) * 100;
            return (
              <circle
                key={i}
                cx="92"
                cy="92"
                r="82"
                fill="none"
                strokeWidth="17"
                stroke={colors[i]}
                pathLength="100"
                strokeDasharray={Math.max(0, (n / entries.length) * 100 - 0.4) + " 100"}
                strokeDashoffset={-start - 0.2}
              />
            );
          })}
        </svg>
        <strong>{Math.round((counts[0] / entries.length) * 100)}%</strong>
        <span className="muted">пунктов готово</span>
      </div>
      <div className="legend">
        {statuses.map((status, i) => (
          <button key={status} onClick={() => onFilter(status)}>
            <b>{counts[i]}</b>
            <i className="dot" style={{ background: colors[i] }} />
            {status}
          </button>
        ))}
      </div>
    </section>
  );
}

function Chart({ onSelect }: { onSelect: (n: number) => void }) {
  const [relative, setRelative] = useState(false);
  const [page, setPage] = useState(0);
  const start = page * 9;
  const slice = groups.slice(start, start + 9);
  const top = relative ? 100 : Math.ceil(Math.max(...slice.map((g) => g.total)) / 4) * 4;
  return (
    <section>
      <div className="line">
        <h2>По разделам</h2>
        <div className="segment">
          {["Пункты", "Готово, %"].map((label, i) => (
            <button key={label} aria-pressed={relative === !!i} onClick={() => setRelative(!!i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="plot" key={page}>
        <div id="chart">
          {[0, 1, 2, 3, 4].map((t) => (
            <div key={t} className="tick" style={{ bottom: t * 25 + "%" }}>
              <span>{(t * top) / 4}</span>
            </div>
          ))}
          {slice.map((g) => {
            const height = relative ? 100 : (g.total / top) * 100;
            const label = g.title + " · " + g.counts.map((n, i) => statuses[i] + " " + n).join(", ");
            return (
              <button
                className="bar"
                key={g.number}
                title={label}
                aria-label={label}
                onClick={() => onSelect(g.number)}
              >
                <span className="col" style={{ height: height + "%" }}>
                  {g.counts.map((n, i) => n > 0 && <i key={i} style={{ flex: n, background: colors[i] }} />)}
                </span>
                <b style={{ bottom: "calc(" + height + "% + 6px)" }}>
                  {relative ? Math.round((g.counts[0] / g.total) * 100) + "%" : g.total}
                </b>
                <small>{g.short}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="pager">
        <button aria-label="Предыдущие разделы" disabled={!page} onClick={() => setPage(page - 1)}>
          ←
        </button>
        Разделы {start + 1}–{start + slice.length} из {groups.length}
        <button
          aria-label="Следующие разделы"
          disabled={start + 9 >= groups.length}
          onClick={() => setPage(page + 1)}
        >
          →
        </button>
      </div>
    </section>
  );
}

function Task({ item, expanded, toggle }: { item: Entry; expanded: boolean; toggle: () => void }) {
  const status = statuses.indexOf(item.status);
  const planned = status === 2;
  return (
    <article>
      <button className="grid task" aria-expanded={expanded} onClick={toggle}>
        <span className="title">
          {item.title}
          {item.priority && <small className="priority">{item.priority} приоритет</small>}
        </span>
        <span className="group">
          <Icon name={chapters[item.chapter - 1].icon} />
          {item.section}
        </span>
        <span className={"badge status" + status}>
          <i className="dot" />
          {item.status}
        </span>
        <Icon name="down" />
      </button>
      {expanded && (
        <div className="detail">
          <p className="muted">
            {item.id}
            {item.version && " · Предлагаемая версия " + item.version}
          </p>
          <p>{item.intro}</p>
          <p>
            <b>{planned ? "Как сделать" : "Как устроено"}</b> · {item.detail}
          </p>
          <p>
            <b>{planned ? "Как проверить" : "Следующий шаг"}</b> · {item.next}
          </p>
          {item.source && <code>{item.source}</code>}
        </div>
      )}
    </article>
  );
}

export default function Roadmap() {
  const search = useRef<HTMLInputElement>(null);
  const catalog = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [filter, setFilter] = useState("Все");
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [sort, setSort] = useState<{ key: Column; direction: number }>();
  const reference = chapter > groups.length;
  useEffect(() => {
    const title = document.title;
    document.title = "Дорожная карта · Своя игра";
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.title = title;
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  function select(n = 0, status = "Все", release = "", scroll = true) {
    setChapter(n);
    setFilter(status);
    setVersion(release);
    setQuery("");
    setMenu(false);
    if (scroll) requestAnimationFrame(() => catalog.current?.scrollIntoView());
    else window.scrollTo(0, 0);
  }
  const words = normalize(query.trim()).split(/\s+/);
  const rows = entries.filter(
    (a) =>
      (!chapter || a.chapter === chapter) &&
      (!version || a.version === version) &&
      (filter === "Все" || a.status === filter) &&
      words.every((w) => searchText.get(a.id)?.includes(w)),
  );
  const priorityOrder: Record<string, number> = { Критический: 0, Высокий: 1, Средний: 2 };
  const weight = (a: Entry) => (a.status === "Готово" ? 5 : (priorityOrder[a.priority] ?? 4));
  rows.sort((a, b) =>
    sort ? sort.direction * a[sort.key].localeCompare(b[sort.key], "ru") : weight(a) - weight(b),
  );
  const openAll = rows.every((a) => expanded.includes(a.id));
  const current = chapters[chapter - 1];
  const title =
    chapter === 18
      ? "Версии"
      : chapter === 19
        ? "Порядок работы"
        : (current?.title ?? (query ? "Результаты поиска" : "Все пункты"));
  const navButton = (n: number, name: string, icon: string, total?: number) => (
    <button
      key={n}
      aria-current={chapter === n && filter === "Все" && !query && !version ? "page" : undefined}
      onClick={() => select(n, "Все", "", n !== 0)}
    >
      <Icon name={icon} />
      {name}
      <small>{total}</small>
    </button>
  );

  return (
    <div className="road">
      {menu && <button className="shade" aria-label="Закрыть меню" onClick={() => setMenu(false)} />}
      <aside className={menu ? "open" : ""}>
        <div className="brand">
          <span className="logo">
            <Icon name="chart" />
          </span>
          Своя игра
        </div>
        <nav aria-label="Дорожная карта">
          {navButton(0, "Обзор", "round")}
          <button onClick={() => select()}>
            <Icon name="all" />
            Все пункты<small>{entries.length}</small>
          </button>
          <button onClick={() => select(0, "Частично")}>
            <Icon name="buzz" />
            Частично готово<small>{counts[1]}</small>
          </button>
          {navButton(18, "Версии", "future", versions.length)}
          {navButton(19, "Порядок работы", "editor")}
          <h4>Разделы</h4>
          {groups.map((g) => navButton(g.number, g.title, g.icon, g.total))}
        </nav>
        <Link to="/host">
          <Icon name="back" />К панели ведущего
        </Link>
      </aside>
      <main>
        <button className="openNav" onClick={() => setMenu(true)}>
          <Icon name="round" />
          Разделы
        </button>
        <header>
          <div>
            <h1>Дорожная карта</h1>
            <p>
              {chapters.length} разделов · {entries.length} пунктов · {counts[1] + counts[2]} осталось
              завершить
            </p>
          </div>
          <label>
            <Icon name="search" />
            <input
              ref={search}
              type="search"
              aria-label="Поиск по проекту"
              placeholder="Поиск по проекту"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setChapter(0);
                setFilter("Все");
                setVersion("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") catalog.current?.scrollIntoView();
              }}
            />
            <kbd>⌘ K</kbd>
          </label>
        </header>
        <div className="cards">
          <Progress onFilter={(s) => select(0, s)} />
          <Chart onSelect={(n) => select(n)} />
        </div>
        <p className="caption">
          «Готово» означает, что функция есть в коде. Процент учитывает число пунктов без оценки трудоёмкости.
          Версии и приоритеты предварительные.
        </p>
        <section ref={catalog} id="catalog">
          <div className="line">
            <h2>
              {title} {!reference && <span className="count">{rows.length}</span>}
            </h2>
            {!reference && (
              <div className="segment">
                {["Все", ...statuses].map((s) => (
                  <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
          {chapter === 18 ? (
            <>
              <p className="caption">
                Предлагаемые этапы без сроков. Выберите версию, чтобы увидеть связанные задачи.
              </p>
              {versions.map(([v, name, goal]) => (
                <button className="release" key={v} onClick={() => select(0, "Все", v)}>
                  <b>{v}</b>
                  <span>
                    <strong>{name}</strong>
                    {goal}
                  </span>
                </button>
              ))}
            </>
          ) : chapter === 19 ? (
            <ol>
              {workflow.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : (
            <>
              {current && <p className="caption">{current.goal}</p>}
              <div className="line controls">
                <select
                  aria-label="Предлагаемая версия"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                >
                  <option value="">Все версии</option>
                  {versions.map(([v, name]) => (
                    <option key={v} value={v}>
                      {v} · {name}
                    </option>
                  ))}
                </select>
                {(chapter > 0 || query || filter !== "Все" || version) && (
                  <button onClick={() => select()}>Сбросить фильтры</button>
                )}
                {rows.length > 0 && (
                  <button onClick={() => setExpanded(openAll ? [] : rows.map((a) => a.id))}>
                    <Icon name="all" />
                    {openAll ? "Свернуть всё" : "Раскрыть всё"}
                  </button>
                )}
              </div>
              <div className="table">
                <div className="columns grid">
                  {(Object.keys(columns) as Column[]).map((key) => (
                    <button
                      key={key}
                      onClick={() => setSort({ key, direction: sort?.key === key ? -sort.direction : 1 })}
                    >
                      {columns[key]} {sort?.key === key ? (sort.direction === 1 ? "↑" : "↓") : "↕"}
                    </button>
                  ))}
                </div>
                {rows.map((item) => (
                  <Task
                    key={item.id}
                    item={item}
                    expanded={expanded.includes(item.id)}
                    toggle={() =>
                      setExpanded((prev) =>
                        prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
                      )
                    }
                  />
                ))}
                {!rows.length && <p className="empty">По вашему запросу ничего не найдено</p>}
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
