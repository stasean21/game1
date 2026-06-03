import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { GameBoard } from "../components/GameBoard";
import { useCountdown } from "../hooks/useCountdown";

export function HostPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();

  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Локально выбранные темы (до отправки на сервер)
  const [localSelectedIds, setLocalSelectedIds] = useState<string[]>([]);
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);
  // Предотвращаем сброс выбора при каждом game:state
  const selectionInitialised = useRef(false);

  const hostTokenRef = useRef<string | null>(null);

  useEffect(() => {
    socket.connect();
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("game:state", (s: PublicGameState) => {
      setGameState(s);
      // Инициализируем выбор из состояния сервера только один раз при входе в THEME_SELECTION
      if (s.status === "THEME_SELECTION" && !selectionInitialised.current) {
        setLocalSelectedIds(s.currentRoundThemes.map((t) => t.id));
        selectionInitialised.current = true;
      }
      if (s.status !== "THEME_SELECTION") {
        selectionInitialised.current = false;
      }
    });
    socket.on("error", (e: { message: string }) => setError(e.message));

    if (gameId) {
      const token = localStorage.getItem(`hostToken_${gameId}`);
      hostTokenRef.current = token;
      if (token) {
        socket.emit("host:joinGame", { gameId, hostToken: token });
      } else {
        setError("hostToken не найден. Создайте новую игру.");
      }
    }

    return () => {
      socket.off("connect");
      socket.off("disconnect");
      socket.off("game:state");
      socket.off("error");
      socket.disconnect();
    };
  }, [gameId]);

  // ── Действия ─────────────────────────────────────────────────────────────

  function handleCreateGame() {
    setCreating(true);
    setError(null);
    socket.emit("host:createGame", {}, (res: { gameId: string; hostToken: string }) => {
      localStorage.setItem(`hostToken_${res.gameId}`, res.hostToken);
      setCreating(false);
      navigate(`/host/${res.gameId}`);
    });
  }

  function handleStartGame() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:startGame", { gameId, hostToken: hostTokenRef.current });
  }

  function handleToggleTheme(themeId: string) {
    if (!gameId || !hostTokenRef.current) return;
    const maxThemes = gameState?.availableThemes.length
      ? Math.min(5, gameState.availableThemes.length)
      : 5;

    const next = localSelectedIds.includes(themeId)
      ? localSelectedIds.filter((id) => id !== themeId)
      : localSelectedIds.length < maxThemes
        ? [...localSelectedIds, themeId]
        : localSelectedIds; // уже выбрано 5 — не добавляем

    setLocalSelectedIds(next);
    socket.emit("host:selectThemes", {
      gameId,
      hostToken: hostTokenRef.current,
      themeIds: next,
    });
  }

  function handleAddTestTeam() {
    if (!gameId) return;
    const names = ["Команда 1", "Команда 2", "Команда 3"];
    const name = names[gameState?.teams.length ?? 0] ?? "Команда";
    socket.emit(
      "player:join",
      { gameId, teamName: name },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok) setError(res.error ?? "Ошибка");
      }
    );
  }

  function handleOpenQuestion(questionId: string) {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:openQuestion", { gameId, hostToken: hostTokenRef.current, questionId });
  }

  function handleMarkCorrect() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:markCorrect", { gameId, hostToken: hostTokenRef.current });
  }

  function handleMarkWrong() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:markWrong", { gameId, hostToken: hostTokenRef.current });
  }

  function handleCloseQuestion() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:closeQuestion", { gameId, hostToken: hostTokenRef.current });
  }

  function handleNextRound() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:nextRound", { gameId, hostToken: hostTokenRef.current });
  }

  function handleNewGame() {
    navigate("/host");
  }

  function handleRemoveTeam(teamId: string) {
    if (!gameId || !hostTokenRef.current) return;
    socket.emit("host:removeTeam", { gameId, hostToken: hostTokenRef.current, teamId });
  }

  function handleAdjustScore(teamId: string, delta: number) {
    if (!gameId || !hostTokenRef.current) return;
    socket.emit("host:adjustScore", { gameId, hostToken: hostTokenRef.current, teamId, delta });
  }

  function handleStartRound() {
    if (!gameId || !hostTokenRef.current) return;
    setError(null);
    socket.emit("host:startRound", { gameId, hostToken: hostTokenRef.current });
  }

  function openDisplay() {
    if (gameState) window.open(`/display/${gameState.gameId}`, "_blank");
  }

  // ── Рендеринг ─────────────────────────────────────────────────────────────

  if (!gameId || !gameState) {
    return (
      <div style={s.container}>
        <h1 style={s.title}>Своя игра</h1>
        <p style={s.subtitle}>Панель ведущего</p>
        {error && <p style={s.error}>{error}</p>}
        <button style={s.btnPrimary} onClick={handleCreateGame} disabled={creating}>
          {creating ? "Создаём игру…" : "Создать игру"}
        </button>
        <p style={s.socketStatus}>Socket: {connected ? "✓" : "✗ нет связи"}</p>
      </div>
    );
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h2 style={s.title}>Ведущий</h2>
        <span style={s.badge}>{gameState.gameId}</span>
        <span style={{ fontSize: "0.75rem", color: "#4b5563" }}>
          {connected ? "✓" : "✗"}
        </span>
      </div>

      {error && <p style={s.error}>{error}</p>}

      {/* ── LOBBY ── */}
      {gameState.status === "LOBBY" && (
        <>
          <div style={s.card}>
            <p style={s.label}>Команды ({gameState.teams.length} / {gameState.teams.length > 0 ? "готовы" : "ожидание"})</p>
            {gameState.teams.length === 0 ? (
              <p style={s.dimmed}>Ждём подключения команд…</p>
            ) : (
              <ul style={s.teamList}>
                {gameState.teams.map((t) => (
                  <li key={t.id} style={s.teamItem}>
                    <span>{t.name}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ color: t.connected ? "#4ade80" : "#6b7280" }}>
                        {t.connected ? "● онлайн" : "○ офлайн"}
                      </span>
                      <button
                        style={s.btnRemove}
                        onClick={() => handleRemoveTeam(t.id)}
                        title="Удалить команду"
                      >
                        ×
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div style={s.actions}>
            <button style={s.btnSecondary} onClick={openDisplay}>
              Открыть общий экран
            </button>
            {gameState.teams.length < 3 && (
              <button style={s.btnTest} onClick={handleAddTestTeam}>
                + Тестовая команда
              </button>
            )}
            <button
              style={{
                ...s.btnPrimary,
                opacity: gameState.teams.length === 0 ? 0.4 : 1,
                cursor: gameState.teams.length === 0 ? "not-allowed" : "pointer",
              }}
              disabled={gameState.teams.length === 0}
              onClick={handleStartGame}
            >
              Начать игру →
            </button>
          </div>
        </>
      )}

      {/* ── THEME_SELECTION ── */}
      {gameState.status === "THEME_SELECTION" && (
        <>
          <div style={s.card}>
            <p style={s.label}>
              Раунд {gameState.currentRound} — выберите 5 тем
            </p>
            <p style={{ ...s.dimmed, marginBottom: "1rem" }}>
              Выбрано: <strong style={{ color: localSelectedIds.length === 5 ? "#4ade80" : "#ffd700" }}>
                {localSelectedIds.length}
              </strong> из 5
            </p>
            <div style={s.themeGrid}>
              {gameState.availableThemes.map((t) => {
                const selected = localSelectedIds.includes(t.id);
                const disabled = !selected && localSelectedIds.length >= 5;
                return (
                  <button
                    key={t.id}
                    style={{
                      ...s.themeBtn,
                      background: selected ? "#1e40af" : "#1f2937",
                      border: selected ? "2px solid #3b82f6" : "2px solid #374151",
                      color: selected ? "#fff" : disabled ? "#4b5563" : "#d1d5db",
                      cursor: disabled ? "not-allowed" : "pointer",
                    }}
                    onClick={() => !disabled && handleToggleTheme(t.id)}
                  >
                    {selected && <span style={{ marginRight: "4px" }}>✓</span>}
                    {t.title}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            style={{
              ...s.btnPrimary,
              opacity: localSelectedIds.length !== 5 ? 0.4 : 1,
              cursor: localSelectedIds.length !== 5 ? "not-allowed" : "pointer",
            }}
            disabled={localSelectedIds.length !== 5}
            onClick={handleStartRound}
          >
            Начать раунд →
          </button>
        </>
      )}

      {/* ── ROUND_BOARD — игровое поле ── */}
      {gameState.status === "ROUND_BOARD" && (
        <GameBoard
          themes={gameState.currentRoundThemes}
          teams={gameState.teams}
          currentRound={gameState.currentRound}
          onQuestionClick={handleOpenQuestion}
        />
      )}

      {/* ── BUZZER_OPEN — кнопки активны, ждём нажатия ── */}
      {gameState.status === "BUZZER_OPEN" && gameState.currentQuestion && (
        <div style={s.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <p style={s.label}>
              {gameState.currentQuestion.themeTitle} — {gameState.currentQuestion.price} очков
            </p>
            <span style={{
              fontSize: "1.8rem",
              fontWeight: "900",
              color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#fff",
              minWidth: "2.5rem",
              textAlign: "right",
            }}>
              {timeLeft}
            </span>
          </div>
          <p style={{ color: "#fff", fontSize: "1rem", margin: "8px 0 0", lineHeight: 1.5 }}>
            {gameState.currentQuestion.text}
          </p>
          <p style={{ ...s.dimmed, marginTop: "12px" }}>Ждём нажатия игроков…</p>
          <button style={{ ...s.btnSecondary, marginTop: "8px" }} onClick={handleCloseQuestion}>
            Пропустить вопрос
          </button>
        </div>
      )}

      {/* ── PLAYER_ANSWERING — кто-то нажал ── */}
      {gameState.status === "PLAYER_ANSWERING" && gameState.currentQuestion && (() => {
        const q = gameState.currentQuestion!;
        const team = gameState.teams.find((t) => t.id === q.answeringTeamId);
        return (
          <div style={s.card}>
            <p style={s.label}>
              {q.themeTitle} — {q.price} очков
            </p>
            <p style={{ color: "#fff", fontSize: "1rem", margin: "8px 0 0", lineHeight: 1.5 }}>
              {q.text}
            </p>
            <p style={{ color: "#4ade80", fontSize: "0.85rem", margin: "6px 0 12px" }}>
              Ответ: <strong>{q.answer}</strong>
            </p>
            <p style={{ color: "#ffd700", fontWeight: "bold", fontSize: "1.2rem", margin: "0 0 16px" }}>
              Отвечает: {team?.name ?? "…"}
            </p>
            <div style={s.actions}>
              <button style={s.btnCorrect} onClick={handleMarkCorrect}>
                ✓ Правильно
              </button>
              <button style={s.btnDanger} onClick={handleMarkWrong}>
                ✗ Неправильно
              </button>
            </div>
          </div>
        );
      })()}

      {/* ── ROUND_BREAK — перерыв между раундами ── */}
      {gameState.status === "ROUND_BREAK" && (
        <div style={s.card}>
          <p style={s.label}>Раунд {gameState.currentRound} завершён</p>
          <p style={{ color: "#fff", fontWeight: "bold", fontSize: "1.1rem", margin: "0 0 12px" }}>
            Итоги раунда
          </p>
          <ul style={s.teamList}>
            {[...gameState.teams]
              .sort((a, b) => b.score - a.score)
              .map((t, i) => (
                <li key={t.id} style={s.teamItem}>
                  <span style={{ color: i === 0 ? "#ffd700" : "#9ca3af" }}>
                    {i + 1}. {t.name}
                  </span>
                  <span style={{ color: "#ffd700", fontWeight: "bold" }}>{t.score}</span>
                </li>
              ))}
          </ul>
          {gameState.currentRound < 3 && (
            <button style={{ ...s.btnPrimary, marginTop: "16px" }} onClick={handleNextRound}>
              Раунд {gameState.currentRound + 1} — Выбор тем →
            </button>
          )}
        </div>
      )}

      {/* ── GAME_OVER — игра завершена ── */}
      {gameState.status === "GAME_OVER" && (() => {
        const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        return (
          <div style={s.card}>
            <p style={s.label}>Игра завершена</p>
            <p style={{ color: "#ffd700", fontWeight: "bold", fontSize: "1.1rem", margin: "0 0 12px" }}>
              Победитель{sorted.filter((t) => t.score === maxScore).length > 1 ? "и" : ""}:{" "}
              {sorted.filter((t) => t.score === maxScore).map((t) => t.name).join(", ")}
            </p>
            <ul style={s.teamList}>
              {sorted.map((t, i) => (
                <li key={t.id} style={s.teamItem}>
                  <span style={{ color: t.score === maxScore ? "#ffd700" : "#9ca3af" }}>
                    {i + 1}. {t.name}
                  </span>
                  <span style={{ color: "#ffd700", fontWeight: "bold" }}>{t.score}</span>
                </li>
              ))}
            </ul>
            <button style={{ ...s.btnSecondary, marginTop: "16px" }} onClick={handleNewGame}>
              Новая игра
            </button>
          </div>
        );
      })()}

      {/* ── Корректировка очков (между вопросами / раундами) ── */}
      {["ROUND_BOARD", "ROUND_BREAK", "GAME_OVER"].includes(gameState.status) && gameState.teams.length > 0 && (
        <div style={{ ...s.card, maxWidth: "520px" }}>
          <p style={s.label}>Корректировка очков</p>
          {gameState.teams.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <span style={{ flex: 1, color: "#d1d5db", fontSize: "0.95rem" }}>{t.name}</span>
              <span style={{ color: "#ffd700", fontWeight: "bold", minWidth: "3.5rem", textAlign: "right" }}>
                {t.score}
              </span>
              <button style={s.btnAdjust} onClick={() => handleAdjustScore(t.id, -100)}>−100</button>
              <button style={s.btnAdjust} onClick={() => handleAdjustScore(t.id, +100)}>+100</button>
            </div>
          ))}
        </div>
      )}

      {!["LOBBY", "THEME_SELECTION", "ROUND_BOARD", "QUESTION_OPENED",
          "BUZZER_OPEN", "PLAYER_ANSWERING", "ROUND_BREAK", "GAME_OVER"].includes(gameState.status) && (
        <p style={s.dimmed}>Статус: {gameState.status}</p>
      )}
    </div>
  );
}

// ── Стили ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100vh",
    background: "#111827",
    color: "#fff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "sans-serif",
    padding: "2rem",
    gap: "1rem",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  title: {
    fontSize: "1.8rem",
    fontWeight: "bold",
    color: "#ffd700",
    margin: 0,
  },
  subtitle: { color: "#9ca3af", margin: 0 },
  badge: {
    background: "#1e3a5f",
    border: "1px solid #3b82f6",
    borderRadius: "8px",
    padding: "4px 12px",
    fontSize: "1rem",
    color: "#93c5fd",
    fontWeight: "bold",
    letterSpacing: "0.1em",
  },
  card: {
    background: "#1f2937",
    borderRadius: "12px",
    padding: "1rem 1.5rem",
    width: "100%",
    maxWidth: "520px",
  },
  label: {
    color: "#9ca3af",
    fontSize: "0.8rem",
    textTransform: "uppercase" as const,
    letterSpacing: "0.05em",
    margin: "0 0 6px",
  },
  dimmed: { color: "#6b7280", margin: 0, fontSize: "0.9rem" },
  teamList: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" as const, gap: "4px" },
  teamItem: { display: "flex", justifyContent: "space-between", fontSize: "1rem" },
  actions: { display: "flex", flexDirection: "column" as const, gap: "0.75rem", width: "100%", maxWidth: "520px" },
  btnPrimary: {
    background: "#2563eb",
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    padding: "14px",
    fontSize: "1.1rem",
    fontWeight: "bold",
    cursor: "pointer",
    width: "100%",
    maxWidth: "520px",
  },
  btnSecondary: {
    background: "#374151",
    color: "#fff",
    border: "1px solid #4b5563",
    borderRadius: "10px",
    padding: "12px",
    fontSize: "1rem",
    cursor: "pointer",
    width: "100%",
  },
  btnTest: {
    background: "transparent",
    color: "#6b7280",
    border: "1px dashed #374151",
    borderRadius: "10px",
    padding: "10px",
    fontSize: "0.9rem",
    cursor: "pointer",
    width: "100%",
  },
  btnCorrect: {
    background: "#15803d",
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    padding: "14px",
    fontSize: "1.1rem",
    fontWeight: "bold",
    cursor: "pointer",
    width: "100%",
    maxWidth: "520px",
  },
  btnDanger: {
    background: "#7f1d1d",
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    padding: "14px",
    fontSize: "1.1rem",
    fontWeight: "bold",
    cursor: "pointer",
    width: "100%",
    maxWidth: "520px",
  },
  themeGrid: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: "8px",
  },
  themeBtn: {
    borderRadius: "8px",
    padding: "8px 14px",
    fontSize: "0.9rem",
    fontWeight: "bold",
    transition: "all 0.15s ease",
  },
  error: {
    color: "#f87171",
    background: "#1f1414",
    border: "1px solid #7f1d1d",
    borderRadius: "8px",
    padding: "8px 12px",
    maxWidth: "520px",
    textAlign: "center" as const,
    width: "100%",
  },
  socketStatus: { color: "#4b5563", fontSize: "0.75rem", margin: "0.25rem 0 0" },
  btnRemove: {
    background: "transparent",
    color: "#6b7280",
    border: "1px solid #374151",
    borderRadius: "6px",
    padding: "2px 8px",
    fontSize: "1rem",
    cursor: "pointer",
    lineHeight: 1,
  },
  btnAdjust: {
    background: "#1f2937",
    color: "#9ca3af",
    border: "1px solid #374151",
    borderRadius: "6px",
    padding: "4px 10px",
    fontSize: "0.85rem",
    fontWeight: "bold",
    cursor: "pointer",
  },
};
