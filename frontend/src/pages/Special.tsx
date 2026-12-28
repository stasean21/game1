import { useState } from "react";
import type { PublicGameState as Game } from "../types";
export type Send = (decision: {
  command: "bid" | "pass" | "award" | "transfer" | "risk" | "hint";
  teamId?: string;
  from?: string;
  amount?: number;
}) => void;
export function Special({ game, send }: { game: Game; send: Send }) {
  const { teams } = game;
  const q = game.currentQuestion!;
  const [from, select] = useState(teams[0]?.id);
  const min = q.leader ? q.price + 100 : q.price;
  const canBid = (t: Game["teams"][number]) =>
    t.id !== q.leader &&
    !q.passed?.includes(t.id) &&
    Math.max(t.score, q.price) >= min;
  const bag = q.mode === "Кот в мешке";
  return (
    <div className="special">
      {q.mode === "Аукцион" ? (
        <>
          <p>
            Записывайте устные ставки с шагом 100. Максимум — счёт команды или
            номинал, если он выше. Пас окончательный. При тайм-ауте ставка
            сгорает.
          </p>
          {teams.map((t) => (
            <form
              key={t.id}
              onSubmit={(e) => {
                e.preventDefault();
                send({
                  command: "bid",
                  teamId: t.id,
                  amount: Number(new FormData(e.currentTarget).get("amount")),
                });
              }}
            >
              <b>{t.name}</b>
              {canBid(t) ? (
                <>
                  <input
                    aria-label={"Ставка · " + t.name}
                    key={min}
                    type="number"
                    name="amount"
                    required
                    min={min}
                    step={100}
                    max={Math.max(t.score, q.price)}
                    defaultValue={min}
                  />
                  <button className="blue">Ставка</button>
                  <button
                    type="button"
                    onClick={() => send({ command: "pass", teamId: t.id })}
                  >
                    Пас
                  </button>
                </>
              ) : (
                <span>
                  {t.id === q.leader
                    ? "Лидер · " + q.price
                    : q.passed?.includes(t.id)
                      ? "Пас"
                      : "Недостаточно очков"}
                </span>
              )}
            </form>
          ))}
          {q.leader && !teams.some(canBid) && (
            <button className="blue" onClick={() => send({ command: "award" })}>
              Открыть вопрос
            </button>
          )}
        </>
      ) : (
        <>
          {bag ? (
            <label>
              Кто передаёт вопрос?{" "}
              <select value={from} onChange={(e) => select(e.target.value)}>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>
              Подтвердите ставку команды. При нулевом или отрицательном счёте
              ставка равна цене вопроса. При тайм-ауте ставка сгорает.
            </p>
          )}
          {teams
            .filter((t) => !bag || t.id !== from)
            .map((t) => (
              <button
                key={t.id}
                className="blue"
                onClick={() =>
                  send({
                    command: bag ? "transfer" : "risk",
                    from,
                    teamId: t.id,
                  })
                }
              >
                {bag ? "Передать · " : "Ва-банк · "}
                {t.name} · {bag || t.score <= 0 ? q.price : t.score}
              </button>
            ))}
        </>
      )}
      {teams.length < (bag ? 2 : 1) && (
        <p>Недостаточно команд. Пропустите вопрос.</p>
      )}
    </div>
  );
}
export function Note({ game: g }: { game: Game }) {
  const q = g.currentQuestion!;
  const leader = g.teams.find((t) => t.id === q.leader);
  return (
    <div className="questionNote">
      {q.mode && g.status !== "QUESTION_OPENED" && (
        <b>
          {q.mode}
          {q.stage ? " · " + q.stage + " из 3" : ""}
        </b>
      )}
      {leader && (
        <b>
          {g.status === "QUESTION_OPENED" ? "Лидер торгов" : "Право ответа"} ·{" "}
          {leader.name}
        </b>
      )}
      {q.hintVisible && <div>Подсказка · {q.hint}</div>}
      {q.totals && (
        <div>
          Итоги блица ·{" "}
          {q.totals
            .map((t) => t.name + " " + (t.delta > 0 ? "+" : "") + t.delta)
            .join("　")}
        </div>
      )}
    </div>
  );
}
