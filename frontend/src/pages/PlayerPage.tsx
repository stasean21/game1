import {Final} from "./Final";
import { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";
import styles from "./PlayerPage.module.css";

type JoinResponse = {
  ok: boolean;
  teamId?: string;
  joinToken?: string;
  error?: string;
};

const icons = {
  pause: "M8 5v14M16 5v14",
  tap: "M8 15v-4a4 4 0 0 1 8 0v1 M5 12v-1a7 7 0 0 1 14 0v1 M12 20l-4-4a1.5 1.5 0 0 1 2-2l.6.4V11a1.4 1.4 0 0 1 2.8 0v3l3.9.9a2 2 0 0 1 1.5 2.5L18 21",
  wait: "M5 12h.2M12 12h.2M19 12h.2",
  check: "M4 13l5 5L20 6",
  lock: "M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M7 10V7a5 5 0 0 1 10 0v3M12 15v2",
  clock: "M12 3a9 9 0 1 0 .1 0M12 7v5l3 2",
  off: "M3 3l18 18M2 9a16 16 0 0 1 3-2M9 5a16 16 0 0 1 13 4M5 13q3-3 6-3M16 11l3 2M8 17q4-4 8 0M12 20h.1",
  end: "M5 22V4q4-3 8-1t7 0v11q-3 2-7 0t-8 1",
};

const states = {
  closed: ["Вопрос завершён", "lock", "gray"],
  revealed: ["Ответ на табло", "check", "gray"],
  waiting: ["Ожидание", "wait", "gray"],
  ready: ["Ответить", "tap", "blue"],
  sending: ["Отправка", "wait", "gray"],
  mine: ["Ваш ответ", "check", "green"],
  locked: ["Отвечает соперник", "lock", "gray"],
  reserved: ["Вопрос соперника","lock","gray"],
  excluded: ["Уже отвечали", "lock", "gray"],
  expired: ["Время вышло", "clock", "gray"],
  offline: ["Нет связи", "off", "gray"],
  restoring: ["Подключение", "wait", "gray"],
  break: ["Перерыв", "pause", "purple"],
  over: ["Игра окончена", "end", "purple"],
} as const;

type Connection = "offline" | "restoring" | "online";

function getButton(game: PublicGameState, teamId: string, connection: Connection,
  sending: boolean, seconds: number | null): keyof typeof states {
  if (connection !== "online") return connection;
  if (game.status === "GAME_OVER") return "over";
  if (game.status === "ROUND_BREAK") return "break";
  const q = game.currentQuestion;
  if (!q) return "waiting";
  if (game.status === "ANSWER_RESULT") return "closed";
  if (game.status === "ANSWER_REVEALED") return "revealed";
  if (game.status === "PLAYER_ANSWERING") return q.answeringTeamId === teamId ? "mine" : "locked";
  if (game.status !== "BUZZER_OPEN") return "waiting";
  if(q.leader && q.leader!==teamId)return "reserved";
  if (q.excludedTeamIds.includes(teamId)) return "excluded";
  if (sending) return "sending";
  return seconds ? "ready" : "expired";
}

function PlayerView({ game, team, connection, sending, onBuzz }: {
  game: PublicGameState;
  team: PublicGameState["teams"][number];
  connection: Connection;
  sending: boolean;
  onBuzz: () => void;
}) {
  const q = game.currentQuestion;
  const deadline = connection === "online" ? q?.deadline : undefined;
  const remaining = useCountdown(game.status === "BUZZER_OPEN" ? deadline : undefined);
  // Во время устного ответа показываем остаток на момент принятия сигнала.
  const seconds = !deadline ? null : game.status === "BUZZER_OPEN" ? remaining
    : q?.buzzedAt ? Math.max(0, Math.ceil((deadline - q.buzzedAt) / 1000)) : null;
  const duration = q?.questionTimeLimitSeconds ?? 30;
  const progress = seconds && duration > 0 ? Math.min(1, seconds / duration) : 0;
  const urgent = seconds !== null && seconds <= 5 && game.status === "BUZZER_OPEN";
  const button = getButton(game, team.id, connection, sending, seconds);
  const [label, icon, tone] = states[button];
  const format = (n: number) => String(n).padStart(2, "0");
  const unit = new Intl.PluralRules("ru").select(team.score);
  const place = game.standings?.find(row=>row.teamId===team.id);
  const notice = connection !== "online" ? "" :
    game.status==="ROUND_BREAK" && place ? place.rank+" место" :
    game.turnTeamId===team.id ? (game.status==="THEME_SELECTION"?"Выберите тему":"Выберите вопрос") : "";
  const nameClass = team.name.length > 16 ? styles.long : team.name.length > 9 ? styles.medium : "";

  return (
    <section className={styles.panel} data-tone={tone} data-urgent={urgent}>
      <header>
        <h1 className={nameClass}>{team.name}</h1>
        <span className={styles.connection} data-link={connection} role="status">
          {connection === "online" ? "На связи" : connection === "offline" ? "Нет связи" : "Соединяемся"}
        </span>
        <div className={styles.score}>
          {team.score.toLocaleString("ru-RU")}
          <small>{unit === "one" ? "очко" : unit === "few" ? "очка" : "очков"}</small>
        </div>
      </header>
      {notice ? <div className={styles.notice} role="status">{notice}</div> : <div role="timer" className={styles.timer} data-idle={seconds === null}
        aria-label={seconds === null ? "Нет отсчёта" : "Осталось секунд: " + seconds}>
        {seconds === null ? "--" : format(Math.floor(seconds / 60))}
        <span>:</span>
        {seconds === null ? "--" : format(seconds % 60)}
      </div>}
      <div className={styles.zone}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48.4" />
          <circle cx="50" cy="50" r="48.4" pathLength="1" opacity={progress ? 1 : 0}
            strokeDasharray={progress + " 1"} />
        </svg>
        <button disabled={button !== "ready"} onClick={onBuzz} aria-live="polite">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={icon === "wait" ? 3.2 : 1.75} strokeLinecap="round" strokeLinejoin="round">
            <path d={icons[icon]} />
          </svg>
          {label}
        </button>
      </div>
    </section>
  );
}

export function PlayerPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [privateBet,setPrivateBet]=useState<{gameId:string;id:string;stake?:number}>();
  const [myTeamId, setMyTeamId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);
  const myTeamIdRef = useRef<string | null>(null);
  const sounds = useSounds();
  const [size, setSize] = useState("");
  const [name, setName] = useState("");
  const [connection, setConnection] = useState<Connection>("restoring");
  const [sending, setSending] = useState(false);

  const tryReconnect = useCallback(() => {
    if (!gameId) return;
    const savedId = localStorage.getItem(`teamId_${gameId}`);
    const savedToken = localStorage.getItem(`joinToken_${gameId}`);
    if (!savedId || !savedToken) {
      setConnection("online");
      return;
    }
    setConnection("restoring");
    setJoining(true);

    socket.emit(
      "player:join",
      { gameId, teamName: "", existingTeamId: savedId, joinToken: savedToken },
      (res: JoinResponse) => {
        setJoining(false);
        if (res.ok && res.teamId) {
          setMyTeamId(res.teamId);
        } else {
          setConnection("online");
          setMyTeamId(null);
          setError(res.error ?? "Не удалось вернуться в игру");
          localStorage.removeItem(`teamId_${gameId}`);
          localStorage.removeItem(`joinToken_${gameId}`);
        }
      }
    );
  }, [gameId]);

  useEffect(() => {
    myTeamIdRef.current = myTeamId;
  }, [myTeamId]);

  useEffect(() => {
    socket.on("disconnect", () => {
      setConnection("offline");
      setJoining(false);
      setSending(false);
    });
    socket.on("connect_error", () => setConnection("offline"));
    socket.on("connect", tryReconnect);
    socket.on("final:private",setPrivateBet);
    socket.on("game:state", (s: PublicGameState) => {
      if (s.gameId !== gameId) return;
      setConnection("online");
      setSending(false);
      const prev = prevStateRef.current;
      const me = myTeamIdRef.current;
      if (prev && me) {
        if (prev.status === "BUZZER_OPEN" && s.status === "PLAYER_ANSWERING") {
          sounds.playBuzz();
        }
        const myPrev = prev.teams.find((t) => t.id === me);
        const myNext = s.teams.find((t) => t.id === me);
        if (myPrev && myNext) {
          if (myNext.score > myPrev.score) sounds.playCorrect();
          if (myNext.score < myPrev.score) sounds.playWrong();
        }
      }
      prevStateRef.current = s;
      if(s.final)setError("");
      setGameState(s);
    });
    socket.on("error", (e: { message: string }) => {
      setSending(false);
      setError(e.message);
    });
    socket.connect();

    return () => {
      socket.off("connect", tryReconnect);
      socket.off("disconnect");
      socket.off("connect_error");
      socket.off("final:private",setPrivateBet);
      socket.off("game:state");
      socket.off("error");
      socket.disconnect();
    };
  }, [gameId, tryReconnect, sounds]);

  function handleBuzz() {
    if (!gameId || !myTeamId || !socket.connected || sending) return;
    if ((gameState?.currentQuestion?.deadline ?? 0) <= Date.now()) return;
    const joinToken = localStorage.getItem(`joinToken_${gameId}`);
    if (!joinToken) return;
    setSending(true);
    socket.emit("player:buzz", { gameId, teamId: myTeamId, joinToken });
  }

  function handleJoin(teamName: string) {
    if (!gameId) return;
    setJoining(true);
    setError(null);
    socket.emit(
      "player:join",
      { gameId, teamName, size: size ? Number(size) : undefined },
      (res: JoinResponse) => {
        setJoining(false);
        if (res.ok && res.teamId && res.joinToken) {
          localStorage.setItem(`teamId_${gameId}`, res.teamId);
          localStorage.setItem(`joinToken_${gameId}`, res.joinToken);
          setMyTeamId(res.teamId);
        } else {
          setError(res.error ?? "Ошибка подключения");
        }
      }
    );
  }

  const team = gameState?.teams.find(t => t.id === myTeamId);
  return (
    <main className={styles.page}>
      {team && gameState ? (
        gameState.status==="FINAL"?<Final g={gameState} phone={team.id} stake={privateBet?.id===team.id&&privateBet.gameId===gameId?privateBet.stake:undefined} offline={connection!=="online"} error={error}/>:<PlayerView game={gameState} team={team} connection={connection} sending={sending} onBuzz={handleBuzz} />
      ) : (
        <form className={styles.join} onSubmit={e => {
          e.preventDefault();
          if (name.trim() && socket.connected && !joining) handleJoin(name.trim());
        }}>
          <h1>Вход в игру</h1>
          <p>Код игры　<b>{gameId}</b></p>
          <label>Название команды
            <input maxLength={24} placeholder="Знатоки" value={name} disabled={joining}
              onChange={e => setName(e.target.value)} />
          </label>
          <label>Сколько вас в команде?
            <input type="number" inputMode="numeric" min="1" step="1" placeholder="Необязательно" value={size} disabled={joining}
              onChange={e => setSize(e.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={!name.trim() || joining || connection !== "online"}>
            {connection === "offline" ? "Нет связи" : joining || connection === "restoring" ? "Подключаемся…" : "Войти в игру"}
          </button>
        </form>
      )}
    </main>
  );
}
