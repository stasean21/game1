import { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";

type JoinResponse = {
  ok: boolean;
  teamId?: string;
  joinToken?: string;
  error?: string;
};

// Состояние кнопки «Ответить» — логика уже написана, кнопка появится в Этапе 7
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
    case "LOBBY":
      return "Ждём начала игры";
    case "THEME_SELECTION":
      return "Ведущий выбирает темы";
    case "ROUND_BOARD":
      return "Ведущий открывает вопрос";
    case "QUESTION_OPENED":
      return "Ждите разрешения ведущего";
    case "BUZZER_OPEN":
      if (currentQuestion?.excludedTeamIds.includes(myTeamId))
        return "Вы уже ошиблись на этом вопросе";
      return "Нажмите кнопку!";
    case "PLAYER_ANSWERING": {
      if (currentQuestion?.answeringTeamId === myTeamId) return "Вы отвечаете!";
      const who = teams.find((t) => t.id === currentQuestion?.answeringTeamId);
      return `Отвечает: ${who?.name ?? "…"}`;
    }
    case "ANSWER_RESULT":
      return "Ведущий объявляет результат";
    case "ROUND_BREAK":
      return "Перерыв между раундами";
    case "GAME_OVER":
      return "Игра завершена";
    default:
      return status;
  }
}

// ── Компонент формы входа ────────────────────────────────────────────────────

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
      <h1 style={s.logo}>СВОЯ ИГРА</h1>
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
            ...s.btnBig,
            opacity: !name.trim() || joining ? 0.5 : 1,
          }}
          type="submit"
          disabled={!name.trim() || joining}
        >
          {joining ? "Подключаемся…" : "Подтвердить"}
        </button>
      </form>
    </div>
  );
}

// ── Компонент панели игрока ───────────────────────────────────────────────────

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

  const buzzerColors: Record<BuzzerState, string> = {
    enabled: "#16a34a",
    pressed: "#2563eb",
    locked: "#374151",
    excluded: "#7f1d1d",
    disabled: "#1f2937",
  };

  return (
    <div style={s.container}>
      {/* Шапка */}
      <div style={s.teamHeader}>
        <p style={s.teamName}>{myTeam?.name ?? "…"}</p>
        <p style={s.score}>
          {myTeam !== undefined
            ? `${myTeam.score >= 0 ? "+" : ""}${myTeam.score}`
            : "0"}{" "}
          <span style={s.pts}>очков</span>
        </p>
      </div>

      {/* Статус */}
      <p style={s.statusText}>{statusText}</p>

      {/* Таймер во время BUZZER_OPEN */}
      {gameState?.status === "BUZZER_OPEN" && (
        <p style={{
          fontSize: "2rem",
          fontWeight: "900",
          margin: 0,
          color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#9ca3af",
        }}>
          {timeLeft}с
        </p>
      )}

      {/* Кнопка «Ответить» */}
      <button
        style={{
          ...s.buzzer,
          background: buzzerColors[buzzerState],
          cursor: buzzerState === "enabled" ? "pointer" : "not-allowed",
          transform: buzzerState === "pressed" ? "scale(0.97)" : "scale(1)",
          boxShadow: buzzerState === "enabled"
            ? "0 0 40px rgba(22,163,74,0.5)"
            : "0 8px 32px rgba(0,0,0,0.5)",
        }}
        disabled={buzzerState !== "enabled"}
        onClick={() => buzzerState === "enabled" && onBuzz()}
      >
        {buzzerState === "pressed" && "ВЫ НАЖАЛИ!"}
        {buzzerState === "locked" && "ОТВЕЧАЕТ ДРУГОЙ"}
        {buzzerState === "excluded" && "ВЫ ОШИБЛИСЬ"}
        {(buzzerState === "disabled" || buzzerState === "enabled") && "ОТВЕТИТЬ"}
      </button>

      {/* Финальный экран GAME_OVER */}
      {gameState?.status === "GAME_OVER" && (() => {
        const sorted = [...(gameState.teams ?? [])].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        const myPos = sorted.findIndex((t) => t.id === myTeamId) + 1;
        const medals = ["🥇", "🥈", "🥉"];
        return (
          <div style={s.gameOverBlock}>
            <p style={{ color: "#93c5fd", fontSize: "1rem", margin: 0, letterSpacing: "0.1em" }}>
              ИГРА ЗАВЕРШЕНА
            </p>
            <p style={{ color: "#ffd700", fontSize: "1.5rem", fontWeight: "900", margin: "4px 0 12px" }}>
              Ваше место: {medals[myPos - 1] ?? `${myPos}.`}
            </p>
            {sorted.map((t, i) => (
              <div key={t.id} style={{ ...s.otherTeam, color: t.id === myTeamId ? "#fff" : "#9ca3af" }}>
                <span>{medals[i] ?? `${i + 1}.`} {t.name}{t.id === myTeamId ? " (вы)" : ""}</span>
                <span style={{ color: t.score === maxScore ? "#ffd700" : "#9ca3af", fontWeight: "bold" }}>
                  {t.score}
                </span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Мини-табло других команд (не в GAME_OVER) */}
      {gameState?.status !== "GAME_OVER" && gameState && gameState.teams.length > 1 && (
        <div style={s.othersBlock}>
          {gameState.teams
            .filter((t) => t.id !== myTeamId)
            .map((t) => (
              <div key={t.id} style={s.otherTeam}>
                <span style={{ color: t.connected ? "#9ca3af" : "#4b5563" }}>
                  {t.name}
                </span>
                <span style={{ color: "#ffd700", fontWeight: "bold" }}>
                  {t.score}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

// ── Главный компонент страницы ────────────────────────────────────────────────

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
          // Токен протух (например, сервер перезапустился) — очищаем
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
        // Кто-то нажал бузер — звук для всех игроков
        if (prev.status === "BUZZER_OPEN" && s.status === "PLAYER_ANSWERING") {
          sounds.playBuzz();
        }
        // Изменение моего счёта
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

// ── Стили ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100vh",
    background: "#0a1628",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "sans-serif",
    padding: "1.5rem",
    gap: "1.2rem",
  },
  logo: {
    fontSize: "2.2rem",
    fontWeight: "900",
    color: "#ffd700",
    letterSpacing: "0.1em",
    margin: 0,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    width: "100%",
    maxWidth: "340px",
  },
  label: {
    color: "#9ca3af",
    fontSize: "0.9rem",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  },
  input: {
    background: "#1f2937",
    border: "2px solid #374151",
    borderRadius: "10px",
    color: "#fff",
    fontSize: "1.3rem",
    padding: "12px 16px",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  error: {
    color: "#f87171",
    background: "#1f1414",
    border: "1px solid #7f1d1d",
    borderRadius: "8px",
    padding: "8px 12px",
    margin: 0,
    fontSize: "0.9rem",
    textAlign: "center",
  },
  btnBig: {
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: "12px",
    padding: "16px",
    fontSize: "1.2rem",
    fontWeight: "bold",
    cursor: "pointer",
    width: "100%",
  },
  teamHeader: {
    textAlign: "center",
  },
  teamName: {
    fontSize: "1.8rem",
    fontWeight: "bold",
    color: "#fff",
    margin: "0 0 4px",
  },
  score: {
    fontSize: "2.5rem",
    fontWeight: "900",
    color: "#ffd700",
    margin: 0,
  },
  pts: {
    fontSize: "1rem",
    color: "#9ca3af",
    fontWeight: "normal",
  },
  statusText: {
    fontSize: "1.1rem",
    color: "#93c5fd",
    textAlign: "center",
    margin: 0,
  },
  buzzer: {
    width: "min(280px, 80vw)",
    height: "min(280px, 80vw)",
    borderRadius: "50%",
    border: "6px solid rgba(255,255,255,0.15)",
    color: "#fff",
    fontSize: "1.5rem",
    fontWeight: "900",
    letterSpacing: "0.05em",
    cursor: "not-allowed",
    transition: "transform 0.1s ease, background 0.2s ease",
    boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
  },
  gameOverBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    width: "100%",
    maxWidth: "320px",
    background: "#1f2937",
    borderRadius: "12px",
    padding: "16px",
    textAlign: "center" as const,
  },
  othersBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "300px",
    borderTop: "1px solid #1f2937",
    paddingTop: "0.75rem",
  },
  otherTeam: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "0.95rem",
  },
};
