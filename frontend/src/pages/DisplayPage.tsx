import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { Avatar, Board, Icon, clock, fmt, outcome } from "./LiveGame";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";
import "../animations.css";

export function DisplayPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [unavailable, setUnavailable] = useState("");
  const sounds = useSounds();

  const playerUrl = `${window.location.origin}/player/${gameId}`;
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  useEffect(() => {
    function joinRoom() {
      prevStateRef.current = null;
      setError(null);
      if (gameId) socket.emit("display:join", { gameId });
    }
    socket.on("connect", joinRoom);
    socket.on("game:state", (state: PublicGameState) => {
      if (state.gameId !== gameId) return;
      setError(null);
      const prev = prevStateRef.current;
      if (prev) {
        if (
          prev.status === "BUZZER_OPEN" &&
          state.status === "PLAYER_ANSWERING"
        ) {
          sounds.playBuzz();
        }
        for (const team of state.teams) {
          const prevTeam = prev.teams.find((t) => t.id === team.id);
          if (prevTeam && team.score > prevTeam.score) sounds.playCorrect();
          if (prevTeam && team.score < prevTeam.score) sounds.playWrong();
        }
      }
      prevStateRef.current = state;
      setGameState(state);
      setError(null);
    });
    socket.on("error", (err: { code: string; message: string }) => {
      setError(err.message);
    });
    socket.on("media:play", () => {
      audioRef.current?.play().catch(() => {});
    });

    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
      socket.off("game:state");
      socket.off("error");
      socket.off("media:play");
      socket.disconnect();
    };
  }, [gameId, sounds]);

  if (error || !gameState)
    return (
      <div className="audience">
        <section>{error || "Подключение к игре…"}</section>
      </div>
    );
  const g = gameState;
  const q = g.currentQuestion;
  const team = g.teams.find((t) => t.id === q?.answeringTeamId);
  const revealed = g.status === "ANSWER_REVEALED";
  const media = q?.media;
  const final = g.status === "GAME_OVER";
  const winners = g.teams.filter(
    (t) => t.score === Math.max(...g.teams.map((v) => v.score)),
  );
  return (
    <div className="audience">
      <header>
        <div className="logo">
          <Icon i={0} />
        </div>
        Своя игра
        <span>
          {g.status === "LOBBY"
            ? "Код игры · " + g.gameId
            : "Раунд " + g.currentRound + " из " + g.roundsCount}
        </span>
      </header>
      <section className={revealed ? "revealed" : ""}>
        {g.status === "LOBBY" && (
          <>
            <h1>{g.title || "Присоединяйтесь к игре"}</h1>
            <QRCodeSVG className="qr" value={playerUrl} size={260} level="M" />
            <b>{playerUrl}</b>
          </>
        )}
        {g.status === "THEME_SELECTION" && (
          <>
            <h1>Выбор тем</h1>
            <div className="topics">
              {g.availableThemes.map((t) => (
                <div
                  key={t.id}
                  className={
                    g.currentRoundThemes.some((v) => v.id === t.id)
                      ? "selected"
                      : ""
                  }
                >
                  {t.title}
                </div>
              ))}
            </div>
          </>
        )}
        {g.status === "ROUND_BOARD" && <Board g={g} />}
        {q && (
          <>
            <div className="topic">
              {q.themeTitle} · {q.price} очков
            </div>
            <h1>{q.text}</h1>
            {media &&
              !revealed &&
              (unavailable === media.url ? (
                <small>Медиафайл недоступен</small>
              ) : media.type === "image" ? (
                <img
                  src={media.url}
                  alt="Иллюстрация к вопросу"
                  onError={() => setUnavailable(media.url)}
                />
              ) : media.type === "audio" ? (
                <audio
                  ref={audioRef}
                  controls
                  src={media.url}
                  onError={() => setUnavailable(media.url)}
                />
              ) : (
                <video
                  controls
                  src={media.url}
                  onError={() => setUnavailable(media.url)}
                />
              ))}
            {g.status === "BUZZER_OPEN" && (
              <div
                className={
                  "time " +
                  (timeLeft <= 5 ? "urgent" : timeLeft <= 10 ? "warn" : "")
                }
              >
                {clock(timeLeft)}
              </div>
            )}
            {g.status === "PLAYER_ANSWERING" && (
              <div className="topic">Отвечает «{team?.name}»</div>
            )}
            {g.status === "ANSWER_RESULT" && (
              <div className={"status " + q.outcome}>
                {outcome(g)}
                {q.outcome === "correct" && (
                  <>
                    {" "}
                    · <b>+{q.price}</b>
                  </>
                )}
              </div>
            )}
            {revealed && (
              <div className="result">
                <small>Правильный ответ</small>
                {q.answer}
              </div>
            )}
          </>
        )}
        {(final || g.status === "ROUND_BREAK") && (
          <>
            <div className="topic">{final ? "Игра завершена" : "Перерыв"}</div>
            <h1>
              {winners.length > 1 ? "Ничья" : final ? "Победитель" : "Лидер"} ·{" "}
              {winners.map((t) => t.name).join(", ")}
            </h1>
            <div className="result">{fmt(winners[0]?.score ?? 0)}</div>
          </>
        )}
      </section>
      <footer>
        {g.teams.map((t, i) => (
          <div
            className={
              "score " +
              (g.status === "PLAYER_ANSWERING" && team === t ? "active" : "")
            }
            key={t.id}
          >
            <Avatar i={i} />
            {t.name}
            <b>{fmt(t.score)}</b>
          </div>
        ))}
      </footer>
    </div>
  );
}
