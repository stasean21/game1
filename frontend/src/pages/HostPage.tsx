import { useEffect, useState, useRef } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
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

type EditorQ = {
  id: string;
  price: number;
  text: string;
  answer: string;
  mediaType?: "image" | "audio" | "video";
  mediaUrl?: string;
};
type EditorTheme = { id: string; title: string; questions: EditorQ[] };

function hostHeaders(id: string) {
  const token = localStorage.getItem(`hostToken_${id}`);
  if (!token) throw new Error("На этом устройстве нет ключа ведущего этой игры");
  return { Authorization: `Bearer ${token}` };
}

function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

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

  // Медиа для текущего вопроса
  const [uploadedMedia, setUploadedMedia] = useState<{ mediaType: string; mediaUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // ── Editor state ──────────────────────────────────────────────────────────
  const [editorRounds, setEditorRounds] = useState<EditorTheme[][]>([]);
  const [roundPrices, setRoundPrices] = useState<Record<number, number[]>>({
    1: [100, 200, 300, 400, 500],
    2: [100, 200, 300, 400, 500],
    3: [100, 200, 300, 400, 500],
  });
  const [editorLoaded, setEditorLoaded] = useState(false);
  const [collapsedRounds, setCollapsedRounds] = useState<Record<number, boolean>>({});
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorSaveError, setEditorSaveError] = useState<string | null>(null);
  // Иммутабельный снимок позволяет заметить и правки во время сохранения.
  const [savedEditor, setSavedEditor] = useState<{ rounds: EditorTheme[][]; revision: string }>();
  const [requirements, setRequirements] = useState({ themesPerRound: 5, questionsPerTheme: 5 });
  const editorSavedOk = savedEditor?.rounds === editorRounds;
  const [editorMediaUploadingId, setEditorMediaUploadingId] = useState<string | null>(null);
  const [editorMediaErrors, setEditorMediaErrors] = useState<Record<string, string>>({});

  const selectionInitialised = useRef(false);
  const hostTokenRef = useRef<string | null>(null);

  useEffect(() => {
    function joinRoom() {
      if (!gameId) {
        setConnected(true);
        return;
      }
      const token = localStorage.getItem(`hostToken_${gameId}`);
      hostTokenRef.current = token;
      if (!token) {
        setError("hostToken не найден. Создайте новую игру.");
        return;
      }
      socket.emit("host:joinGame", { gameId, hostToken: token });
    }
    socket.on("connect", joinRoom);
    socket.on("disconnect", () => {
      selectionInitialised.current = false;
      setConnected(false);
      setCreating(false);
    });
    socket.on("game:state", (s: PublicGameState) => {
      if (s.gameId !== gameId) return;
      setConnected(true);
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

    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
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

  // Сбрасываем загруженное медиа при смене вопроса
  useEffect(() => {
    setUploadedMedia(null);
    setUploadError(null);
  }, [gameState?.currentQuestion?.id]);

  // Загружаем редактор когда попадаем в LOBBY
  useEffect(() => {
    if (!gameId || gameState?.status !== "LOBBY" || editorLoaded) return;
    fetch(`/api/games/${gameId}/editor`, { headers: hostHeaders(gameId) })
      .then(async (r) => {
        if (!r.ok) throw new Error("Нет доступа к редактору");
        return r.json();
      })
      .then(({ allThemes, settings, revision }) => {
        const rc: number = settings.roundsCount ?? 3;
        const tp: number = settings.themesPerRound ?? 5;
        const rp: Record<number, number[]> = settings.roundPrices ?? {};
        const rounds: EditorTheme[][] = Array.from({ length: rc }, () => []);
        (allThemes as Array<{ id: string; title: string; questions: Array<{ id: string; price: number; text: string; answer: string; mediaType?: "image" | "audio" | "video"; mediaUrl?: string }> }>).forEach((t, i) => {
          const ridx = Math.min(Math.floor(i / tp), rc - 1);
          rounds[ridx].push({
            id: t.id,
            title: t.title,
            questions: t.questions.map((q) => ({
              id: q.id,
              price: q.price,
              text: q.text,
              answer: q.answer,
              mediaType: q.mediaType,
              mediaUrl: q.mediaUrl,
            })),
          });
        });
        setEditorRounds(rounds);
        setSavedEditor({ rounds, revision });
        setRequirements({ themesPerRound: tp, questionsPerTheme: settings.questionsPerTheme });
        setRoundPrices(rp);
        const collapsed: Record<number, boolean> = {};
        rounds.forEach((r, i) => { if (r.length >= tp) collapsed[i] = true; });
        setCollapsedRounds(collapsed);
        setEditorLoaded(true);
      })
      .catch(() => {
        setError("Не удалось загрузить редактор. Проверьте доступ и обновите страницу.");
      });
  }, [gameId, gameState?.status, editorLoaded]);

  // ── Editor handlers ────────────────────────────────────────────────────────

  function validateEditor(): string | null {
    if (!editorLoaded) return "Дождитесь загрузки набора";
    const all = editorRounds.flat();
    if (all.length === 0) return "Добавьте хотя бы одну тему";
    for (const theme of all) {
      if (!theme.title.trim()) return "У каждой темы должно быть название";
      if (theme.questions.length === 0) return `Тема «${theme.title}» не содержит вопросов`;
      for (const q of theme.questions) {
        if (!q.text.trim()) return `В теме «${theme.title}» есть вопрос без текста`;
        if (!q.answer.trim()) return `В теме «${theme.title}» есть вопрос без ответа`;
      }
    }
    const { themesPerRound, questionsPerTheme } = requirements;
    const missing = editorRounds.map((_, i) => {
      const count = Math.min(themesPerRound, Math.max(0, (i + 1) * themesPerRound - all.length));
      return count ? `раунд ${i + 1} — ${count}` : "";
    }).filter(Boolean);
    if (missing.length) return "Не хватает тем: " + missing.join(", ");
    const incomplete = all.find(t => t.questions.length !== questionsPerTheme);
    if (incomplete) return `В теме «${incomplete.title}» должно быть вопросов: ${questionsPerTheme}.`;
    if (!editorSavedOk) return "Сохраните изменения перед стартом";
    return null;
  }

  async function handleSaveEditor() {
    if (!gameId) return;
    setEditorSaving(true);
    setEditorSaveError(null);
    try {
      const allThemes = editorRounds.flat().map((theme) => ({
        id: theme.id,
        title: theme.title,
        questions: theme.questions.map((q) => ({
          id: q.id,
          price: q.price,
          text: q.text,
          answer: q.answer,
          type: "NORMAL",
          status: "AVAILABLE",
          themeId: theme.id,
          mediaType: q.mediaType,
          mediaUrl: q.mediaUrl,
          media: q.mediaType && q.mediaUrl ? { type: q.mediaType, url: q.mediaUrl } : undefined,
        })),
      }));
      const res = await fetch(`/api/games/${gameId}/editor`, {
        method: "PUT",
        headers: { ...hostHeaders(gameId), "Content-Type": "application/json" },
        body: JSON.stringify({ allThemes, revision: savedEditor?.revision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ошибка сохранения");
      setSavedEditor({ rounds: editorRounds, revision: data.revision });
    } catch (err) {
      setEditorSaveError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setEditorSaving(false);
    }
  }

  function handleAddTheme(roundIdx: number) {
    const prices = roundPrices[roundIdx + 1] ?? [100, 200, 300, 400, 500];
    const theme: EditorTheme = {
      id: genId(),
      title: "",
      questions: prices.map((price) => ({ id: genId(), price, text: "", answer: "" })),
    };
    setEditorRounds((prev) => {
      const next = prev.map((r, i) => (i === roundIdx ? [...r, theme] : r));
      const themesPerRound = prices.length;
      if (next[roundIdx].length >= themesPerRound) {
        setCollapsedRounds((c) => ({ ...c, [roundIdx]: true }));
      }
      return next;
    });
  }

  function handleRemoveTheme(roundIdx: number, themeIdx: number) {
    setEditorRounds((prev) =>
      prev.map((r, i) => (i === roundIdx ? r.filter((_, j) => j !== themeIdx) : r))
    );
  }

  function handleThemeTitle(roundIdx: number, themeIdx: number, title: string) {
    setEditorRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? r.map((t, j) => (j === themeIdx ? { ...t, title } : t))
          : r
      )
    );
  }

  function handleAddQuestion(roundIdx: number, themeIdx: number) {
    setEditorRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? r.map((t, j) => {
              if (j !== themeIdx) return t;
              const lastPrice = t.questions[t.questions.length - 1]?.price ?? 0;
              return { ...t, questions: [...t.questions, { id: genId(), price: lastPrice + 100, text: "", answer: "" }] };
            })
          : r
      )
    );
  }

  function handleRemoveQuestion(roundIdx: number, themeIdx: number, qIdx: number) {
    setEditorRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? r.map((t, j) =>
              j === themeIdx ? { ...t, questions: t.questions.filter((_, k) => k !== qIdx) } : t
            )
          : r
      )
    );
  }

  function handleQuestionField(
    roundIdx: number,
    themeIdx: number,
    qIdx: number,
    field: "text" | "answer" | "price",
    value: string | number
  ) {
    setEditorRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? r.map((t, j) =>
              j === themeIdx
                ? {
                    ...t,
                    questions: t.questions.map((q, k) =>
                      k === qIdx ? { ...q, [field]: value } : q
                    ),
                  }
                : t
            )
          : r
      )
    );
  }

  function setEditorQuestionMedia(
    roundIdx: number,
    themeIdx: number,
    qIdx: number,
    media: { mediaType?: "image" | "audio" | "video"; mediaUrl?: string }
  ) {
    setEditorRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? r.map((t, j) =>
              j === themeIdx
                ? {
                    ...t,
                    questions: t.questions.map((q, k) =>
                      k === qIdx ? { ...q, ...media } : q
                    ),
                  }
                : t
            )
          : r
      )
    );
  }

  async function handleEditorMediaUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    roundIdx: number,
    themeIdx: number,
    qIdx: number,
    questionId: string
  ) {
    const file = e.target.files?.[0];
    if (!file || !gameId) return;
    const formData = new FormData();
    formData.append("file", file);
    setEditorMediaUploadingId(questionId);
    setEditorMediaErrors((prev) => ({ ...prev, [questionId]: "" }));
    try {
      const res = await fetch(`/api/games/${gameId}/upload`, { method: "POST", headers: hostHeaders(gameId), body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ошибка загрузки");
      setEditorQuestionMedia(roundIdx, themeIdx, qIdx, { mediaType: data.mediaType, mediaUrl: data.mediaUrl });
    } catch (err) {
      setEditorMediaErrors((prev) => ({
        ...prev,
        [questionId]: err instanceof Error ? err.message : "Ошибка загрузки",
      }));
    } finally {
      setEditorMediaUploadingId(null);
      e.target.value = "";
    }
  }

  function handleEditorMediaRemove(roundIdx: number, themeIdx: number, qIdx: number) {
    setEditorQuestionMedia(roundIdx, themeIdx, qIdx, { mediaType: undefined, mediaUrl: undefined });
  }

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !gameId) return;
    const formData = new FormData();
    formData.append("file", file);
    setUploading(true);
    setUploadError(null);
    setUploadedMedia(null);
    try {
      const res = await fetch(`/api/games/${gameId}/upload`, { method: "POST", headers: hostHeaders(gameId), body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ошибка загрузки");
      setUploadedMedia(data);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleAttachMedia() {
    if (!gameId || !gameState?.currentQuestion || !uploadedMedia) return;
    try {
      const res = await fetch(
        `/api/games/${gameId}/questions/${gameState.currentQuestion.id}/media`,
        {
          method: "PATCH",
          headers: { ...hostHeaders(gameId), "Content-Type": "application/json" },
          body: JSON.stringify(uploadedMedia),
        }
      );
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error ?? "Не удалось прикрепить");
      }
      setUploadedMedia(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Ошибка");
    }
  }

  function handleCreateGame() {
    if (!socket.connected) return;
    setCreating(true);
    setError(null);
    socket.emit("host:createGame", {}, (res: { gameId: string; hostToken: string }) => {
      localStorage.setItem(`hostToken_${res.gameId}`, res.hostToken);
      setCreating(false);
      navigate(`/host/${res.gameId}`);
    });
  }

  function handleStartGame() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:startGame", { gameId, hostToken: hostTokenRef.current, revision: savedEditor?.revision });
  }

  function handleToggleTheme(themeId: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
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
    if (!gameId || !connected || !socket.connected) return;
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
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:openQuestion", { gameId, hostToken: hostTokenRef.current, questionId });
  }

  function handleMarkCorrect() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    const attemptId = gameState?.currentQuestion?.attemptId;
    if (!attemptId) return;
    socket.emit("host:markCorrect", { gameId, hostToken: hostTokenRef.current, attemptId });
  }

  function handleMarkWrong() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    const attemptId = gameState?.currentQuestion?.attemptId;
    if (!attemptId) return;
    socket.emit("host:markWrong", { gameId, hostToken: hostTokenRef.current, attemptId });
  }

  function handlePlayMedia() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:playMedia", { gameId, hostToken: hostTokenRef.current });
  }

  function handleCloseQuestion() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:closeQuestion", { gameId, hostToken: hostTokenRef.current });
  }

  function handleNextRound() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:nextRound", { gameId, hostToken: hostTokenRef.current });
  }

  function handleNewGame() {
    navigate("/host");
  }

  function handleRemoveTeam(teamId: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    socket.emit("host:removeTeam", { gameId, hostToken: hostTokenRef.current, teamId });
  }

  function handleAdjustScore(teamId: string, delta: number) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    socket.emit("host:adjustScore", { gameId, hostToken: hostTokenRef.current, teamId, delta });
  }

  function handleStartRound() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected) return;
    setError(null);
    socket.emit("host:startRound", { gameId, hostToken: hostTokenRef.current });
  }

  function openDisplay() {
    if (gameState) window.open(`/display/${gameState.gameId}`, "_blank");
  }

  async function handleDeleteGame(id: string) {
    try {
      const res = await fetch(`/api/games/${id}`, { method: "DELETE", headers: hostHeaders(id) });
      if (!res.ok) throw new Error("Удаление отклонено");
      localStorage.removeItem(`hostToken_${id}`);
      setSavedGames((prev) => (prev ?? []).filter((g) => g.id !== id));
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
          <Link to="/roadmap" style={{ color: "#a5b4fc", fontSize: "0.9rem" }}>Дорожная карта</Link>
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
                    {!g.isFinished && localStorage.getItem(`hostToken_${g.id}`) && (
                      <button
                        style={s.btnSmPrimary}
                        onClick={() => navigate(`/host/${g.id}`)}
                      >
                        Продолжить
                      </button>
                    )}
                    {localStorage.getItem(`hostToken_${g.id}`) && <button
                      style={s.btnSmDanger}
                      onClick={() => handleDeleteGame(g.id)}
                    >
                      Удалить
                    </button>}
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
        <Link to="/roadmap" style={{ color: "#a5b4fc", fontSize: "0.9rem" }}>Дорожная карта</Link>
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
        {error ? <p style={s.error}>{error}</p> : <p style={s.waiting}>Подключение к игре {gameId}…</p>}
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
          {/* ── Редактор игры ───────────────────────────────────────────── */}
          <div style={{ ...s.card, maxWidth: "620px" }}>
            <p style={s.label}>Настройка игры</p>

            {!editorLoaded ? (
              <p style={s.dimmed}>Загрузка редактора…</p>
            ) : (
              editorRounds.map((themes, roundIdx) => {
                const maxThemes = roundPrices[roundIdx + 1]?.length ?? 5;
                const full = themes.length >= maxThemes;
                const collapsed = !!collapsedRounds[roundIdx];
                return (
                  <div key={roundIdx} style={s.editorRound}>
                    <div style={s.editorRoundHeader}>
                      <span style={s.editorRoundTitle}>Раунд {roundIdx + 1}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        {full && <span style={{ color: "#10B981", fontSize: "0.72rem", fontWeight: 600 }}>✓ заполнен</span>}
                        <span style={s.dimmed}>{themes.length}/{maxThemes} тем</span>
                        <button
                          style={s.btnCollapse}
                          onClick={() => setCollapsedRounds((c) => ({ ...c, [roundIdx]: !c[roundIdx] }))}
                          title={collapsed ? "Развернуть" : "Свернуть"}
                        >
                          {collapsed ? "▶" : "▼"}
                        </button>
                      </span>
                    </div>

                    {!collapsed && (
                      <>
                        {themes.map((theme, themeIdx) => (
                          <div key={theme.id} style={s.editorTheme}>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
                              <input
                                style={s.editorInput}
                                placeholder="Название темы"
                                value={theme.title}
                                onChange={(e) => handleThemeTitle(roundIdx, themeIdx, e.target.value)}
                              />
                              <button style={s.btnRemove} onClick={() => handleRemoveTheme(roundIdx, themeIdx)} title="Удалить тему">×</button>
                            </div>

                            {theme.questions.map((q, qIdx) => (
                              <div key={q.id}>
                                <div style={s.editorQRow}>
                                  <input
                                    type="number"
                                    style={{ ...s.editorInput, width: "64px", flex: "none", textAlign: "center" }}
                                    value={q.price}
                                    onChange={(e) => handleQuestionField(roundIdx, themeIdx, qIdx, "price", Number(e.target.value))}
                                    min={0}
                                  />
                                  <input
                                    style={{ ...s.editorInput, flex: 2 }}
                                    placeholder="Вопрос"
                                    value={q.text}
                                    onChange={(e) => handleQuestionField(roundIdx, themeIdx, qIdx, "text", e.target.value)}
                                  />
                                  <input
                                    style={{ ...s.editorInput, flex: 1 }}
                                    placeholder="Ответ"
                                    value={q.answer}
                                    onChange={(e) => handleQuestionField(roundIdx, themeIdx, qIdx, "answer", e.target.value)}
                                  />
                                  <button style={s.btnRemove} onClick={() => handleRemoveQuestion(roundIdx, themeIdx, qIdx)} title="Удалить вопрос">×</button>
                                </div>

                                {/* Медиа вопроса */}
                                <div style={s.editorMediaRow}>
                                  <span style={{ ...s.dimmed, fontSize: "0.72rem" }}>Медиа:</span>

                                  {q.mediaType === "image" && q.mediaUrl && (
                                    <img src={q.mediaUrl} alt="" style={s.editorMediaThumb} />
                                  )}
                                  {q.mediaType === "audio" && q.mediaUrl && (
                                    <div style={s.editorMediaIconSm} title={q.mediaUrl}>🎵</div>
                                  )}
                                  {q.mediaType === "video" && q.mediaUrl && (
                                    <div style={s.editorMediaIconSm} title={q.mediaUrl}>🎬</div>
                                  )}

                                  <label style={{
                                    ...s.btnEditorAdd,
                                    cursor: editorMediaUploadingId === q.id ? "wait" : "pointer",
                                    opacity: editorMediaUploadingId === q.id ? 0.6 : 1,
                                    marginTop: 0,
                                  }}>
                                    {editorMediaUploadingId === q.id
                                      ? "Загрузка…"
                                      : q.mediaUrl ? "Заменить файл" : "Выбрать файл"}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,video/mp4"
                                      onChange={(e) => handleEditorMediaUpload(e, roundIdx, themeIdx, qIdx, q.id)}
                                      disabled={editorMediaUploadingId === q.id}
                                      style={{ display: "none" }}
                                    />
                                  </label>

                                  {q.mediaUrl && (
                                    <button
                                      style={s.btnRemove}
                                      onClick={() => handleEditorMediaRemove(roundIdx, themeIdx, qIdx)}
                                      title="Убрать медиа"
                                    >
                                      ×
                                    </button>
                                  )}

                                  {editorMediaErrors[q.id] && (
                                    <span style={{ color: "#f87171", fontSize: "0.72rem" }}>{editorMediaErrors[q.id]}</span>
                                  )}
                                </div>
                              </div>
                            ))}

                            <button style={s.btnEditorAdd} onClick={() => handleAddQuestion(roundIdx, themeIdx)}>
                              + Вопрос
                            </button>
                          </div>
                        ))}

                        <button style={s.btnEditorAddTheme} onClick={() => handleAddTheme(roundIdx)}>
                          + Добавить тему
                        </button>
                      </>
                    )}
                  </div>
                );
              })
            )}

            <div style={{ marginTop: "16px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <button
                style={{ ...s.btnSmPrimary, opacity: editorSaving ? 0.6 : 1 }}
                disabled={!editorLoaded || editorSaving || !!editorMediaUploadingId}
                onClick={handleSaveEditor}
              >
                {editorSaving ? "Сохранение…" : "Сохранить игру"}
              </button>
              {editorSavedOk && editorRounds.flat().length > 0 && !editorSaving && <span style={{ color: "#10B981", fontSize: "0.8rem" }}>✓ Сохранено</span>}
              {editorSaveError && <span style={{ color: "#f87171", fontSize: "0.8rem" }}>{editorSaveError}</span>}
            </div>
          </div>

          {/* ── Команды ─────────────────────────────────────────────────── */}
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
                      <button style={s.btnRemove} onClick={() => handleRemoveTeam(t.id)} title="Удалить команду">×</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* ── Старт ───────────────────────────────────────────────────── */}
          <div style={s.actions}>
            {(() => {
              const validErr = validateEditor();
              const canStart = connected && !editorSaving && !editorMediaUploadingId && gameState.teams.length > 0 && !validErr;
              return (
                <>
                  {validErr && (
                    <p style={{ color: "#f87171", fontSize: "0.8rem", textAlign: "center", margin: 0 }}>
                      {validErr}
                    </p>
                  )}
                  <button
                    style={{ ...s.btnPrimary, opacity: canStart ? 1 : 0.35, cursor: canStart ? "pointer" : "not-allowed" }}
                    disabled={!canStart}
                    onClick={handleStartGame}
                  >
                    Начать игру →
                  </button>
                </>
              );
            })()}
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
          {gameState.currentQuestion.media?.type === "audio" && (
            <button style={{ ...s.btnSmPrimary, marginTop: "12px" }} onClick={handlePlayMedia}>
              ▶ Воспроизвести
            </button>
          )}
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
            {q.media?.type === "audio" && (
              <button style={{ ...s.btnSmPrimary, marginBottom: "12px" }} onClick={handlePlayMedia}>
                ▶ Воспроизвести
              </button>
            )}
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

      {/* MEDIA UPLOAD — при открытом вопросе */}
      {(gameState.status === "BUZZER_OPEN" || gameState.status === "PLAYER_ANSWERING") &&
        gameState.currentQuestion && (
        <div style={s.card}>
          <p style={s.label}>Медиа вопрос</p>

          {/* Кнопка выбора файла (label + hidden input) */}
          <label style={{
            ...s.btnSmPrimary,
            display: "inline-block",
            cursor: uploading ? "wait" : "pointer",
            opacity: uploading ? 0.6 : 1,
          }}>
            {uploading ? "Загрузка…" : "Выбрать файл"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,video/mp4"
              onChange={handleUploadFile}
              disabled={uploading}
              style={{ display: "none" }}
            />
          </label>

          <p style={{ ...s.dimmed, fontSize: "0.75rem", marginTop: "6px" }}>
            Изображение (jpg/png/webp, до 10 МБ) · Аудио (mp3/wav, до 20 МБ) · Видео (mp4, до 100 МБ)
          </p>

          {/* Ошибка */}
          {uploadError && (
            <p style={{ color: "#f87171", fontSize: "0.8rem", margin: "8px 0 0" }}>
              {uploadError}
            </p>
          )}

          {/* Предпросмотр + кнопка прикрепить */}
          {uploadedMedia && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "12px" }}>
              {uploadedMedia.mediaType === "image" && (
                <img
                  src={uploadedMedia.mediaUrl}
                  alt="preview"
                  style={{
                    maxWidth: "120px",
                    maxHeight: "80px",
                    borderRadius: "6px",
                    objectFit: "cover",
                    border: "1px solid rgba(255,255,255,0.1)",
                  }}
                />
              )}
              {uploadedMedia.mediaType === "audio" && (
                <div style={s.mediaIcon}>🎵</div>
              )}
              {uploadedMedia.mediaType === "video" && (
                <div style={s.mediaIcon}>🎬</div>
              )}
              <div>
                <p style={{ color: "#10B981", fontSize: "0.78rem", margin: "0 0 6px" }}>
                  Загружено · {uploadedMedia.mediaType}
                </p>
                <button style={s.btnSmPrimary} onClick={handleAttachMedia}>
                  Прикрепить к вопросу
                </button>
              </div>
            </div>
          )}
        </div>
      )}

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
  editorRound: {
    marginBottom: "20px",
    paddingBottom: "16px",
    borderBottom: "1px solid rgba(255,255,255,0.06)",
  },
  editorRoundHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px",
  },
  editorRoundTitle: {
    color: "#6366F1",
    fontWeight: "700",
    fontSize: "0.85rem",
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
  },
  editorTheme: {
    background: "rgba(255,255,255,0.025)",
    border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: "8px",
    padding: "10px",
    marginBottom: "8px",
  },
  editorQRow: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
    marginBottom: "5px",
  },
  editorMediaRow: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
    marginBottom: "8px",
    paddingLeft: "2px",
  },
  editorMediaThumb: {
    width: "40px",
    height: "28px",
    borderRadius: "4px",
    objectFit: "cover" as const,
    border: "1px solid rgba(255,255,255,0.1)",
  },
  editorMediaIconSm: {
    width: "28px",
    height: "28px",
    borderRadius: "4px",
    background: "rgba(99,102,241,0.1)",
    border: "1px solid rgba(99,102,241,0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "0.9rem",
    flexShrink: 0,
  },
  editorInput: {
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: "6px",
    padding: "5px 9px",
    color: "#E4E4E7",
    fontSize: "0.82rem",
    fontFamily: "'Inter', system-ui, sans-serif",
    outline: "none",
    flex: 1,
    minWidth: 0,
  },
  btnCollapse: {
    background: "none",
    border: "none",
    color: "#52525B",
    fontSize: "0.7rem",
    cursor: "pointer",
    padding: "2px 4px",
    fontFamily: "'Inter', system-ui, sans-serif",
    lineHeight: 1,
  },
  btnEditorAdd: {
    background: "none",
    border: "1px dashed rgba(99,102,241,0.35)",
    borderRadius: "6px",
    padding: "3px 10px",
    color: "#6366F1",
    fontSize: "0.78rem",
    cursor: "pointer",
    fontFamily: "'Inter', system-ui, sans-serif",
    marginTop: "4px",
  },
  btnEditorAddTheme: {
    background: "none",
    border: "1px dashed rgba(99,102,241,0.4)",
    borderRadius: "6px",
    padding: "6px 0",
    color: "#6366F1",
    fontSize: "0.85rem",
    fontWeight: "600",
    cursor: "pointer",
    fontFamily: "'Inter', system-ui, sans-serif",
    width: "100%",
    marginTop: "6px",
  },
  mediaIcon: {
    width: "56px",
    height: "56px",
    borderRadius: "8px",
    background: "rgba(99,102,241,0.1)",
    border: "1px solid rgba(99,102,241,0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "1.6rem",
    flexShrink: 0,
  },
};
