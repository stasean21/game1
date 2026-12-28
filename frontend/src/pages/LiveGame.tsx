import {Final} from "./Final";
import { ScreenControls } from "./ScreenMedia";
import { Special, Note, type Send } from "./Special";
import { useRef, type CSSProperties } from "react";
import type { PublicGameState as Game } from "../types";
import "./live.css";

const paths = [
  "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  "M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 18v3m-4 0h8",
  "M6 10h12q2 0 2 2v8q0 2-2 2H6q-2 0-2-2v-8q0-2 2-2M8 10V7a4 4 0 1 1 8 0v3",
  "M4 12l5 5L20 6",
  "M6 6l12 12M6 18L18 6",
  "M4 16l8-13 8 13-8-4zM12 16v5",
  "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M5 10C-7 23 25 14 22 7q-1-2-5-1",
  "M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z",
  "M2 9q3-4 7 0t7 0q3-3 6-1M2 15q3-4 7 0t7 0q3-3 6-1",
];
const planet = (
  <svg className="art" viewBox="0 0 270 205" fill="none" stroke="#96bef7">
    <g transform="rotate(-26 150 100)">
      <circle cx="150" cy="100" r="52" fill="#dfedff" stroke="none" />
      <path
        d="M101 82q40 15 98 0M105 128q40 10 90 0"
        stroke="white"
        strokeWidth="5"
      />
      <ellipse cx="150" cy="100" rx="100" ry="17" strokeWidth="2" />
      <ellipse cx="150" cy="100" rx="115" ry="25" opacity=".55" />
    </g>
    <path d="M47 61v16m-8-8h16m145 81v12m-6-6h12" strokeWidth="2" />
    <circle cx="82" cy="47" r="3" fill="#96bef7" />
  </svg>
);
export function Icon({ i }: { i: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[i]} />
    </svg>
  );
}
export function Avatar({ i, badge }: { i: number; badge?: Game["teams"][number]["badge"] }) {
  if (badge) return <div aria-hidden="true" className="avatar" style={{ "--fg": badge.color, "--bg": badge.color + "18" } as CSSProperties}>{badge.avatar}</div>;
  const c = ["#8658ed", "#187afa", "#ed8012", "#0bb2a5"][i % 4];
  return (
    <div
      className="avatar"
      style={{ "--fg": c, "--bg": c + "18" } as CSSProperties}
    >
      <Icon i={5 + (i % 4)} />
    </div>
  );
}
export const fmt = (n: number) => n.toLocaleString("ru-RU");
export const clock = (n: number) =>
  [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, "0")).join(":");
export function outcome(g: Game) {
  const q = g.currentQuestion;
  switch (q?.outcome) {
    case "correct":
      return (
        "«" +
        g.teams.find((t) => t.id === q.answeringTeamId)?.name +
        "» ответила верно"
      );
    case "missed":
      return q.leader ? "Команда ответила неверно" : "Все команды ошиблись";
    case "skip":
      return "Вопрос пропущен";
    case "timeout":
      if (q.leader && (q.mode === "Аукцион" || q.mode === "Ва-банк"))
        return "Время вышло · −" + q.price;
      return q.excludedTeamIds.length
        ? "Время вышло · Верного ответа нет"
        : "Время вышло";
  }
}
export function Turn({g}:{g:Game}) {
  const who=g.teams.find(t=>t.id===g.turnTeamId);
  const next=g.teams.find(t=>t.id===g.nextTeamId);
  const selecting=g.status==="THEME_SELECTION";
  if(!selecting && !who)return null;
  return <div className="turnInfo" aria-live="polite">
    <strong>{who ? <>{selecting?"Тему":"Вопрос"} выбирает <b>«{who.name}»</b></> : "Темы выбраны"}</strong>
    {selecting && <small>{g.currentRoundThemes.length} из 5 тем{next && " · Далее «"+next.name+"»"}</small>}
  </div>;
}

export function Standings({g}:{g:Game}){
  return <table className="roundTable">
    <caption>Раунд {g.currentRound} завершён</caption>
    <thead><tr><th>Место</th><th>Команда</th><th>За раунд</th><th>Всего</th></tr></thead>
    <tbody>{g.standings?.map(({teamId,rank,delta})=>{
      const team=g.teams.find(t=>t.id===teamId);
      return team && <tr key={team.id}><td>{rank}</td><th scope="row">{team.name}</th>
      <td className={delta<0?"loss":delta>0?"gain":""}>{delta>0?"+":""}{fmt(delta)}</td>
      <td>{fmt(team.score)}</td></tr>
    })}</tbody>
  </table>
}

export function Board({ g, open }: { g: Game; open?: (id: string) => void }) {
  return (
    <>
      {g.currentRoundThemes.map((t) => (
        <div key={t.id} className="grid">
          <b>{t.title}</b>
          {[...t.questions]
            .sort((a, b) => a.price - b.price)
            .map((q) => {
              const used = q.status !== "AVAILABLE";
              return open ? (
                <button key={q.id} disabled={used} onClick={() => open(q.id)}>
                  {used ? "—" : q.price}
                </button>
              ) : (
                <span key={q.id} className={used ? "used" : ""}>
                  {used ? "—" : q.price}
                </span>
              );
            })}
        </div>
      ))}
    </>
  );
}
function Scores({
  g,
  adjust,
}: {
  g: Game;
  adjust: (id: string, delta: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const best = Math.max(1, ...g.teams.map((t) => Math.abs(t.score)));
  return (
    <aside>
      <div className="row">
        <h3>Команды</h3>
        {!g.final && <button
          className="plain push"
          onClick={() => dialog.current?.showModal()}
        >
          Изменить счёт
        </button>}
      </div>
      <div className="teams">
        {[...g.teams]
          .sort((a, b) => b.score - a.score)
          .map((t) => {
            const i = g.teams.indexOf(t);
            const live =
              g.status === "PLAYER_ANSWERING" &&
              g.currentQuestion?.answeringTeamId === t.id;
            return (
              <div key={t.id} className="row team">
                <Avatar i={i} badge={t.badge} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className={"row " + (live ? "live" : "")}>
                    <b>{t.name}</b>
                    {live && <Icon i={0} />}
                    <strong className="push">{fmt(t.score)}</strong>
                  </div>
                  <div className="track">
                    <div
                      style={{
                        width: (Math.abs(t.score) / best) * 100 + "%",
                        background:
                          t.score < 0
                            ? "#d12535"
                            : ["#8658ed", "#187afa", "#ed8012"][i],
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
      </div>
      <div className="history">
        <h3>Последние ответы</h3>
        {!g.recentAnswers?.length && <small>Пока нет ответов</small>}
        {g.recentAnswers?.map((e, i) => (
          <div className="row event" key={i}>
            <span className={e.delta > 0 ? "positive" : "negative"}>
              <Icon i={e.delta > 0 ? 3 : 4} />
            </span>
            {g.teams.find((t) => t.id === e.teamId)?.name}
            <b className={"push " + (e.delta > 0 ? "positive" : "negative")}>
              {e.delta > 0 ? "+" : ""}
              {e.delta}
            </b>
          </div>
        ))}
      </div>
      <dialog ref={dialog} aria-label="Изменить счёт">
        <h3>Изменить счёт</h3>
        {g.teams.map((t) => (
          <div className="row" key={t.id}>
            <span>{t.name}</span>
            <b className="push">{fmt(t.score)}</b>
            {[-100, 100].map((d) => (
              <button key={d} onClick={() => adjust(t.id, d)}>
                {d > 0 ? "+100" : "−100"}
              </button>
            ))}
          </div>
        ))}
        <button className="blue" onClick={() => dialog.current?.close()}>
          Готово
        </button>
      </dialog>
    </aside>
  );
}
type Props = {
  g: Game;
  connected: boolean;
  error: string | null;
  seconds: number;
  display: () => void;
  open: (id: string) => void;
  adjust: (id: string, d: number) => void;
  correct: () => void;
  wrong: () => void;
  send: Send;
  review: (action: "closeQuestion" | "showAnswer" | "finishQuestion") => void;
  toggle: (id: string) => void;
  selected: string[];
  start: () => void;
  next: () => void;
  again: () => void;
  onFinal:(action:string,id?:string)=>void;
  controlMedia: (action:"play"|"pause") => void;
  children: React.ReactNode;
};
export function LiveGame({
  g,
  connected,
  error,
  seconds,
  display,
  open,
  adjust,
  correct,
  wrong,
  send,
  review,
  toggle,
  selected,
  start,
  next,
  again,
  onFinal,
  controlMedia,
  children,
}: Props) {
  const q = g.currentQuestion;
  const cells = g.currentRoundThemes.flatMap((t) => t.questions);
  const done = cells.filter(
    (c) => c.status !== "AVAILABLE" && c.id !== q?.id,
  ).length;
  const answering = g.teams.findIndex((t) => t.id === q?.answeringTeamId);
  const revealed = g.status === "ANSWER_REVEALED";
  const last = done + 1 === cells.length;
  const final = g.status === "GAME_OVER";
  const leaders = g.teams.filter(
    (t) => g.final?.winner?t.id===g.final.winner:t.score === Math.max(...g.teams.map((t) => t.score)),
  );
  const paused = Math.max(
    0,
    Math.ceil(((q?.deadline ?? 0) - (q?.buzzedAt ?? 0)) / 1000),
  );
  return (
    <div className="live-host">
      <header>
        <nav>
          <div className="logo">
            <Icon i={0} />
          </div>
          <a
            href="/dashboard"
            style={{ color: "inherit", textDecoration: "none" }}
            title="В кабинет"
          >
            <strong>Своя игра</strong>
          </a>
          <span className="role">Ведущий · {g.gameId}</span>
          <small className="push">
            <i
              className="dot"
              style={{ background: connected ? undefined : "#dc343c" }}
            />
            {connected ? "На связи" : "Нет связи"}
          </small>
          <button onClick={display} aria-label="Экран зрителей">
            <Icon i={1} />
            <span>Экран зрителей</span>
          </button>
        </nav>
      </header>
      <main>
        <div className="top row">
          <h1>
            {g.final?"Финал":<>Раунд {g.currentRound} <span>из {g.roundsCount}</span></>}
          </h1>
          {!g.final && g.status !== "THEME_SELECTION" && (
            <div className="push row small">
              {q ? "Вопрос " + (done + 1) : "Сыграно " + done} из {cells.length}
              <div className="meter">
                {cells.map((c, i) => (
                  <i
                    key={c.id}
                    className={i < done ? "done" : i === done && q ? "now" : ""}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="negative">
            {error}
          </p>
        )}
        <div className="layout">
          <article className={q ? "" : "board"}>
            {g.status === "THEME_SELECTION" && (
              <>
                <Turn g={g}/>
                <div className="topics">
                  {g.availableThemes.map((t) => (
                    <button
                      aria-pressed={selected.includes(t.id)}
                      disabled={
                        !connected || selected.includes(t.id) || selected.length === 5
                      }
                      key={t.id}
                      onClick={() => toggle(t.id)}
                    >
                      {t.title}
                    </button>
                  ))}
                </div>
                <div className="themeActions">
                  <button disabled={!connected || !selected.length} onClick={()=>toggle(selected[selected.length-1])}>Отменить выбор</button>
                  <button className="blue" disabled={!connected || selected.length!==5} onClick={start}>Начать раунд →</button>
                </div>
              </>
            )}
            {g.status === "ROUND_BOARD" && (
              <>
                {g.turnTeamId?<Turn g={g}/>:<h3>Выберите вопрос</h3>}
                <Board g={g} open={open} />
              </>
            )}
            {g.status==="FINAL"&&<Final g={g} host={onFinal} offline={!connected}/>}
            {g.status === "ROUND_BREAK" && <>
              <h3>Перерыв</h3>
              <Standings g={g}/>
              <button className="blue next" disabled={!connected} onClick={next}>Перейти к выбору тем →</button>
            </>}
            {final && (
              <>
                <h3>Игра завершена</h3>
                <h1>
                  {leaders.length > 1 ? "Ничья" : "Победитель"}{" "}
                  · {leaders.map((t) => t.name).join(", ")}
                </h1>
                <button className="blue next" onClick={again}>
                  Новая игра
                </button>
              </>
            )}
            {q && (
              <>
                <div className="hero">
                  {/космос|астроном/i.test(q.themeTitle) && planet}
                  <div className="row theme">
                    {q.themeTitle}
                    <span className="badge">{q.price} очков</span>
                  </div>
                  <Note game={g} />
                  {q.difficulty && <small>Сложность · {q.difficulty}</small>}
                  <h2 className="question">{q.text}</h2>
                  {q.media?.type === "image" && (
                    <img
                      className="media"
                      src={q.media.url}
                      alt="Иллюстрация к вопросу"
                    />
                  )}
                  {q.media && q.media.type !== "image" && !revealed && (
                    <ScreenControls key={JSON.stringify([g.gameId,q.id,q.stage,q.media.url])} gameId={g.gameId} questionId={q.id} media={q.media} control={controlMedia} connected={connected}/>
                  )}
                  {g.status !== "BUZZER_OPEN" &&
                    g.status !== "QUESTION_OPENED" && (
                      <div className={"answer " + (revealed ? "visible" : "")}>
                        <small className="row">
                          <Icon i={revealed ? 1 : 2} />
                          Правильный ответ ·{" "}
                          {revealed ? "виден зрителям" : "только вам"}
                        </small>
                        <b>{q.answer}</b>
                        {q.aliases && <p>Также принимается · {q.aliases}</p>}
                        {q.explanation && <p>{q.explanation}</p>}
                      </div>
                    )}
                </div>
                <section className="actions">
                  {g.status === "QUESTION_OPENED" && (
                    <>
                      <Special game={g} send={send} />
                      <button
                        className="skip"
                        onClick={() => review("closeQuestion")}
                      >
                        Пропустить вопрос
                      </button>
                    </>
                  )}
                  {g.status === "BUZZER_OPEN" && q.hint && !q.hintVisible && (
                    <button onClick={() => send({ command: "hint" })}>
                      Показать подсказку · {q.hint}
                    </button>
                  )}
                  {g.status === "BUZZER_OPEN" && (
                    <>
                      <div className="row">
                        <h3>Ждём нажатия</h3>
                        <div
                          className={
                            "clock push " + (seconds <= 5 ? "urgent" : "")
                          }
                        >
                          {clock(seconds)}
                        </div>
                      </div>
                      <div className="timer">
                        <div
                          style={{
                            width:
                              Math.min(
                                100,
                                (seconds / (q.questionTimeLimitSeconds ?? 30)) *
                                  100,
                              ) + "%",
                          }}
                        />
                      </div>
                      <button
                        className="skip"
                        onClick={() => review("closeQuestion")}
                      >
                        Пропустить вопрос
                      </button>
                    </>
                  )}
                  {g.status === "PLAYER_ANSWERING" && (
                    <>
                      <div className="row">
                        <Avatar i={answering} badge={g.teams[answering]?.badge} />
                        <div>
                          <small>Отвечает команда</small>
                          <h2>{g.teams[answering]?.name}</h2>
                        </div>
                        <small className="push">
                          Пауза<b className="frozen">{clock(paused)}</b>
                        </small>
                      </div>
                      <div className="buttons">
                        <button className="good" onClick={correct}>
                          <Icon i={3} />
                          Верно <span>+{q.price}</span>
                        </button>
                        <button className="bad" onClick={wrong}>
                          <Icon i={4} />
                          Неверно <span>−{q.price}</span>
                        </button>
                      </div>
                    </>
                  )}
                  {q.outcome && (
                    <>
                      <div className="row">
                        <h3 className="outcome">{outcome(g)}</h3>
                        {q.outcome === "correct" && (
                          <h3 className="positive push">+{q.price}</h3>
                        )}
                      </div>
                      {revealed ? (
                        <button
                          className="blue next"
                          onClick={(event) => {
                            if (event.detail <= 1) review("finishQuestion");
                          }}
                        >
                          {q.stage && q.stage < 3
                            ? "Следующий вопрос блица"
                            : last
                              ? g.currentRound === g.roundsCount
                                ? g.availableThemes.length===5&&g.teams.some(t=>t.score>0)?"Перейти к финалу":"Завершить игру"
                                : "Завершить раунд"
                              : "Выбрать вопрос"}{" "}
                          →
                        </button>
                      ) : (
                        <button
                          className="blue next"
                          onClick={() => review("showAnswer")}
                        >
                          <Icon i={1} />
                          Показать ответ
                        </button>
                      )}
                    </>
                  )}
                </section>
              </>
            )}
          </article>
          <Scores g={g} adjust={adjust} />
        </div>
        {children}
      </main>
    </div>
  );
}
