import { useState, useRef } from "react";
import type { PublicGameState } from "../types";
import { useCountdown } from "../hooks/useCountdown";
import { socket } from "../socket";
import "./final.css";

type Props = {
  g: PublicGameState;
  host?: (action: string, id?: string) => void;
  phone?: string;
  stake?: number;
  captain?: boolean;
  token?: string;
  offset?: number;
  offline?: boolean;
  error?: string | null;
};
const fmt = (n: number) => n.toLocaleString("ru-RU");

export function Final({
  g,
  host,
  phone,
  offline,
  error,
  stake,
  captain = true,
  token,
  offset,
}: Props) {
  const f = g.final!;
  const { phase, teams, shown, themes } = f;
  const team = (id: string) => g.teams.find((t) => t.id === id)!;
  const mine = teams.find((t) => t.id === phone);
  const pending = useRef(false);
  const [sending, setSending] = useState(false);
  const [value, setValue] = useState("");

  const [winner, setWinner] = useState("");
  const seconds = useCountdown(f.deadline, offset);
  const betting = phase === "stake";
  const writing = phase === "writing";
  const current = teams.findIndex((t) => t.id === shown?.id);
  const last = current === teams.length - 1;
  const max = phone ? team(phone).score : 0;
  const send = (action: string, id?: string) => host?.(action, id);
  const action = (title: string, key: string, disabled = false, id?: string) =>
    host && (
      <button
        className="primary"
        disabled={offline || disabled}
        onClick={() => send(key, id)}
      >
        {title}
      </button>
    );
  return (
    <div className={"finalPanel" + (phone ? " handset" : "")}>
      {phone && (
        <strong>
          {team(phone).name} · {fmt(max)} очков
        </strong>
      )}
      {phone && offline && <span role="alert">Нет связи</span>}
      {phone && mine && !captain && (betting || writing) && (
        <small>Ставку и ответ отправляет капитан</small>
      )}
      {phone && !mine && <small>Вы наблюдаете за финалом</small>}
      {phase === "ready" && (
        <>
          <strong>Итоги третьего раунда</strong>
          {[...g.teams]
            .sort((a, b) => b.score - a.score)
            .map((t) => (
              <div className="entry" key={t.id}>
                <b>{t.name}</b>
                {t.score > 0 ? "В финале" : "Выбывает"} · {fmt(t.score)}
              </div>
            ))}
          {action("Начать финал", "start")}
        </>
      )}
      {phase === "ban" && (
        <>
          <strong>
            {phone === f.turn
              ? "Назовите лишнюю тему"
              : "Тему исключает «" + team(f.turn!).name + "»"}
          </strong>
          <small>Останется одна тема</small>
          {themes.map((t) =>
            host ? (
              <button
                disabled={offline}
                key={t.id}
                onClick={() => send("ban", t.id)}
              >
                Исключить «{t.title}»
              </button>
            ) : (
              <div className="entry" key={t.id}>
                {t.title}
              </div>
            ),
          )}
        </>
      )}
      {themes.length === 1 && <b className="accent">{themes[0].title}</b>}
      {writing && <strong>{seconds} с</strong>}
      {f.question && !shown && <strong>{f.question}</strong>}
      {f.media &&
        writing &&
        !phone &&
        (f.media.type === "image" ? (
          <img src={f.media.url} alt="Иллюстрация" />
        ) : f.media.type === "video" ? (
          <video controls src={f.media.url} />
        ) : (
          <audio controls src={f.media.url} />
        ))}
      {phone &&
        mine &&
        stake !== undefined &&
        (betting || writing || phase === "closed") && (
          <b>Ваша ставка · {fmt(stake)}</b>
        )}
      {(betting || writing) && (!phone || !mine || !captain) && (
        <>
          <strong>
            {betting ? "Скрытые ставки" : "Ответы"} ·{" "}
            {teams.filter((t) => (betting ? t.staked : t.answered)).length} из{" "}
            {teams.length}
          </strong>
          {host &&
            teams.map((t) => (
              <div className="entry" key={t.id}>
                {team(t.id).name}
                <b>
                  {(betting ? t.staked : t.answered) ? "Готово" : "Ожидание"}
                </b>
              </div>
            ))}
          {betting &&
            action(
              "Открыть вопрос · 60 с",
              "open",
              !teams.every((t) => t.staked),
            )}
        </>
      )}
      {phone &&
        captain &&
        mine &&
        (betting || writing) &&
        ((betting ? mine.staked : mine.answered) ? (
          <small>{betting ? "Ставка принята" : "Ответ принят"}</small>
        ) : (
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              if (offline || !socket.connected || pending.current) return;
              pending.current = true;
              setSending(true);
              const submitted = betting ? Number(value) : value.trim();
              socket.volatile.timeout(6000).emit(
                "player:final",
                {
                  gameId: g.gameId,
                  teamId: phone,
                  joinToken:
                    token || localStorage.getItem("joinToken_" + g.gameId),
                  action: betting ? "stake" : "answer",
                  value: submitted,
                },
                (err: Error | null, ok: boolean) => {
                  pending.current = false;
                  setSending(false);
                  if (!err && ok) setValue("");
                  if (err && socket.connected) socket.disconnect().connect();
                },
              );
            }}
          >
            {betting ? (
              <>
                <label>
                  Ставка от 1 до {fmt(max)}
                  <input
                    required
                    type="number"
                    step={1}
                    min={1}
                    max={max}
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                </label>
                <button type="button" onClick={() => setValue(String(max))}>
                  Поставить всё
                </button>
              </>
            ) : (
              <textarea
                required
                placeholder="Ваш ответ"
                aria-label="Ваш ответ"
                maxLength={500}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            )}
            <button
              className="primary"
              disabled={
                sending || offline || !value.trim() || (writing && !seconds)
              }
            >
              {betting ? "Подтвердить ставку" : "Отправить ответ"}
            </button>
          </form>
        ))}
      {phase === "closed" && (
        <>
          <small>Приём ответов завершён</small>
          {action("Показать правильный ответ", "key")}
        </>
      )}
      {f.solution && (
        <>
          <small>Правильный ответ</small>
          <strong>{f.solution}</strong>
        </>
      )}
      {phase === "key" && action("Показать ответ команды", "show")}
      {shown && (
        <>
          <div className="submission">
            <b>
              {current + 1} из {teams.length} · {team(shown.id).name}
            </b>
            <strong>{shown.answer || "Нет ответа"}</strong>
            <b>
              {phase === "rated"
                ? shown.correct
                  ? "Верно · +"
                  : "Неверно · −"
                : "Ставка · "}
              {fmt(shown.stake)}
            </b>
          </div>
          {phase === "reveal" && host && (
            <div className="verdict">
              <button
                disabled={offline}
                onClick={() => send("correct", shown.id)}
              >
                Верно · +{fmt(shown.stake)}
              </button>
              <button
                disabled={offline}
                onClick={() => send("wrong", shown.id)}
              >
                Неверно · −{fmt(shown.stake)}
              </button>
            </div>
          )}
          {phase === "rated" &&
            (!last ? (
              action("Следующий ответ", "show")
            ) : host ? (
              <>
                <label>
                  Победитель
                  <select
                    value={winner}
                    onChange={(e) => setWinner(e.target.value)}
                  >
                    <option value="">Выберите команду</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {team(t.id).name} · {fmt(team(t.id).score)}
                      </option>
                    ))}
                  </select>
                </label>
                {action("Подтвердить победителя", "winner", !winner, winner)}
              </>
            ) : (
              <small>Ведущий выбирает победителя</small>
            ))}
        </>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
