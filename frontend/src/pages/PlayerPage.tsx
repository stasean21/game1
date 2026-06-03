import { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";
import "../animations.css";

type JoinResponse = {
  ok: boolean;
  teamId?: string;
  joinToken?: string;
  error?: string;
};

type BuzzerState = "disabled" | "enabled" | "pressed" | "locked" | "excluded";

function getBuzzerState(
  gameState: PublicGameState | null,
  myTeamId: string
): BuzzerState {
  if (!gameState?.currentQuestion) return "disabled";
  const { status, currentQuestion } = gameState;
  if (status === "BUZZER_OPEN") {
    if (currentQuestion.excludedTeamIds.includes(myTeamId)) return "excluded";
    return "enabled";
  }
  if (status === "PLAYER_ANSWERING") {
    if (currentQuestion.answeringTeamId === myTeamId) return "pressed";
    return "locked";
  }
  return "disabled";
}

function getStatusText(
  gameState: PublicGameState | null,
  myTeamId: string
): string {
  if (!gameState) return "Подключение…";
  const { status, currentQuestion, teams } = gameState;
  switch (status) {
    case "LOBBY":             return "Ждём начала игры";
    case "THEME_SELECTION":   return "Ведущий выбирает темы";
    case "ROUND_BOARD":       return "Ведущий открывает вопрос";
    case "QUESTION_OPENED":   return "Ждите разрешения ведущего";
    case "BUZZER_OPEN":
      if (currentQuestion?.excludedTeamIds.includes(myTeamId))
        return "Вы уже ошиблись на этом вопросе";
      return "Нажмите кнопку!";
    case "PLAYER_ANSWERING": {
      if (currentQuestion?.answeringTeamId === myTeamId) return "Вы отвечаете!";
      const who = teams.find((t) => t.id === currentQuestion?.answeringTeamId);
      return `Отвечает: ${who?.name ?? "…"}`;
    }
    case "ANSWER_RESULT":    return "Ведущий объявляет результат";
    case "ROUND_BREAK":      return "Перерыв между раундами";
    case "GAME_OVER":        return "Игра завершена";
    default:                 return status;
  }
}

function JoinForm({
  onJoin,
  joining,
  error,
}: {
  onJoin: (name: string) => void;
  joining: boolean;
  error: string | null;
}) {
  const [name, setName] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim()) onJoin(name.trim());
  }

  return (
    <div style={s.container}>
      {/* Gradient border shell */}
      <div style={s.cardShell}>
        <div style={s.cardInner}>
          <h1 style={s.logo}>СВОЯ ИГРА</h1>
          <p style={s.logoSub}>Панель игрока</p>
          <form onSubmit={handleSubmit} style={s.form}>
            <label style={s.label}>Название команды</label>
            <input
              style={s.input}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Знатоки"
              maxLength={24}
              autoFocus
              disabled={joining}
            />
            {error && <p style={s.error}>{error}</p>}
            <button
              style={{
                ...s.btnPrimary,
                opacity: !name.trim() || joining ? 0.35 : 1,
              }}
              type="submit"
              disabled={!name.trim() || joining}
            >
              {joining ? "Подключаемся…" : "Войти в игру"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function PlayerView({
  gameState,
  myTeamId,
  onBuzz,
}: {
  gameState: PublicGameState | null;
  myTeamId: string;
  onBuzz: () => void;
}) {
  const myTeam = gameState?.teams.find((t) => t.id === myTeamId);
  const buzzerState = getBuzzerState(gameState, myTeamId);
  const statusText = getStatusText(gameState, myTeamId);
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  const buzzerStyle: Record<BuzzerState, React.CSSProperties> = {
    enabled: {
      background: "radial-gradient(circle at 40% 35%, #818CF8, #6366F1 55%, #4F46E5)",
      boxShadow: "0 0 60px rgba(99,102,241,0.5), 0 8px 32px rgba(0,0,0,0.6)",
      border: "2px solid rgba(129,140,248,0.6)",
    },
    pressed: {
      background: "radial-gradient(circle at 40% 35%, #22D3EE, #06B6D4 55%, #0891B2)",
      boxShadow: "0 0 60px rgba(6,182,212,0.5), 0 8px 32px rgba(0,0,0,0.6)",
      border: "2px solid rgba(34,211,238,0.6)",
    },
    locked: {
      background: "rgba(9,9,11,0.8)",
      boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      border: "2px solid rgba(255,255,255,0.06)",
    },
    excluded: {
      background: "rgba(239,68,68,0.12)",
      boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      border: "2px solid rgba(239,68,68,0.3)",
    },
    disabled: {
      background: "rgba(9,9,11,0.6)",
      boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      border: "2px solid rgba(255,255,255,0.05)",
    },
  };

  const buzzerTextColor: Record<BuzzerState, string> = {
    enabled: "#F4F4F5",
    pressed: "#F4F4F5",
    locked: "#52525B",
    excluded: "#f87171",
    disabled: "#3F3F46",
  };

  return (
    <div style={s.container}>
      {/* Score header */}
      <div style={s.scoreHeader}>
        <p style={s.teamName}>{myTeam?.name ?? "…"}</p>
        <p style={s.score}>
          <span style={s.scoreValue}>
            {myTeam !== undefined
              ? `${myTeam.score >= 0 ? "+" : ""}${myTeam.score}`
              : "0"}
          </span>
          <span style={s.scorePts}> очков</span>
        </p>
      </div>

      {/* Status */}
      <p style={s.statusText}>{statusText}</p>

      {/* Timer */}
      {gameState?.status === "BUZZER_OPEN" && (
        <p style={{
          fontSize: "2rem",
          fontWeight: "900",
          margin: 0,
          color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#A1A1AA",
          fontVariantNumeric: "tabular-nums",
          transition: "color 0.3s ease",
        }}>
          {timeLeft}с
        </p>
      )}

      {/* Buzzer */}
      <button
        className={buzzerState === "enabled" ? "buzzer-pulse" : undefined}
        style={{
          ...s.buzzer,
          ...buzzerStyle[buzzerState],
          color: buzzerTextColor[buzzerState],
          cursor: buzzerState === "enabled" ? "pointer" : "not-allowed",
          transform: buzzerState === "pressed" ? "scale(0.96)" : "scale(1)",
          transition: "transform 0.1s ease, background 0.25s ease, box-shadow 0.25s ease",
        }}
        disabled={buzzerState !== "enabled"}
        onClick={() => buzzerState === "enabled" && onBuzz()}
      >
        {buzzerState === "pressed" && "ВЫ НАЖАЛИ!"}
        {buzzerState === "locked" && "ОТВЕЧАЕТ ДРУГОЙ"}
        {buzzerState === "excluded" && "ВЫ ОШИБЛИСЬ"}
        {(buzzerState === "disabled" || buzzerState === "enabled") && "ОТВЕТИТЬ"}
      </button>

      {/* GAME_OVER */}
      {gameState?.status === "GAME_OVER" && (() => {
        const sorted = [...(gameState.teams ?? [])].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        const myPos = sorted.findIndex((t) => t.id === myTeamId) + 1;
        const medals = ["🥇", "🥈", "🥉"];
        return (
          <div style={s.gameOverBlock}>
            <p style={{ color: "#A1A1AA", fontSize: "0.8rem", margin: 0, letterSpacing: "0.1em", textTransform: "uppercase", fontWeight: "600" }}>
              ИГРА ЗАВЕРШЕНА
            </p>
            <p style={{ color: "#6366F1", fontSize: "1.4rem", fontWeight: "900", margin: "4px 0 12px" }}>
              Ваше место: {medals[myPos - 1] ?? `${myPos}.`}
            </p>
            {sorted.map((t, i) => (
              <div key={t.id} style={{ ...s.otherTeam, color: t.id === myTeamId ? "#E4E4E7" : "#A1A1AA" }}>
                <span>{medals[i] ?? `${i + 1}.`} {t.name}{t.id === myTeamId ? " (вы)" : ""}</span>
                <span style={{ color: t.score === maxScore ? "#6366F1" : "#A1A1AA", fontWeight: "700" }}>
                  {t.score}
                </span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Mini scoreboard */}
      {gameState?.status !== "GAME_OVER" && gameState && gameState.teams.length > 1 && (
        <div style={s.othersBlock}>
          {gameState.teams
            .filter((t) => t.id !== myTeamId)
            .map((t) => (
              <div key={t.id} style={s.otherTeam}>
                <span style={{ color: t.connected ? "#A1A1AA" : "#3F3F46" }}>
                  {t.name}
                </span>
                <span style={{ color: "#6366F1", fontWeight: "700" }}>
                  {t.score}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

export function PlayerPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [myTeamId, setMyTeamId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);
  const myTeamIdRef = useRef<string | null>(null);
  const sounds = useSounds();

  const tryReconnect = useCallback(() => {
    if (!gameId) return;
    const savedId = localStorage.getItem(`teamId_${gameId}`);
    const savedToken = localStorage.getItem(`joinToken_${gameId}`);
    if (!savedId || !savedToken) return;

    socket.emit(
      "player:join",
      { gameId, teamName: "", existingTeamId: savedId, joinToken: savedToken },
      (res: JoinResponse) => {
        if (res.ok && res.teamId) {
          setMyTeamId(res.teamId);
        } else {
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
    socket.connect();
    socket.on("connect", tryReconnect);
    socket.on("game:state", (s: PublicGameState) => {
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
      setGameState(s);
    });
    socket.on("error", (e: { message: string }) => setError(e.message));

    return () => {
      socket.off("connect", tryReconnect);
      socket.off("game:state");
      socket.off("error");
      socket.disconnect();
    };
  }, [tryReconnect, sounds]);

  function handleBuzz() {
    if (!gameId || !myTeamId) return;
    const joinToken = localStorage.getItem(`joinToken_${gameId}`);
    if (!joinToken) return;
    socket.emit("player:buzz", { gameId, teamId: myTeamId, joinToken });
  }

  function handleJoin(teamName: string) {
    if (!gameId) return;
    setJoining(true);
    setError(null);
    socket.emit(
      "player:join",
      { gameId, teamName },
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

  if (!myTeamId) {
    return <JoinForm onJoin={handleJoin} joining={joining} error={error} />;
  }

  return <PlayerView gameState={gameState} myTeamId={myTeamId} onBuzz={handleBuzz} />;
}

const s: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100vh",
    background: "#09090B",
    color: "#E4E4E7",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter', system-ui, sans-serif",
    padding: "1.5rem",
    gap: "1.2rem",
  },
  cardShell: {
    background: "linear-gradient(rgba(255,255,255,0.15), rgba(0,0,0,0))",
    borderRadius: "13px",
    padding: "1px",
    width: "100%",
    maxWidth: "360px",
  },
  cardInner: {
    background: "rgba(9,9,11,0.92)",
    borderRadius: "12px",
    padding: "32px 24px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    backdropFilter: "blur(24px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px",
  },
  logo: {
    fontSize: "2rem",
    fontWeight: "900",
    color: "#E4E4E7",
    letterSpacing: "0.12em",
    margin: "0 0 4px",
    textAlign: "center",
  },
  logoSub: {
    color: "#52525B",
    fontSize: "0.8rem",
    margin: "0 0 24px",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    fontWeight: "600",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    width: "100%",
  },
  label: {
    color: "#A1A1AA",
    fontSize: "0.75rem",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    fontWeight: "600",
  },
  input: {
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: "7px",
    color: "#E4E4E7",
    fontSize: "1.1rem",
    padding: "12px 16px",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
    fontFamily: "'Inter', system-ui, sans-serif",
    transition: "border-color 0.15s ease",
  },
  error: {
    color: "#f87171",
    background: "rgba(239,68,68,0.08)",
    border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: "7px",
    padding: "8px 12px",
    margin: 0,
    fontSize: "0.85rem",
    textAlign: "center",
  },
  btnPrimary: {
    background: "#6366F1",
    color: "#F4F4F5",
    border: "none",
    borderRadius: "7px",
    padding: "14px",
    fontSize: "1rem",
    fontWeight: "600",
    cursor: "pointer",
    width: "100%",
    fontFamily: "'Inter', system-ui, sans-serif",
    letterSpacing: "0.02em",
    transition: "opacity 0.15s ease",
  },
  scoreHeader: {
    textAlign: "center",
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "12px",
    padding: "16px 32px",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
  },
  teamName: {
    fontSize: "1.4rem",
    fontWeight: "700",
    color: "#E4E4E7",
    margin: "0 0 4px",
  },
  score: {
    margin: 0,
  },
  scoreValue: {
    fontSize: "2.5rem",
    fontWeight: "900",
    color: "#6366F1",
  },
  scorePts: {
    fontSize: "1rem",
    color: "#A1A1AA",
    fontWeight: "400",
  },
  statusText: {
    fontSize: "1rem",
    color: "#A1A1AA",
    textAlign: "center",
    margin: 0,
    fontWeight: "600",
  },
  buzzer: {
    width: "min(280px, 80vw)",
    height: "min(280px, 80vw)",
    borderRadius: "50%",
    fontSize: "1.3rem",
    fontWeight: "900",
    letterSpacing: "0.06em",
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  gameOverBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    width: "100%",
    maxWidth: "320px",
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "12px",
    padding: "20px",
    textAlign: "center",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
  },
  othersBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "300px",
    borderTop: "1px solid rgba(255,255,255,0.06)",
    paddingTop: "0.75rem",
  },
  otherTeam: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "0.95rem",
    padding: "2px 0",
  },
};
