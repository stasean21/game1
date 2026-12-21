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
  const audioRef = useRef<HTMLAudioElement>(null);
  const sounds = useSounds();

  const playerUrl = `${window.location.origin}/player/${gameId}`;
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  useEffect(() => {
    function joinRoom() {
      prevStateRef.current = null;
      if (gameId) socket.emit("display:join", { gameId });
    }
    socket.on("connect", joinRoom);
    socket.on("game:state", (state: PublicGameState) => {
      if (state.gameId !== gameId) return;
      setError(null);
      const prev = prevStateRef.current;
      if (prev) {
        if (prev.status === "BUZZER_OPEN" && state.status === "PLAYER_ANSWERING") {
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
      <h1 style={s.gameTitle}>СВОЯ ИГРА</h1>

      {/* LOBBY */}
      {gameState.status === "LOBBY" && (
        <div style={s.lobbyLayout}>
          <div style={s.card}>
            <p style={s.scanText}>Сканируйте QR-код для входа</p>
            <div style={s.qrWrapper}>
              <QRCodeSVG
                value={playerUrl}
                size={200}
                bgColor="#09090B"
                fgColor="#E4E4E7"
                level="M"
              />
            </div>
            <p style={s.gameCode}>{gameState.gameId}</p>
            <p style={s.urlHint}>{playerUrl}</p>
          </div>

          <div style={s.card}>
            <h2 style={s.cardTitle}>Подключённые команды</h2>
            <ul style={s.teamsList}>
              {Array.from({ length: 3 }).map((_, i) => {
                const team = gameState.teams[i];
                return (
                  <li key={i} style={s.teamRow}>
                    <span style={s.teamNumber}>{i + 1}</span>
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
          <h2 style={s.sectionTitle}>
            Раунд {gameState.currentRound} — Выбор тем
          </h2>
          <p style={s.sectionSubtitle}>
            Ведущий выбирает 5 тем из {gameState.availableThemes.length} доступных
          </p>
          <div style={s.themeGrid}>
            {gameState.availableThemes.map((t) => {
              const selected = gameState.currentRoundThemes.some((ct) => ct.id === t.id);
              return (
                <div
                  key={t.id}
                  style={{
                    ...s.themeChip,
                    background: selected
                      ? "rgba(99, 102, 241, 0.25)"
                      : "rgba(255, 255, 255, 0.04)",
                    border: selected
                      ? "1px solid rgba(99, 102, 241, 0.6)"
                      : "1px solid rgba(255, 255, 255, 0.08)",
                    color: selected ? "#E4E4E7" : "#A1A1AA",
                    transform: selected ? "scale(1.04)" : "scale(1)",
                  }}
                >
                  {selected && <span style={{ color: "#6366F1", marginRight: "6px" }}>✓</span>}
                  <span>{t.title}</span>
                </div>
              );
            })}
          </div>
          <p style={s.selectedCount}>
            Выбрано:{" "}
            <strong style={{ color: gameState.currentRoundThemes.length === 5 ? "#10B981" : "#6366F1" }}>
              {gameState.currentRoundThemes.length} / 5
            </strong>
          </p>
        </div>
      )}

      {/* ROUND_BOARD */}
      {gameState.status === "ROUND_BOARD" && (
        <GameBoard
          themes={gameState.currentRoundThemes}
          teams={gameState.teams}
          currentRound={gameState.currentRound}
        />
      )}

      {/* BUZZER_OPEN */}
      {gameState.status === "BUZZER_OPEN" && gameState.currentQuestion && (
        <div style={s.questionLayout}>
          <p style={s.questionMeta}>
            {gameState.currentQuestion.themeTitle} · {gameState.currentQuestion.price} очков
          </p>
          {gameState.currentQuestion.media?.type === "image" && gameState.currentQuestion.media.url && (
            <QuestionImage url={gameState.currentQuestion.media.url} />
          )}
          {gameState.currentQuestion.media?.type === "audio" && gameState.currentQuestion.media.url && (
            <QuestionAudio url={gameState.currentQuestion.media.url} audioRef={audioRef} />
          )}
          <p style={s.questionText}>{gameState.currentQuestion.text}</p>
          <div style={{
            ...s.timerRing,
            color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#E4E4E7",
            borderColor: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "rgba(99,102,241,0.5)",
            boxShadow: timeLeft <= 5
              ? "0 0 20px rgba(239,68,68,0.3)"
              : "rgba(99,102,241,0.2) 0px 0px 20px 0px",
          }}>
            {timeLeft}
          </div>
        </div>
      )}

      {/* PLAYER_ANSWERING */}
      {gameState.status === "PLAYER_ANSWERING" && gameState.currentQuestion && (() => {
        const team = gameState.teams.find(
          (t) => t.id === gameState.currentQuestion!.answeringTeamId
        );
        return (
          <div style={s.questionLayout}>
            <p style={s.questionMeta}>
              {gameState.currentQuestion.themeTitle} · {gameState.currentQuestion.price} очков
            </p>
            {gameState.currentQuestion.media?.type === "image" && gameState.currentQuestion.media.url && (
              <QuestionImage url={gameState.currentQuestion.media.url} />
            )}
            {gameState.currentQuestion.media?.type === "audio" && gameState.currentQuestion.media.url && (
              <QuestionAudio url={gameState.currentQuestion.media.url} audioRef={audioRef} />
            )}
            <p style={s.questionText}>{gameState.currentQuestion.text}</p>
            <div style={s.answeringBadge}>
              Отвечает: <strong style={{ color: "#E4E4E7" }}>{team?.name ?? "…"}</strong>
            </div>
          </div>
        );
      })()}

      {/* ROUND_BREAK */}
      {gameState.status === "ROUND_BREAK" && (
        <div style={s.centeredLayout}>
          <p style={s.eyebrow}>РАУНД {gameState.currentRound} ЗАВЕРШЁН</p>
          <h2 style={s.sectionTitle}>Итоги раунда</h2>
          <div style={s.scoreBoardList}>
            {[...gameState.teams]
              .sort((a, b) => b.score - a.score)
              .map((t, i) => (
                <div key={t.id} style={s.scoreBoardRow}>
                  <span style={{ ...s.scoreBoardPos, color: i === 0 ? "#6366F1" : "#A1A1AA" }}>
                    {i + 1}
                  </span>
                  <span style={s.scoreBoardName}>{t.name}</span>
                  <span style={s.scoreBoardScore}>{t.score}</span>
                </div>
              ))}
          </div>
          <p style={s.waiting}>Ведущий запустит следующий раунд…</p>
        </div>
      )}

      {/* GAME_OVER */}
      {gameState.status === "GAME_OVER" && (() => {
        const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        const medals = ["🥇", "🥈", "🥉"];
        return (
          <div style={s.centeredLayout}>
            <p style={s.eyebrow}>ИГРА ЗАВЕРШЕНА</p>
            <h1 className="winner-name" style={s.gameOverTitle}>
              {sorted
                .filter((t) => t.score === maxScore)
                .map((t) => t.name)
                .join(" & ")}
            </h1>
            <p className="fade-in-up" style={{ color: "#06B6D4", fontSize: "1.4rem", margin: "0 0 2.5rem" }}>
              {sorted.filter((t) => t.score === maxScore).length > 1 ? "Ничья!" : "Победитель!"}
            </p>
            <div style={s.scoreBoardList}>
              {sorted.map((t, i) => (
                <div key={t.id} style={s.scoreBoardRow}>
                  <span style={s.scoreBoardPos}>{medals[i] ?? `${i + 1}.`}</span>
                  <span style={{ ...s.scoreBoardName, color: t.score === maxScore ? "#E4E4E7" : "#A1A1AA" }}>
                    {t.name}
                  </span>
                  <span style={{ ...s.scoreBoardScore, color: t.score === maxScore ? "#6366F1" : "#A1A1AA" }}>
                    {t.score}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {!["LOBBY", "THEME_SELECTION", "ROUND_BOARD", "QUESTION_OPENED",
          "BUZZER_OPEN", "PLAYER_ANSWERING", "ROUND_BREAK", "GAME_OVER"].includes(gameState.status) && (
        <p style={s.waiting}>Статус: {gameState.status}</p>
      )}
    </div>
  );
}

function QuestionImage({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <p style={s.mediaError}>Изображение недоступно</p>;
  }

  return (
    <div style={s.questionImageWrap}>
      <img
        src={url}
        alt=""
        style={s.questionImage}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function QuestionAudio({
  url,
  audioRef,
}: {
  url: string;
  audioRef: React.RefObject<HTMLAudioElement>;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <p style={s.mediaError}>Аудиофайл недоступен</p>;
  }

  return (
    <audio
      ref={audioRef}
      controls
      src={url}
      style={s.questionAudio}
      onError={() => setFailed(true)}
    >
      Аудиофайл недоступен
    </audio>
  );
}

const card: React.CSSProperties = {
  background: "rgba(9, 9, 11, 0.8)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: "12px",
  padding: "18px",
  backdropFilter: "blur(12px)",
  boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
};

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
    padding: "2rem",
  },
  gameTitle: {
    fontSize: "clamp(2.5rem, 6vw, 5rem)",
    fontWeight: "900",
    color: "#E4E4E7",
    letterSpacing: "0.15em",
    textShadow: "0 0 40px rgba(99,102,241,0.35)",
    margin: "0 0 2rem",
    textAlign: "center",
  },
  lobbyLayout: {
    display: "flex",
    gap: "24px",
    alignItems: "flex-start",
    flexWrap: "wrap",
    justifyContent: "center",
    width: "100%",
    maxWidth: "1000px",
  },
  card,
  scanText: {
    fontSize: "1.2rem",
    color: "#A1A1AA",
    margin: "0 0 16px",
    textAlign: "center",
    fontWeight: "600",
  },
  qrWrapper: {
    background: "#09090B",
    border: "1px solid rgba(99,102,241,0.4)",
    borderRadius: "12px",
    padding: "16px",
    display: "inline-block",
    boxShadow: "rgba(99,102,241,0.2) 0px 0px 20px 0px",
  },
  gameCode: {
    fontSize: "2rem",
    color: "#6366F1",
    fontWeight: "900",
    letterSpacing: "0.25em",
    margin: "16px 0 4px",
    textAlign: "center",
  },
  urlHint: {
    fontSize: "0.8rem",
    color: "#52525B",
    margin: 0,
    wordBreak: "break-all",
    textAlign: "center",
    maxWidth: "260px",
  },
  cardTitle: {
    fontSize: "1.2rem",
    color: "#E4E4E7",
    margin: "0 0 16px",
    fontWeight: "700",
  },
  teamsList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    minWidth: "240px",
  },
  teamRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.06)",
    borderRadius: "8px",
    padding: "12px 16px",
  },
  teamNumber: {
    fontSize: "1rem",
    color: "#52525B",
    fontWeight: "700",
    minWidth: "20px",
  },
  teamName: {
    fontSize: "1.2rem",
    color: "#E4E4E7",
    fontWeight: "600",
  },
  teamEmpty: {
    fontSize: "1rem",
    color: "#3F3F46",
    fontStyle: "italic",
  },
  waiting: {
    color: "#52525B",
    fontSize: "1rem",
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
  sectionTitle: {
    fontSize: "clamp(1.8rem, 4vw, 3rem)",
    fontWeight: "900",
    color: "#E4E4E7",
    margin: 0,
    textAlign: "center",
  },
  sectionSubtitle: {
    fontSize: "1.1rem",
    color: "#A1A1AA",
    margin: 0,
    textAlign: "center",
  },
  themeGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    justifyContent: "center",
  },
  themeChip: {
    borderRadius: "8px",
    padding: "10px 18px",
    fontSize: "1rem",
    fontWeight: "600",
    transition: "all 0.15s cubic-bezier(0.4, 0, 0.2, 1)",
    display: "flex",
    alignItems: "center",
  },
  selectedCount: {
    fontSize: "1.2rem",
    color: "#A1A1AA",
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
  questionImageWrap: {
    width: "100%",
    maxHeight: "55vh",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
  },
  questionImage: {
    maxWidth: "100%",
    maxHeight: "55vh",
    objectFit: "contain" as const,
    borderRadius: "12px",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px",
  },
  mediaError: {
    fontSize: "clamp(1rem, 2vw, 1.4rem)",
    color: "#f87171",
    fontWeight: "600",
    margin: 0,
  },
  questionAudio: {
    width: "min(100%, 480px)",
  },
  questionMeta: {
    fontSize: "clamp(1rem, 2vw, 1.6rem)",
    color: "#06B6D4",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: "0.1em",
    margin: 0,
  },
  questionText: {
    fontSize: "clamp(1.8rem, 4.5vw, 4rem)",
    fontWeight: "900",
    color: "#E4E4E7",
    textAlign: "center",
    lineHeight: 1.3,
    margin: 0,
    textShadow: "0 2px 30px rgba(255,255,255,0.08)",
  },
  timerRing: {
    width: "clamp(80px, 12vw, 130px)",
    height: "clamp(80px, 12vw, 130px)",
    borderRadius: "50%",
    border: "3px solid",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "clamp(2rem, 5vw, 4rem)",
    fontWeight: "900",
    transition: "color 0.3s, border-color 0.3s, box-shadow 0.3s",
    background: "rgba(9,9,11,0.8)",
    backdropFilter: "blur(12px)",
  },
  centeredLayout: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.5rem",
    width: "100%",
    maxWidth: "700px",
  },
  eyebrow: {
    fontSize: "clamp(0.85rem, 1.5vw, 1.2rem)",
    color: "#A1A1AA",
    fontWeight: "600",
    letterSpacing: "0.15em",
    textTransform: "uppercase",
    margin: 0,
  },
  scoreBoardList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    maxWidth: "560px",
  },
  scoreBoardRow: {
    display: "flex",
    alignItems: "center",
    gap: "1rem",
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "12px",
    padding: "14px 20px",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
  },
  scoreBoardPos: {
    fontSize: "1.4rem",
    fontWeight: "900",
    minWidth: "2rem",
    textAlign: "center",
  },
  scoreBoardName: {
    flex: 1,
    fontSize: "clamp(1.1rem, 2.5vw, 1.6rem)",
    fontWeight: "700",
    color: "#E4E4E7",
  },
  scoreBoardScore: {
    fontSize: "clamp(1.2rem, 3vw, 2rem)",
    fontWeight: "900",
    color: "#6366F1",
  },
  gameOverTitle: {
    fontSize: "clamp(2.5rem, 7vw, 5.5rem)",
    fontWeight: "900",
    color: "#E4E4E7",
    textAlign: "center",
    textShadow: "0 0 40px rgba(99,102,241,0.5)",
    margin: 0,
    lineHeight: 1.1,
  },
  answeringBadge: {
    background: "rgba(99,102,241,0.15)",
    border: "1px solid rgba(99,102,241,0.5)",
    borderRadius: "12px",
    padding: "clamp(12px, 2vw, 24px) clamp(24px, 4vw, 48px)",
    fontSize: "clamp(1.4rem, 3vw, 2.8rem)",
    color: "#A1A1AA",
    fontWeight: "700",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(99,102,241,0.2) 0px 0px 20px 0px",
  },
};
