import {hostKeys} from "../hostKeys";
import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { socket } from "../socket";
import type { PublicGameState } from "../types";
import { LiveGame } from "./LiveGame";
import { useCountdown } from "../hooks/useCountdown";

import {
  CreateStudio,
  EditorStudio,
  type GameItem,
  type Draft,
} from "./Studio";
function hostHeaders(id: string) {
  const token = hostKeys.get(id);
  if (!token)
    throw new Error("На этом устройстве нет ключа ведущего этой игры");
  return { Authorization: `Bearer ${token}` };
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
  const [savedGames, setSavedGames] = useState<GameItem[] | null>(null);
  // Медиа для текущего вопроса
  const [uploadedMedia, setUploadedMedia] = useState<{
    mediaType: string;
    mediaUrl: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const selectionInitialised = useRef(false);
  const hostTokenRef = useRef<string | null>(null);

  useEffect(() => {
    setError(null);
    setConnected(false);
    selectionInitialised.current = false;
    function joinRoom() {
      if (!gameId) {
        setConnected(true);
        return;
      }
      const token = hostKeys.get(gameId);
      hostTokenRef.current = token ?? null;
      if (!token) {
        setError("Игра недоступна. Проверьте аккаунт или привяжите старую игру в кабинете.");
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

    fetch("/api/games")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data: GameItem[]) => setSavedGames(data))
      .catch(() => {
        setSavedGames([]);
        setError("Не удалось получить список игр");
      });
  }, [gameId]);

  const uploadRequest = useRef<AbortController>();
  // Сбрасываем загруженное медиа при смене вопроса
  useEffect(() => {
    setUploadedMedia(null);
    setUploadError(null);
    setUploading(false);
    return ()=>uploadRequest.current?.abort();
  }, [gameId,gameState?.currentQuestion?.id,gameState?.currentQuestion?.stage]);

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !gameId) return;
    const controller=new AbortController();
    uploadRequest.current=controller;
    const formData = new FormData();
    formData.append("file", file);
    setUploading(true);
    setUploadError(null);
    setUploadedMedia(null);
    try {
      const res = await fetch(`/api/games/${gameId}/upload`, {
        method: "POST",
        headers: hostHeaders(gameId),
        body: formData,signal:controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ошибка загрузки");
      if(!controller.signal.aborted)setUploadedMedia(data);
    } catch (err) {
      if(!controller.signal.aborted)setUploadError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      if(!controller.signal.aborted)setUploading(false);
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
          headers: {
            ...hostHeaders(gameId),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({...uploadedMedia,live:true}),
        },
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

  function handleCreateGame(draft: Draft) {
    if (!socket.connected) return;
    setCreating(true);
    setError(null);
    socket.emit(
      "host:createGame",
      draft,
      (res: { gameId: string; hostToken: string; error?: string }) => {
        if (res.error) {
          setError(res.error);
          setCreating(false);
          return;
        }
        hostKeys.set(res.gameId, res.hostToken);
        setCreating(false);
        navigate(`/host/${res.gameId}`);
      },
    );
  }

  function handleStartGame(revision: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    socket.emit("host:startGame", {
      gameId,
      hostToken: hostTokenRef.current,
      revision,
    });
  }

  function handleToggleTheme(themeId: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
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
      },
    );
  }

  function handleOpenQuestion(questionId: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    socket.emit("host:openQuestion", {
      gameId,
      hostToken: hostTokenRef.current,
      questionId,
    });
  }

  function handleMarkCorrect() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    const attemptId = gameState?.currentQuestion?.attemptId;
    if (!attemptId) return;
    socket.emit("host:markCorrect", {
      gameId,
      hostToken: hostTokenRef.current,
      attemptId,
    });
  }

  function handleMarkWrong() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    const attemptId = gameState?.currentQuestion?.attemptId;
    if (!attemptId) return;
    socket.emit("host:markWrong", {
      gameId,
      hostToken: hostTokenRef.current,
      attemptId,
    });
  }

  function controlMedia(action:"play"|"pause") {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    const q=gameState?.currentQuestion;
    if(q?.media)socket.emit(action==="play"?"host:playMedia":"host:pauseMedia", {
      gameId,hostToken:hostTokenRef.current,questionId:q.id,url:q.media.url
    });
  }

  function review(action: "closeQuestion" | "showAnswer" | "finishQuestion") {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    socket.emit("host:" + action, {
      gameId,
      hostToken: hostTokenRef.current,
      questionId: gameState?.currentQuestion?.id, stage:gameState?.currentQuestion?.stage,
    });
  }

  function handleNextRound() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    socket.emit("host:nextRound", { gameId, hostToken: hostTokenRef.current });
  }

  function handleNewGame() {
    navigate("/host");
  }

  function handleRemoveTeam(teamId: string) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    socket.emit("host:removeTeam", {
      gameId,
      hostToken: hostTokenRef.current,
      teamId,
    });
  }

  function handleAdjustScore(teamId: string, delta: number) {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    socket.emit("host:adjustScore", {
      gameId,
      hostToken: hostTokenRef.current,
      teamId,
      delta,
    });
  }

  function handleStartRound() {
    if (!gameId || !hostTokenRef.current || !connected || !socket.connected)
      return;
    setError(null);
    socket.emit("host:startRound", { gameId, hostToken: hostTokenRef.current });
  }

  function openDisplay() {
    if (gameState) window.open(`/display/${gameState.gameId}`, "_blank");
  }

  async function handleDeleteGame(id: string) {
    try {
      const res = await fetch(`/api/games/${id}`, {
        method: "DELETE",
        headers: hostHeaders(id),
      });
      if (!res.ok) throw new Error("Удаление отклонено");
      hostKeys.delete(id);
      setSavedGames((prev) => (prev ?? []).filter((g) => g.id !== id));
    } catch {
      setError("Не удалось удалить игру");
    }
  }

  if (!gameId)
    return (
      <CreateStudio
        games={savedGames}
        enabled={connected && !creating}
        error={error}
        create={handleCreateGame}
        remove={handleDeleteGame}
      />
    );
  // gameId существует, но gameState ещё загружается через Socket.IO
  if (!gameState || gameState.gameId !== gameId) {
    return (
      <div style={s.container}>
        {error ? (
          <><p style={s.error}>{error}</p><a href="/dashboard?history">Мои игры</a></>
        ) : (
          <p style={s.waiting}>Подключение к игре {gameId}…</p>
        )}
      </div>
    );
  }

  if (gameState.status !== "LOBBY") {
    return (
      <LiveGame
        g={gameState}
        connected={connected}
        error={error}
        seconds={timeLeft}
        display={openDisplay}
        open={handleOpenQuestion}
        adjust={handleAdjustScore}
        correct={handleMarkCorrect}
        wrong={handleMarkWrong}
        send={decision=>{
          if(!connected || !socket.connected)return;
          setError(null);
          socket.emit("host:special",{gameId,hostToken:hostTokenRef.current,questionId:gameState.currentQuestion?.id,turn:gameState.currentQuestion?.turn,...decision})
        }}
        review={review}
        toggle={handleToggleTheme}
        selected={localSelectedIds}
        start={handleStartRound}
        next={handleNextRound}
        again={handleNewGame}
        controlMedia={controlMedia}
      >
        {/* MEDIA UPLOAD — при открытом вопросе */}
        {(gameState.status === "BUZZER_OPEN" ||
          gameState.status === "PLAYER_ANSWERING") &&
          gameState.currentQuestion && (gameState.currentQuestion.stage??1)===1 && (
            <details>
              <summary>Медиафайл вопроса</summary>

              {/* Кнопка выбора файла (label + hidden input) */}
              <label
                style={{
                  ...s.btnSmPrimary,
                  display: "inline-block",
                  cursor: uploading ? "wait" : "pointer",
                  opacity: uploading ? 0.6 : 1,
                }}
              >
                {uploading ? "Загрузка…" : "Выбрать файл"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,video/mp4,video/webm"
                  onChange={handleUploadFile}
                  disabled={uploading}
                  style={{ display: "none" }}
                />
              </label>

              <p style={{ ...s.dimmed, fontSize: "0.75rem", marginTop: "6px" }}>
                Изображение (jpg/png/webp, до 10 МБ) · Аудио (mp3/wav/ogg/m4a, до 20 МБ)
                · Видео (mp4/webm, до 100 МБ)
              </p>

              {/* Ошибка */}
              {uploadError && (
                <p
                  style={{
                    color: "#c72f3c",
                    fontSize: "0.8rem",
                    margin: "8px 0 0",
                  }}
                >
                  {uploadError}
                </p>
              )}

              {/* Предпросмотр + кнопка прикрепить */}
              {uploadedMedia && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    marginTop: "12px",
                  }}
                >
                  {uploadedMedia.mediaType === "image" && (
                    <img
                      src={uploadedMedia.mediaUrl}
                      alt="preview"
                      style={{
                        maxWidth: "120px",
                        maxHeight: "80px",
                        borderRadius: "6px",
                        objectFit: "cover",
                        border: "1px solid rgba(24,43,72,0.1)",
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
                    <p
                      style={{
                        color: "#10814d",
                        fontSize: "0.78rem",
                        margin: "0 0 6px",
                      }}
                    >
                      Загружено · {uploadedMedia.mediaType}
                    </p>
                    <button style={s.btnSmPrimary} onClick={handleAttachMedia}>
                      Прикрепить к вопросу
                    </button>
                  </div>
                </div>
              )}
            </details>
          )}
      </LiveGame>
    );
  }

  return (
    <EditorStudio
      key={gameId}
      game={gameState}
      connected={connected}
      externalError={error}
      start={handleStartGame}
      testTeam={handleAddTestTeam}
      remove={handleRemoveTeam}
      display={openDisplay}
    />
  );
}

const s: Record<string, React.CSSProperties> = {
  container: {
    minHeight: "100dvh",
    display: "grid",
    placeItems: "center",
    background: "#f4f5f8",
  },
  waiting: { color: "#596478" },
  error: { color: "#bd2636" },
  dimmed: { color: "#596478" },
  btnSmPrimary: {
    background: "#076bed",
    color: "white",
    padding: "10px 14px",
    borderRadius: 12,
  },
  mediaIcon: { fontSize: 24 },
};
