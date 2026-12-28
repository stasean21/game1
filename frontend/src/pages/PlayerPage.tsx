import {
  PhoneLobby,
  PhoneCode,
  PhoneJoin,
  type Signup,
  type Identity,
} from "./PhoneLobby";
import { usePhone } from "../hooks/usePhone";
import "./editorFont.css";
import { Final } from "./Final";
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
  reserved: ["Вопрос соперника", "lock", "gray"],
  excluded: ["Уже отвечали", "lock", "gray"],
  expired: ["Время вышло", "clock", "gray"],
  offline: ["Нет связи", "off", "gray"],
  restoring: ["Подключение", "wait", "gray"],
  break: ["Перерыв", "pause", "purple"],
  over: ["Игра окончена", "end", "purple"],
} as const;

type Connection = "offline" | "restoring" | "online";

function getButton(
  game: PublicGameState,
  teamId: string,
  connection: Connection,
  sending: boolean,
  seconds: number | null,
): keyof typeof states {
  if (connection !== "online") return connection;
  if (game.status === "GAME_OVER") return "over";
  if (game.status === "ROUND_BREAK") return "break";
  const q = game.currentQuestion;
  if (!q) return "waiting";
  if (game.status === "ANSWER_RESULT") return "closed";
  if (game.status === "ANSWER_REVEALED") return "revealed";
  if (game.status === "PLAYER_ANSWERING")
    return q.answeringTeamId === teamId ? "mine" : "locked";
  if (game.status !== "BUZZER_OPEN") return "waiting";
  if (q.leader && q.leader !== teamId) return "reserved";
  if (q.excludedTeamIds.includes(teamId)) return "excluded";
  if (sending) return "sending";
  return seconds ? "ready" : "expired";
}

function PlayerView({
  game,
  team,
  connection,
  sending,
  onBuzz,
  lag,
  offset,
}: {
  game: PublicGameState;
  team: PublicGameState["teams"][number];
  connection: Connection;
  sending: boolean;
  onBuzz: () => void;
  lag: boolean;
  offset: number;
}) {
  const q = game.currentQuestion;
  const deadline = connection === "online" ? q?.deadline : undefined;
  const remaining = useCountdown(
    game.status === "BUZZER_OPEN" ? deadline : undefined,
    offset,
  );
  // Во время устного ответа показываем остаток на момент принятия сигнала.
  const seconds = !deadline
    ? null
    : game.status === "BUZZER_OPEN"
      ? remaining
      : q?.buzzedAt
        ? Math.max(0, Math.ceil((deadline - q.buzzedAt) / 1000))
        : null;
  const duration = q?.questionTimeLimitSeconds ?? 30;
  const progress =
    seconds && duration > 0 ? Math.min(1, seconds / duration) : 0;
  const urgent =
    seconds !== null && seconds <= 5 && game.status === "BUZZER_OPEN";
  const button = getButton(game, team.id, connection, sending, seconds);
  const [label, icon, tone] = states[button];
  const format = (n: number) => String(n).padStart(2, "0");
  const unit = new Intl.PluralRules("ru").select(team.score);
  const place = game.standings?.find((row) => row.teamId === team.id);
  const notice =
    connection !== "online"
      ? ""
      : game.status === "ROUND_BREAK" && place
        ? place.rank + " место"
        : game.turnTeamId === team.id
          ? game.status === "THEME_SELECTION"
            ? "Выберите тему"
            : "Выберите вопрос"
          : "";
  const nameClass =
    team.name.length > 16
      ? styles.long
      : team.name.length > 9
        ? styles.medium
        : "";

  return (
    <section className={styles.panel} data-tone={tone} data-urgent={urgent}>
      <header>
        <h1 className={nameClass}>{team.name}</h1>
        <span
          className={styles.connection}
          data-link={connection === "online" && lag ? "weak" : connection}
          role="status"
        >
          {connection === "online"
            ? lag
              ? "Слабая связь"
              : "На связи"
            : connection === "offline"
              ? "Нет связи"
              : "Соединяемся"}
        </span>
        <div className={styles.score}>
          {team.score.toLocaleString("ru-RU")}
          <small>
            {unit === "one" ? "очко" : unit === "few" ? "очка" : "очков"}
          </small>
        </div>
      </header>
      {notice ? (
        <div className={styles.notice} role="status">
          {notice}
        </div>
      ) : (
        <div
          role="timer"
          className={styles.timer}
          data-idle={seconds === null}
          aria-label={
            seconds === null ? "Нет отсчёта" : "Осталось секунд: " + seconds
          }
        >
          {seconds === null ? "--" : format(Math.floor(seconds / 60))}
          <span>:</span>
          {seconds === null ? "--" : format(seconds % 60)}
        </div>
      )}
      <div className={styles.zone}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48.4" />
          <circle
            cx="50"
            cy="50"
            r="48.4"
            pathLength="1"
            opacity={progress ? 1 : 0}
            strokeDasharray={progress + " 1"}
          />
        </svg>
        <button
          disabled={button !== "ready"}
          onClick={onBuzz}
          aria-live="polite"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={icon === "wait" ? 3.2 : 1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={icons[icon]} />
          </svg>
          {label}
        </button>
      </div>
    </section>
  );
}

export function PlayerPage() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext)
      navigator.serviceWorker
        .register("/player-sw.js", { scope: "/player" })
        .catch(() => {});
  }, []);
  const gameId = useParams().gameId?.toUpperCase();
  return gameId ? <Controller key={gameId} gameId={gameId} /> : <PhoneCode />;
}

function Controller({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<PublicGameState>();
  const [teamId, setTeamId] = useState("");
  const [me, setMe] = useState<Identity>();
  const [stake, setStake] = useState<number>();
  const [connection, link] = useState<Connection>("restoring");
  const [error, warn] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [sending, setSending] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [vibration, setVibration] = useState(
    () => localStorage.getItem("phoneVibration") === "1",
  );
  const { lag, offset } = usePhone(
    !!teamId && game?.status !== "GAME_OVER" && !replaced,
  );
  const sounds = useSounds();
  const key = "phoneToken_" + gameId;
  const token = useRef(localStorage.getItem(key) ?? "");
  const pending = useRef(false);
  const last = useRef<PublicGameState>();
  const current = useRef("");
  const locked = useRef("");
  const takeover = useRef(false);
  const enter = useCallback(
    (details?: Signup) => {
      if (!socket.connected || pending.current || takeover.current) return;
      const sid = socket.id;
      const legacyId = localStorage.getItem("teamId_" + gameId);
      const legacyToken = localStorage.getItem("joinToken_" + gameId);
      if (!details && !token.current && (!legacyId || !legacyToken)) {
        link("online");
        return;
      }
      pending.current = true;
      setJoining(true);
      warn(null);
      function accepted(id: string) {
        current.current = id;
        setTeamId(id);
        setJoining(false);
        pending.current = false;
        localStorage.setItem("phoneLast", gameId);
      }
      function failed(message: string) {
        setJoining(false);
        pending.current = false;
        warn(message);
        link("online");
        current.current = "";
        setTeamId("");
        setMe(undefined);
      }
      function retry() {
        pending.current = false;
        socket.disconnect().connect();
      }
      if (!details && !token.current) {
        socket
          .timeout(7000)
          .emit(
            "player:join",
            { gameId, existingTeamId: legacyId, joinToken: legacyToken },
            (err: Error | null, res: JoinResponse) => {
              if (socket.id !== sid) return;
              if (err) return retry();
              if (res.ok && res.teamId) return accepted(res.teamId);
              localStorage.removeItem("teamId_" + gameId);
              localStorage.removeItem("joinToken_" + gameId);
              failed(res.error ?? "Не удалось войти");
            },
          );
        return;
      }
      if (!token.current) {
        token.current = Array.from(
          crypto.getRandomValues(new Uint8Array(24)),
          (n) => n.toString(16).padStart(2, "0"),
        ).join("");
        localStorage.setItem(key, token.current);
      }
      socket
        .timeout(7000)
        .emit(
          "phone:enter",
          { ...details, gameId, token: token.current },
          (
            err: Error | null,
            res: Identity & { error?: string; gone?: boolean },
          ) => {
            if (socket.id !== sid) return;
            if (err) return retry();
            if (!res.teamId) {
              if (details) {
                localStorage.removeItem(key);
                token.current = "";
              }
              if (res.gone) {
                localStorage.removeItem(key);
                localStorage.removeItem("phoneLast");
                token.current = "";
              }
              return failed(res.error ?? "Повторите вход");
            }
            setMe({ ...res, gameId });
            accepted(res.teamId);
          },
        );
    },
    [gameId, key],
  );
  useEffect(() => {
    function connect() {
      link("restoring");
      enter();
    }
    function disconnected() {
      pending.current = false;
      setJoining(false);
      link("offline");
      setSending(false);
      locked.current = "";
    }
    socket.on("connect", connect);
    socket.on("connect_error", disconnected);
    socket.on("disconnect", disconnected);
    socket.on("phone:replaced", () => {
      takeover.current = true;
      setReplaced(true);
      socket.disconnect();
    });
    socket.on("phone:state", (data: Identity) => {
      if (data.gameId === gameId && data.teamId === current.current)
        setMe(data);
    });
    socket.on(
      "final:private",
      (data: { gameId: string; id: string; stake?: number }) => {
        if (data.gameId === gameId && data.id === current.current)
          setStake(data.stake);
      },
    );
    socket.on("game:state", (next: PublicGameState) => {
      if (next.gameId !== gameId || !current.current) return;
      const team = next.teams.find((t) => t.id === current.current);
      if (!team) {
        localStorage.removeItem(key);
        localStorage.removeItem("teamId_" + gameId);
        localStorage.removeItem("joinToken_" + gameId);
        token.current = "";
        current.current = "";
        last.current = undefined;
        setMe(undefined);
        setTeamId("");
        setGame(undefined);
        warn("Ведущий удалил команду. Войдите заново.");
        socket.disconnect().connect();
        return;
      }
      const prev = last.current;
      const score = prev?.teams.find((t) => t.id === current.current)?.score;
      if (prev?.status === "BUZZER_OPEN" && next.status === "PLAYER_ANSWERING")
        sounds.playBuzz();
      if (score !== undefined && score !== team.score)
        (score < team.score ? sounds.playCorrect : sounds.playWrong)();
      if (
        next.status !== "BUZZER_OPEN" ||
        prev?.currentQuestion?.deadline !== next.currentQuestion?.deadline
      ) {
        locked.current = "";
        setSending(false);
      }
      last.current = next;
      setGame(next);
      link("online");
      warn(null);
    });
    socket.on("error", (e: { message: string }) => {
      locked.current = "";
      setSending(false);
      warn(e.message);
    });
    if (socket.connected) connect();
    else socket.connect();
    return () => {
      for (const event of [
        "connect",
        "disconnect",
        "connect_error",
        "phone:replaced",
        "phone:state",
        "game:state",
        "final:private",
        "error",
      ])
        socket.off(event);
      pending.current = false;
      socket.disconnect();
    };
  }, [enter, gameId, key, sounds]);

  function buzz() {
    const q = game?.currentQuestion;
    if (
      !socket.connected ||
      !q?.deadline ||
      q.deadline <= Date.now() + offset ||
      locked.current
    )
      return;
    const key = q.id + "/" + q.deadline;
    locked.current = key;
    setSending(true);
    socket.volatile
      .timeout(4000)
      .emit(
        "player:buzz",
        {
          gameId,
          teamId,
          joinToken:
            token.current || localStorage.getItem("joinToken_" + gameId),
          questionId: q.id,
          deadline: q.deadline,
        },
        (err: Error | null, ok: boolean) => {
          if (!err && ok && vibration) navigator.vibrate?.(45);
          if (err && locked.current === key && socket.connected)
            socket.disconnect().connect();
        },
      );
  }
  const team = game?.teams.find((t) => t.id === teamId);
  const online = connection === "online";
  return (
    <main className={styles.page}>
      {replaced ? (
        <section className={styles.join}>
          <h1>Пульт открыт в другой вкладке</h1>
          <button onClick={() => location.reload()}>Продолжить здесь</button>
        </section>
      ) : !team || !game ? (
        <PhoneJoin
          gameId={gameId}
          joining={joining || connection === "restoring"}
          online={online}
          error={error}
          enter={enter}
        />
      ) : game.status === "LOBBY" && me ? (
        <PhoneLobby
          me={me}
          team={team.name}
          token={token.current}
          online={online}
          lag={lag}
          vibration={vibration}
          toggle={() => {
            localStorage.setItem("phoneVibration", vibration ? "0" : "1");
            setVibration(!vibration);
          }}
        />
      ) : game.status === "FINAL" ? (
        <Final
          g={game}
          phone={team.id}
          stake={stake}
          offline={!online}
          error={error}
          token={token.current}
          offset={offset}
          captain={me?.captain ?? true}
        />
      ) : (
        <PlayerView
          game={game}
          team={team}
          connection={connection}
          lag={lag}
          offset={offset}
          sending={sending}
          onBuzz={buzz}
        />
      )}
    </main>
  );
}
