import {Final} from "./Final";
import { ScreenMedia } from "./ScreenMedia";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import {Note} from "./Special";
import { Turn, Standings, Avatar, Board, Icon, clock, fmt, outcome } from "./LiveGame";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";
import "../animations.css";

export function DisplayPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [preview,setPreview]=useState<{title:string;text:string;image?:string}>();
  const [error, setError] = useState<string | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);
  const sounds = useSounds();

  const playerUrl = `${window.location.origin}/player/${gameId}`;
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  useEffect(() => {
    let timer:number|undefined;
    socket.on("display:preview",(item:{gameId:string;title:string;text:string;image?:string})=>{
      if(item.gameId!==gameId)return;
      setPreview(item);
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>setPreview(undefined),20000);
    });
    function joinRoom() {
      setPreview(undefined);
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
    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
      window.clearTimeout(timer);
      socket.off("display:preview");
      socket.off("game:state");
      socket.off("error");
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
    (t) => g.final?.winner?t.id===g.final.winner:t.score === Math.max(...g.teams.map((v) => v.score)),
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
            : g.final?"Финал":"Раунд " + g.currentRound + " из " + g.roundsCount}
        </span>
      </header>
      <section className={revealed ? "revealed" : ""}>
        {g.status==="LOBBY" && preview && <>
          <div className="topic">Предпросмотр · {preview.title}</div>
          <h1>{preview.text}</h1>
          {preview.image&&<img className="media" alt="Иллюстрация к вопросу" src={preview.image}/>}
        </>}
        {g.status === "LOBBY" && !preview && (
          <>
            <h1>{g.title || "Присоединяйтесь к игре"}</h1>
            <QRCodeSVG className="qr" value={playerUrl} size={260} level="M" />
            <b>{playerUrl}</b>
            <small>Один телефон на команду · {g.teams.length} из {g.maxTeams} команд</small>
          </>
        )}
        {g.status === "THEME_SELECTION" && (
          <>
            <Turn g={g}/>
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
        {g.status === "ROUND_BOARD" && <><Turn g={g}/><Board g={g} /></>}
        {q && (
          <>
            <div className="topic">
              {q.themeTitle} · {q.price} очков
            </div>
            <h1>{q.text}</h1><Note game={g}/>
            {media && !revealed && <ScreenMedia key={JSON.stringify([g.gameId,q.id,q.stage,media.type,media.url])} gameId={g.gameId} questionId={q.id} media={media}/>}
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
                {q.answer}{q.explanation && <small>{q.explanation}</small>}
              </div>
            )}
          </>
        )}
        {g.status==="FINAL"&&<Final g={g}/>}
        {g.status==="ROUND_BREAK" && <><div className="topic">Перерыв</div><Standings g={g}/></>}
        {final && (
          <>
            <div className="topic">Игра завершена</div>
            <h1>
              {winners.length > 1 ? "Ничья" : "Победитель"} ·{" "}
              {winners.map((t) => t.name).join(", ")}
            </h1>
            <div className="result">{fmt(winners[0]?.score ?? 0)}</div>
          </>
        )}
      </section>
      {g.status!=="ROUND_BREAK" && <footer>
        {g.teams.map((t, i) => (
          <div
            className={
              "score " +
              (g.status === "PLAYER_ANSWERING" && team === t ? "active" : "")
            }
            key={t.id}
          >
            <Avatar i={i} badge={t.badge} />
            <span className="teamName">{t.name}</span>
            <b>{fmt(t.score)}</b>
          </div>
        ))}
      </footer>}
    </div>
  );
}
