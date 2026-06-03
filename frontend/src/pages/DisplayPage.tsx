import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { GameBoard } from "../components/GameBoard";
import { useCountdown } from "../hooks/useCountdown";
import { useSounds } from "../hooks/useSounds";
import "../animations.css";

export function DisplayPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);
  const sounds = useSounds();

  const playerUrl = `${window.location.origin}/player/${gameId}`;
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  useEffect(() => {
    socket.connect();
    socket.on("game:state", (state: PublicGameState) => {
      const prev = prevStateRef.current;
      if (prev) {
        // Кто-то нажал бузер
        if (prev.status === "BUZZER_OPEN" && state.status === "PLAYER_ANSWERING") {
          sounds.playBuzz();
        }
        // Изменение очков
        for (const team of state.teams) {
          const prevTeam = prev.teams.find((t) => t.id === team.id);
          if (prevTeam && team.score > prevTeam.score) sounds.playCorrect();
          if (prevTeam && team.score < prevTeam.score) sounds.playWrong();
        }
      }
      prevStateRef.current = state;
      setGameState(state);
    });
    socket.on("error", (err: { code: string; message: string }) => {
      setError(err.message);
    });

    if (gameId) {
      socket.emit("display:join", { gameId });
    }

    return () => {
      socket.off("game:state");
      socket.off("error");
      socket.disconnect();
    };
  }, [gameId, sounds]);

  if (error) {
    return (
      <div style={s.container}>
        <p style={s.errorText}>{error}</p>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div style={s.container}>
        <p style={s.waiting}>Подключение к игре {gameId}…</p>
      </div>
    );
  }

  return (
    <div style={s.container}>
      {/* Заголовок */}
      <h1 style={s.gameTitle}>СВОЯ ИГРА</h1>

      {/* Статус LOBBY */}
      {gameState.status === "LOBBY" && (
        <div style={s.lobbyLayout}>
          {/* QR-код */}
          <div style={s.qrBlock}>
            <p style={s.scanText}>Сканируйте QR-код для входа</p>
            <div style={s.qrWrapper}>
              <QRCodeSVG
                value={playerUrl}
                size={220}
                bgColor="#0a1628"
                fgColor="#ffffff"
                level="M"
              />
            </div>
            <p style={s.gameCode}>Код игры: {gameState.gameId}</p>
            <p style={s.urlHint}>{playerUrl}</p>
          </div>

          {/* Список команд */}
          <div style={s.teamsBlock}>
            <h2 style={s.teamsTitle}>Подключённые команды</h2>
            <ul style={s.teamsList}>
              {Array.from({ length: 3 }).map((_, i) => {
                const team = gameState.teams[i];
                return (
                  <li key={i} style={s.teamRow}>
                    <span style={s.teamNumber}>{i + 1}.</span>
                    {team ? (
                      <span style={s.teamName}>{team.name}</span>
                    ) : (
                      <span style={s.teamEmpty}>Ожидание…</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* THEME_SELECTION */}
      {gameState.status === "THEME_SELECTION" && (
        <div style={s.themeSelectionLayout}>
          <h2 style={s.roundTitle}>
            Раунд {gameState.currentRound} — Выбор тем
          </h2>
          <p style={s.roundSubtitle}>
            Ведущий выбирает 5 тем из {gameState.availableThemes.length} доступных
          </p>
          <div style={s.themeGrid}>
            {gameState.availableThemes.map((t) => {
              const selected = gameState.currentRoundThemes.some((ct) => ct.id === t.id);
              return (
                <div
                  key={t.id}
                  style={{
                    ...s.themeCard,
                    background: selected ? "#1e40af" : "#132040",
                    border: selected ? "2px solid #3b82f6" : "2px solid #1e3a5f",
                    transform: selected ? "scale(1.04)" : "scale(1)",
                  }}
                >
                  {selected && <span style={s.checkmark}>✓</span>}
                  <span>{t.title}</span>
                </div>
              );
            })}
          </div>
          <p style={s.selectedCount}>
            Выбрано:{" "}
            <strong style={{ color: gameState.currentRoundThemes.length === 5 ? "#4ade80" : "#ffd700" }}>
              {gameState.currentRoundThemes.length} / 5
            </strong>
          </p>
        </div>
      )}

      {/* ROUND_BOARD — игровое поле */}
      {gameState.status === "ROUND_BOARD" && (
        <GameBoard
          themes={gameState.currentRoundThemes}
          teams={gameState.teams}
          currentRound={gameState.currentRound}
        />
      )}

      {/* BUZZER_OPEN — вопрос открыт, кнопка активна */}
      {gameState.status === "BUZZER_OPEN" && gameState.currentQuestion && (
        <div style={s.questionLayout}>
          <p style={s.questionMeta}>
            {gameState.currentQuestion.themeTitle} — {gameState.currentQuestion.price} очков
          </p>
          <p style={s.questionText}>{gameState.currentQuestion.text}</p>
          <div style={{
            ...s.timerRing,
            color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#fff",
            borderColor: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#374151",
          }}>
            {timeLeft}
          </div>
        </div>
      )}

      {/* PLAYER_ANSWERING — кто-то нажал */}
      {gameState.status === "PLAYER_ANSWERING" && gameState.currentQuestion && (() => {
        const team = gameState.teams.find(
          (t) => t.id === gameState.currentQuestion!.answeringTeamId
        );
        return (
          <div style={s.questionLayout}>
            <p style={s.questionMeta}>
              {gameState.currentQuestion.themeTitle} — {gameState.currentQuestion.price} очков
            </p>
            <p style={s.questionText}>{gameState.currentQuestion.text}</p>
            <div style={s.answeringBadge}>
              Отвечает: <strong>{team?.name ?? "…"}</strong>
            </div>
          </div>
        );
      })()}

      {/* ROUND_BREAK — перерыв между раундами */}
      {gameState.status === "ROUND_BREAK" && (
        <div style={s.roundBreakLayout}>
          <p style={s.roundBreakEyebrow}>РАУНД {gameState.currentRound} ЗАВЕРШЁН</p>
          <h2 style={s.roundBreakTitle}>Итоги раунда</h2>
          <div style={s.scoreBoardList}>
            {[...gameState.teams]
              .sort((a, b) => b.score - a.score)
              .map((t, i) => (
                <div key={t.id} style={s.scoreBoardRow}>
                  <span style={{ ...s.scoreBoardPos, color: i === 0 ? "#ffd700" : "#9ca3af" }}>
                    {i + 1}
                  </span>
                  <span style={s.scoreBoardName}>{t.name}</span>
                  <span style={s.scoreBoardScore}>{t.score}</span>
                </div>
              ))}
          </div>
          <p style={s.waitingHost}>Ведущий запустит следующий раунд…</p>
        </div>
      )}

      {/* GAME_OVER — финальный экран */}
      {gameState.status === "GAME_OVER" && (() => {
        const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        const medals = ["🥇", "🥈", "🥉"];
        return (
          <div style={s.gameOverLayout}>
            <p style={s.gameOverEyebrow}>ИГРА ЗАВЕРШЕНА</p>
            <h1 className="winner-name" style={s.gameOverTitle}>
              {sorted
                .filter((t) => t.score === maxScore)
                .map((t) => t.name)
                .join(" & ")}
            </h1>
            <p className="fade-in-up" style={{ color: "#93c5fd", fontSize: "1.4rem", margin: "0 0 2.5rem" }}>
              {sorted.filter((t) => t.score === maxScore).length > 1 ? "Ничья!" : "Победитель!"}
            </p>
            <div style={s.scoreBoardList}>
              {sorted.map((t, i) => (
                <div key={t.id} style={s.scoreBoardRow}>
                  <span style={s.scoreBoardPos}>{medals[i] ?? `${i + 1}.`}</span>
                  <span style={{ ...s.scoreBoardName, color: t.score === maxScore ? "#ffd700" : "#fff" }}>
                    {t.name}
                  </span>
                  <span style={s.scoreBoardScore}>{t.score}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Неизвестные статусы */}
      {!["LOBBY", "THEME_SELECTION", "ROUND_BOARD", "QUESTION_OPENED",
          "BUZZER_OPEN", "PLAYER_ANSWERING", "ROUND_BREAK", "GAME_OVER"].includes(gameState.status) && (
        <p style={s.waiting}>Статус: {gameState.status}</p>
      )}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100vh",
    background: "#0a1628",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Arial Black', 'Arial Bold', sans-serif",
    padding: "2rem",
  },
  gameTitle: {
    fontSize: "clamp(2.5rem, 6vw, 5rem)",
    fontWeight: "900",
    color: "#ffd700",
    letterSpacing: "0.15em",
    textShadow: "0 0 30px rgba(255,215,0,0.4)",
    margin: "0 0 2rem",
    textAlign: "center",
  },
  lobbyLayout: {
    display: "flex",
    gap: "4rem",
    alignItems: "flex-start",
    flexWrap: "wrap",
    justifyContent: "center",
    width: "100%",
    maxWidth: "1000px",
  },
  qrBlock: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "0.75rem",
  },
  scanText: {
    fontSize: "1.4rem",
    color: "#93c5fd",
    margin: 0,
    textAlign: "center",
    fontWeight: "bold",
  },
  qrWrapper: {
    background: "#0a1628",
    border: "4px solid #1e40af",
    borderRadius: "16px",
    padding: "16px",
  },
  gameCode: {
    fontSize: "1.8rem",
    color: "#ffd700",
    fontWeight: "bold",
    letterSpacing: "0.2em",
    margin: 0,
  },
  urlHint: {
    fontSize: "0.85rem",
    color: "#4b5563",
    margin: 0,
    wordBreak: "break-all",
    textAlign: "center",
    maxWidth: "260px",
  },
  teamsBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    minWidth: "260px",
  },
  teamsTitle: {
    fontSize: "1.4rem",
    color: "#93c5fd",
    margin: 0,
    fontWeight: "bold",
  },
  teamsList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
  },
  teamRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    background: "#132040",
    border: "1px solid #1e3a5f",
    borderRadius: "10px",
    padding: "12px 16px",
  },
  teamNumber: {
    fontSize: "1.4rem",
    color: "#4b5563",
    fontWeight: "bold",
    minWidth: "24px",
  },
  teamName: {
    fontSize: "1.4rem",
    color: "#fff",
    fontWeight: "bold",
  },
  teamEmpty: {
    fontSize: "1.2rem",
    color: "#374151",
    fontStyle: "italic",
  },
  waiting: {
    color: "#6b7280",
    fontSize: "1.2rem",
  },
  errorText: {
    color: "#f87171",
    fontSize: "1.2rem",
  },
  themeSelectionLayout: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.5rem",
    width: "100%",
    maxWidth: "1100px",
  },
  roundTitle: {
    fontSize: "clamp(1.8rem, 4vw, 3rem)",
    fontWeight: "900",
    color: "#ffd700",
    margin: 0,
    textAlign: "center",
  },
  roundSubtitle: {
    fontSize: "1.2rem",
    color: "#93c5fd",
    margin: 0,
    textAlign: "center",
  },
  themeGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    justifyContent: "center",
  },
  themeCard: {
    borderRadius: "12px",
    padding: "14px 20px",
    fontSize: "1.1rem",
    fontWeight: "bold",
    color: "#fff",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    gap: "6px",
  },
  checkmark: {
    color: "#93c5fd",
    fontSize: "1rem",
  },
  selectedCount: {
    fontSize: "1.4rem",
    color: "#9ca3af",
    margin: 0,
  },
  questionLayout: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2rem",
    maxWidth: "960px",
    width: "100%",
    padding: "2rem",
  },
  questionMeta: {
    fontSize: "clamp(1.1rem, 2vw, 1.8rem)",
    color: "#93c5fd",
    fontWeight: "bold",
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
    margin: 0,
  },
  questionText: {
    fontSize: "clamp(1.8rem, 4.5vw, 4rem)",
    fontWeight: "900",
    color: "#fff",
    textAlign: "center" as const,
    lineHeight: 1.3,
    margin: 0,
    textShadow: "0 2px 30px rgba(255,255,255,0.15)",
  },
  timerRing: {
    width: "clamp(80px, 12vw, 130px)",
    height: "clamp(80px, 12vw, 130px)",
    borderRadius: "50%",
    border: "4px solid",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "clamp(2rem, 5vw, 4rem)",
    fontWeight: "900",
    fontFamily: "'Arial Black', sans-serif",
    transition: "color 0.3s, border-color 0.3s",
  },
  roundBreakLayout: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    gap: "1.5rem",
    width: "100%",
    maxWidth: "700px",
  },
  roundBreakEyebrow: {
    fontSize: "clamp(1rem, 2vw, 1.6rem)",
    color: "#93c5fd",
    fontWeight: "bold",
    letterSpacing: "0.12em",
    textTransform: "uppercase" as const,
    margin: 0,
  },
  roundBreakTitle: {
    fontSize: "clamp(2rem, 5vw, 4rem)",
    fontWeight: "900",
    color: "#ffd700",
    margin: 0,
  },
  waitingHost: {
    color: "#4b5563",
    fontSize: "1rem",
    margin: 0,
  },
  scoreBoardList: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "12px",
    width: "100%",
    maxWidth: "560px",
  },
  scoreBoardRow: {
    display: "flex",
    alignItems: "center",
    gap: "1rem",
    background: "#132040",
    border: "1px solid #1e3a5f",
    borderRadius: "12px",
    padding: "14px 20px",
  },
  scoreBoardPos: {
    fontSize: "1.6rem",
    fontWeight: "900",
    minWidth: "2rem",
    textAlign: "center" as const,
  },
  scoreBoardName: {
    flex: 1,
    fontSize: "clamp(1.2rem, 2.5vw, 1.8rem)",
    fontWeight: "bold",
    color: "#fff",
  },
  scoreBoardScore: {
    fontSize: "clamp(1.4rem, 3vw, 2.2rem)",
    fontWeight: "900",
    color: "#ffd700",
  },
  gameOverLayout: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    gap: "1rem",
    width: "100%",
    maxWidth: "700px",
  },
  gameOverEyebrow: {
    fontSize: "clamp(1rem, 2vw, 1.6rem)",
    color: "#93c5fd",
    fontWeight: "bold",
    letterSpacing: "0.15em",
    textTransform: "uppercase" as const,
    margin: 0,
  },
  gameOverTitle: {
    fontSize: "clamp(2.5rem, 7vw, 5.5rem)",
    fontWeight: "900",
    color: "#ffd700",
    textAlign: "center" as const,
    textShadow: "0 0 40px rgba(255,215,0,0.5)",
    margin: 0,
    lineHeight: 1.1,
  },
  answeringBadge: {
    background: "#1e3a8a",
    border: "2px solid #3b82f6",
    borderRadius: "16px",
    padding: "clamp(12px, 2vw, 24px) clamp(24px, 4vw, 48px)",
    fontSize: "clamp(1.4rem, 3vw, 2.8rem)",
    color: "#fff",
    fontWeight: "bold",
  },
};
