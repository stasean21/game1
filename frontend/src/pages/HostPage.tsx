import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { GameBoard } from "../components/GameBoard";
import { useCountdown } from "../hooks/useCountdown";

// ── Тип ответа GET /api/games ────────────────────────────────────────────────
type GameListItem = {
  id: string;
  status: string;
  currentRound: number;
  teamsCount: number;
  createdAt: number;
  updatedAt: number;
  isFinished: boolean;
};

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    LOBBY: "Лобби",
    THEME_SELECTION: "Выбор тем",
    ROUND_BOARD: "Раунд",
    QUESTION_OPENED: "Вопрос открыт",
    BUZZER_OPEN: "Бузер активен",
    PLAYER_ANSWERING: "Идёт ответ",
    ROUND_BREAK: "Перерыв",
    GAME_OVER: "Завершена",
  };
  return map[status] ?? status;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function HostPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();

  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [localSelectedIds, setLocalSelectedIds] = useState<string[]>([]);
  const timeLeft = useCountdown(gameState?.currentQuestion?.deadline);

  // Список сохранённых игр (null = ещё не загружен)
  const [savedGames, setSavedGames] = useState<GameListItem[] | null>(null);
  const [loadingGames, setLoadingGames] = useState(false);
  const selectionInitialised = useRef(false);
  const hostTokenRef = useRef<string | null>(null);

  useEffect(() => {
    socket.connect();
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("game:state", (s: PublicGameState) => {
      setGameState(s);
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

  // Загружаем список сохранённых игр только когда нет активного gameId
  useEffect(() => {
    if (gameId) return;
    setLoadingGames(true);
    fetch("/api/games")
      .then((r) => r.json())
      .then((data: GameListItem[]) => setSavedGames(data))
      .catch(() => setSavedGames([]))
      .finally(() => setLoadingGames(false));
  }, [gameId]);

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
        : localSelectedIds;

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

  async function handleDeleteGame(id: string) {
    try {
      const res = await fetch(`/api/games/${id}`, { method: "DELETE" });
      if (res.ok) {
        setSavedGames((prev) => (prev ?? []).filter((g) => g.id !== id));
      }
    } catch {
      setError("Не удалось удалить игру");
    }
  }

  // ── Экран без gameId ─────────────────────────────────────────────────────────

  if (!gameId) {
    // Загружаем список
    if (loadingGames || savedGames === null) {
      return (
        <div style={s.container}>
          <p style={s.waiting}>Загрузка…</p>
        </div>
      );
    }

    // Есть сохранённые игры → показываем список
    if (savedGames.length > 0) {
      return (
        <div style={s.container}>
          <h1 style={s.logo}>СВОЯ ИГРА</h1>
          <p style={s.subtitle}>Панель ведущего</p>
          {error && <p style={s.error}>{error}</p>}

          <div style={s.card}>
            <p style={s.label}>Сохранённые игры ({savedGames.length})</p>
            <ul style={s.gameList}>
              {savedGames.map((g) => (
                <li key={g.id} style={s.gameListRow}>
                  <div style={s.gameInfo}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={s.gameIdBadge}>{g.id}</span>
                      <span style={{
                        ...s.statusChip,
                        background: g.isFinished
                          ? "rgba(82,82,91,0.3)"
                          : "rgba(99,102,241,0.15)",
                        color: g.isFinished ? "#52525B" : "#6366F1",
                        border: `1px solid ${g.isFinished ? "rgba(82,82,91,0.4)" : "rgba(99,102,241,0.4)"}`,
                      }}>
                        {statusLabel(g.status)}
                      </span>
                    </div>
                    <p style={s.gameMeta}>
                      Раунд {g.currentRound} · {g.teamsCount} команд{g.teamsCount === 1 ? "а" : g.teamsCount < 5 ? "ы" : ""} · {formatDate(g.updatedAt)}
                    </p>
                  </div>
                  <div style={s.gameActions}>
                    <button
                      style={s.btnLink}
                      onClick={() => window.open(`/display/${g.id}`, "_blank")}
                    >
                      Общий экран
                    </button>
                    {!g.isFinished && (
                      <button
                        style={s.btnSmPrimary}
                        onClick={() => navigate(`/host/${g.id}`)}
                      >
                        Продолжить
                      </button>
                    )}
                    {g.isFinished && (
                      <button
                        style={s.btnSmDanger}
                        onClick={() => handleDeleteGame(g.id)}
                      >
                        Удалить
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <button style={s.btnLink} onClick={handleCreateGame} disabled={creating}>
            {creating ? "Создаём игру…" : "+ Создать новую игру"}
          </button>
        </div>
      );
    }

    // Нет игр → обычный экран создания
    return (
      <div style={s.container}>
        <h1 style={s.logo}>СВОЯ ИГРА</h1>
        <p style={s.subtitle}>Панель ведущего</p>
        {error && <p style={s.error}>{error}</p>}
        <button style={s.btnPrimary} onClick={handleCreateGame} disabled={creating}>
          {creating ? "Создаём игру…" : "Создать игру"}
        </button>
        <p style={s.socketStatus}>
          <span style={{ color: connected ? "#10B981" : "#ef4444" }}>●</span>{" "}
          {connected ? "Подключено" : "Нет связи"}
        </p>
      </div>
    );
  }

  // gameId существует, но gameState ещё загружается через Socket.IO
  if (!gameState) {
    return (
      <div style={s.container}>
        <p style={s.waiting}>Подключение к игре {gameId}…</p>
      </div>
    );
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h2 style={s.logo}>Ведущий</h2>
        <span style={s.badge}>{gameState.gameId}</span>
        <span style={{ fontSize: "0.75rem", color: connected ? "#10B981" : "#ef4444" }}>
          {connected ? "●" : "○"}
        </span>
      </div>

      {error && <p style={s.error}>{error}</p>}

      {/* LOBBY */}
      {gameState.status === "LOBBY" && (
        <>
          <div style={s.card}>
            <p style={s.label}>Команды ({gameState.teams.length})</p>
            {gameState.teams.length === 0 ? (
              <p style={s.dimmed}>Ждём подключения команд…</p>
            ) : (
              <ul style={s.teamList}>
                {gameState.teams.map((t) => (
                  <li key={t.id} style={s.teamItem}>
                    <span style={{ color: "#E4E4E7" }}>{t.name}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ color: t.connected ? "#10B981" : "#52525B", fontSize: "0.85rem" }}>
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
            <button
              style={{
                ...s.btnPrimary,
                opacity: gameState.teams.length === 0 ? 0.35 : 1,
                cursor: gameState.teams.length === 0 ? "not-allowed" : "pointer",
              }}
              disabled={gameState.teams.length === 0}
              onClick={handleStartGame}
            >
              Начать игру →
            </button>
            <div style={s.linkRow}>
              <button style={s.btnLink} onClick={openDisplay}>
                Открыть общий экран
              </button>
              {gameState.teams.length < 3 && (
                <button style={s.btnLink} onClick={handleAddTestTeam}>
                  + Тестовая команда
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* THEME_SELECTION */}
      {gameState.status === "THEME_SELECTION" && (
        <>
          <div style={s.card}>
            <p style={s.label}>Раунд {gameState.currentRound} — выберите 5 тем</p>
            <p style={{ ...s.dimmed, marginBottom: "12px" }}>
              Выбрано:{" "}
              <strong style={{ color: localSelectedIds.length === 5 ? "#10B981" : "#6366F1" }}>
                {localSelectedIds.length}
              </strong>{" "}
              из 5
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
                      background: selected
                        ? "rgba(99,102,241,0.2)"
                        : "rgba(255,255,255,0.04)",
                      border: selected
                        ? "1px solid rgba(99,102,241,0.5)"
                        : "1px solid rgba(255,255,255,0.08)",
                      color: selected ? "#E4E4E7" : disabled ? "#3F3F46" : "#A1A1AA",
                      cursor: disabled ? "not-allowed" : "pointer",
                    }}
                    onClick={() => !disabled && handleToggleTheme(t.id)}
                  >
                    {selected && <span style={{ marginRight: "4px", color: "#6366F1" }}>✓</span>}
                    {t.title}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            style={{
              ...s.btnPrimary,
              opacity: localSelectedIds.length !== 5 ? 0.35 : 1,
              cursor: localSelectedIds.length !== 5 ? "not-allowed" : "pointer",
            }}
            disabled={localSelectedIds.length !== 5}
            onClick={handleStartRound}
          >
            Начать раунд →
          </button>
        </>
      )}

      {/* ROUND_BOARD */}
      {gameState.status === "ROUND_BOARD" && (
        <GameBoard
          themes={gameState.currentRoundThemes}
          teams={gameState.teams}
          currentRound={gameState.currentRound}
          onQuestionClick={handleOpenQuestion}
        />
      )}

      {/* BUZZER_OPEN */}
      {gameState.status === "BUZZER_OPEN" && gameState.currentQuestion && (
        <div style={s.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <p style={s.label}>
              {gameState.currentQuestion.themeTitle} · {gameState.currentQuestion.price} очков
            </p>
            <span style={{
              fontSize: "1.8rem",
              fontWeight: "900",
              color: timeLeft <= 5 ? "#ef4444" : timeLeft <= 10 ? "#f59e0b" : "#6366F1",
              minWidth: "2.5rem",
              textAlign: "right",
            }}>
              {timeLeft}
            </span>
          </div>
          <p style={{ color: "#E4E4E7", fontSize: "1rem", margin: "8px 0 0", lineHeight: 1.5 }}>
            {gameState.currentQuestion.text}
          </p>
          <p style={{ ...s.dimmed, marginTop: "12px" }}>Ждём нажатия игроков…</p>
          <button style={{ ...s.btnLink, marginTop: "8px" }} onClick={handleCloseQuestion}>
            Пропустить вопрос
          </button>
        </div>
      )}

      {/* PLAYER_ANSWERING */}
      {gameState.status === "PLAYER_ANSWERING" && gameState.currentQuestion && (() => {
        const q = gameState.currentQuestion!;
        const team = gameState.teams.find((t) => t.id === q.answeringTeamId);
        return (
          <div style={s.card}>
            <p style={s.label}>{q.themeTitle} · {q.price} очков</p>
            <p style={{ color: "#E4E4E7", fontSize: "1rem", margin: "8px 0 0", lineHeight: 1.5 }}>
              {q.text}
            </p>
            <p style={{ color: "#10B981", fontSize: "0.85rem", margin: "6px 0 12px" }}>
              Ответ: <strong>{q.answer}</strong>
            </p>
            <p style={{ color: "#6366F1", fontWeight: "700", fontSize: "1.1rem", margin: "0 0 16px" }}>
              Отвечает: {team?.name ?? "…"}
            </p>
            <div style={s.actions}>
              <button style={s.btnCorrect} onClick={handleMarkCorrect}>✓ Правильно</button>
              <button style={s.btnDanger} onClick={handleMarkWrong}>✗ Неправильно</button>
            </div>
          </div>
        );
      })()}

      {/* ROUND_BREAK */}
      {gameState.status === "ROUND_BREAK" && (
        <div style={s.card}>
          <p style={s.label}>Раунд {gameState.currentRound} завершён</p>
          <p style={{ color: "#E4E4E7", fontWeight: "700", fontSize: "1.1rem", margin: "0 0 12px" }}>
            Итоги раунда
          </p>
          <ul style={s.teamList}>
            {[...gameState.teams]
              .sort((a, b) => b.score - a.score)
              .map((t, i) => (
                <li key={t.id} style={s.teamItem}>
                  <span style={{ color: i === 0 ? "#6366F1" : "#A1A1AA" }}>
                    {i + 1}. {t.name}
                  </span>
                  <span style={{ color: "#6366F1", fontWeight: "700" }}>{t.score}</span>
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

      {/* GAME_OVER */}
      {gameState.status === "GAME_OVER" && (() => {
        const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
        const maxScore = sorted[0]?.score ?? 0;
        return (
          <div style={s.card}>
            <p style={s.label}>Игра завершена</p>
            <p style={{ color: "#6366F1", fontWeight: "700", fontSize: "1.1rem", margin: "0 0 12px" }}>
              Победитель{sorted.filter((t) => t.score === maxScore).length > 1 ? "и" : ""}:{" "}
              {sorted.filter((t) => t.score === maxScore).map((t) => t.name).join(", ")}
            </p>
            <ul style={s.teamList}>
              {sorted.map((t, i) => (
                <li key={t.id} style={s.teamItem}>
                  <span style={{ color: t.score === maxScore ? "#E4E4E7" : "#A1A1AA" }}>
                    {i + 1}. {t.name}
                  </span>
                  <span style={{ color: "#6366F1", fontWeight: "700" }}>{t.score}</span>
                </li>
              ))}
            </ul>
            <button style={{ ...s.btnLink, marginTop: "16px" }} onClick={handleNewGame}>
              Новая игра
            </button>
          </div>
        );
      })()}

      {/* Корректировка очков */}
      {["ROUND_BOARD", "ROUND_BREAK", "GAME_OVER"].includes(gameState.status) && gameState.teams.length > 0 && (
        <div style={{ ...s.card, maxWidth: "520px" }}>
          <p style={s.label}>Корректировка очков</p>
          {gameState.teams.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <span style={{ flex: 1, color: "#A1A1AA", fontSize: "0.95rem" }}>{t.name}</span>
              <span style={{ color: "#6366F1", fontWeight: "700", minWidth: "3.5rem", textAlign: "right" }}>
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
    gap: "1rem",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  logo: {
    fontSize: "1.8rem",
    fontWeight: "900",
    color: "#E4E4E7",
    margin: 0,
    letterSpacing: "0.05em",
  },
  subtitle: {
    color: "#A1A1AA",
    margin: 0,
    fontSize: "0.95rem",
  },
  badge: {
    background: "rgba(99,102,241,0.15)",
    border: "1px solid rgba(99,102,241,0.4)",
    borderRadius: "7px",
    padding: "4px 12px",
    fontSize: "1rem",
    color: "#6366F1",
    fontWeight: "700",
    letterSpacing: "0.1em",
  },
  card: {
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "12px",
    padding: "18px",
    width: "100%",
    maxWidth: "520px",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
  },
  label: {
    color: "#A1A1AA",
    fontSize: "0.75rem",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    margin: "0 0 8px",
    fontWeight: "600",
  },
  dimmed: {
    color: "#52525B",
    margin: 0,
    fontSize: "0.9rem",
  },
  teamList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  teamItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: "1rem",
    padding: "6px 0",
    borderBottom: "1px solid rgba(255,255,255,0.04)",
  },
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    width: "100%",
    maxWidth: "520px",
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
    maxWidth: "520px",
    transition: "opacity 0.15s ease",
    letterSpacing: "0.02em",
  },
  btnLink: {
    background: "none",
    border: "none",
    borderRadius: "0px",
    padding: "0px",
    color: "#A1A1AA",
    fontFamily: "'Inter', system-ui, sans-serif",
    fontSize: "14px",
    fontWeight: "400",
    lineHeight: "20px",
    cursor: "pointer",
    whiteSpace: "nowrap",
    transition: "color 0.15s cubic-bezier(0.4, 0, 0.2, 1)",
  },
  linkRow: {
    display: "flex",
    gap: "24px",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  btnCorrect: {
    background: "rgba(16,185,129,0.12)",
    color: "#10B981",
    border: "1px solid rgba(16,185,129,0.4)",
    borderRadius: "7px",
    padding: "14px",
    fontSize: "1rem",
    fontWeight: "600",
    cursor: "pointer",
    width: "100%",
    maxWidth: "520px",
  },
  btnDanger: {
    background: "rgba(239,68,68,0.1)",
    color: "#f87171",
    border: "1px solid rgba(239,68,68,0.35)",
    borderRadius: "7px",
    padding: "14px",
    fontSize: "1rem",
    fontWeight: "600",
    cursor: "pointer",
    width: "100%",
    maxWidth: "520px",
  },
  themeGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  themeBtn: {
    borderRadius: "7px",
    padding: "8px 14px",
    fontSize: "0.9rem",
    fontWeight: "600",
    transition: "all 0.15s cubic-bezier(0.4, 0, 0.2, 1)",
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  error: {
    color: "#f87171",
    background: "rgba(239,68,68,0.08)",
    border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: "7px",
    padding: "8px 12px",
    maxWidth: "520px",
    textAlign: "center",
    width: "100%",
    fontSize: "0.9rem",
  },
  socketStatus: {
    color: "#52525B",
    fontSize: "0.75rem",
    margin: "0.25rem 0 0",
  },
  btnRemove: {
    background: "transparent",
    color: "#52525B",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "6px",
    padding: "2px 8px",
    fontSize: "1rem",
    cursor: "pointer",
    lineHeight: 1,
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  btnAdjust: {
    background: "rgba(255,255,255,0.04)",
    color: "#A1A1AA",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "6px",
    padding: "4px 10px",
    fontSize: "0.85rem",
    fontWeight: "600",
    cursor: "pointer",
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  waiting: {
    color: "#52525B",
    fontSize: "1rem",
  },
  // ── Список игр ────────────────────────────────────────────────────────────
  gameList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column" as const,
    gap: "0px",
  },
  gameListRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "12px 0",
    borderBottom: "1px solid rgba(255,255,255,0.05)",
  },
  gameInfo: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "4px",
    minWidth: 0,
  },
  gameIdBadge: {
    background: "rgba(99,102,241,0.12)",
    border: "1px solid rgba(99,102,241,0.3)",
    borderRadius: "6px",
    padding: "2px 10px",
    color: "#6366F1",
    fontWeight: "700",
    fontSize: "0.85rem",
    letterSpacing: "0.12em",
    fontFamily: "'Inter', system-ui, sans-serif",
    display: "inline-block",
  },
  statusChip: {
    borderRadius: "6px",
    padding: "2px 8px",
    fontSize: "0.75rem",
    fontWeight: "600",
    letterSpacing: "0.04em",
    fontFamily: "'Inter', system-ui, sans-serif",
    display: "inline-block",
  },
  gameMeta: {
    color: "#52525B",
    fontSize: "0.75rem",
    margin: 0,
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  gameActions: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
    flexShrink: 0,
  },
  btnSmPrimary: {
    background: "#6366F1",
    color: "#F4F4F5",
    border: "none",
    borderRadius: "7px",
    padding: "6px 14px",
    fontSize: "0.85rem",
    fontWeight: "600",
    cursor: "pointer",
    whiteSpace: "nowrap" as const,
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  btnSmDanger: {
    background: "rgba(239,68,68,0.1)",
    color: "#f87171",
    border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: "7px",
    padding: "6px 14px",
    fontSize: "0.85rem",
    fontWeight: "600",
    cursor: "pointer",
    whiteSpace: "nowrap" as const,
    fontFamily: "'Inter', system-ui, sans-serif",
  },
};
