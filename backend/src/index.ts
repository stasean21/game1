import path from "path";
import fs from "fs";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import {
  createGame,
  getPublicGameState,
  joinTeam,
  reconnectTeam,
  setTeamDisconnected,
  startGame,
  selectThemes,
  startRound,
  openQuestion,
  handleBuzz,
  burnQuestion,
  markCorrect,
  markWrong,
  closeQuestion,
  nextRound,
  removeTeam,
  adjustScore,
} from "./gameEngine";
import { store } from "./store";
import { persistenceService } from "./services/PersistenceService";
import { GameRecoveryService } from "./services/GameRecoveryService";
import type { Game } from "./types";

const PORT = process.env.PORT ?? 3001;

const app = express();
app.use(cors());
app.use(express.json());

// ── Uploads ──────────────────────────────────────────────────────────────────
// Создаём папку uploads/ при старте, если её нет.
// Файлы доступны по http://localhost:3001/uploads/<filename>
const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use("/uploads", express.static(uploadsDir));

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

// GET /api/games — список всех игр для экрана ведущего
app.get("/api/games", async (_req, res) => {
  try {
    const games = await store.getAllGames();
    res.json(
      games.map((g) => ({
        id: g.id,
        status: g.status,
        currentRound: g.currentRound,
        teamsCount: g.teams.length,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
        isFinished: g.status === "GAME_OVER",
      }))
    );
  } catch {
    res.status(500).json({ error: "Failed to load games" });
  }
});

// DELETE /api/games/:gameId — удалить игру (только GAME_OVER)
app.delete("/api/games/:gameId", async (req, res) => {
  try {
    const { gameId } = req.params;
    await store.deleteGame(gameId);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to delete game" });
  }
});

// socketId → { gameId, teamId } — для обработки disconnect
const socketTeamMap = new Map<string, { gameId: string; teamId: string }>();

// gameId → таймер сгорания вопроса
const questionTimers = new Map<string, ReturnType<typeof setTimeout>>();

function broadcastGameState(game: Game) {
  io.to(`game:${game.id}`).emit("game:state", getPublicGameState(game));
}

function startBuzzerTimer(gameId: string, deadline: number) {
  const existing = questionTimers.get(gameId);
  if (existing) clearTimeout(existing);

  const remaining = deadline - Date.now();
  if (remaining <= 0) return;

  const timer = setTimeout(async () => {
    questionTimers.delete(gameId);
    const game = await store.getGame(gameId);
    if (!game || game.status !== "BUZZER_OPEN") return;
    console.log(`[timer] question burned by timeout in game ${gameId}`);
    await burnQuestion(game);
    broadcastGameState(game);
  }, remaining);

  questionTimers.set(gameId, timer);
}

function clearBuzzerTimer(gameId: string) {
  const t = questionTimers.get(gameId);
  if (t) { clearTimeout(t); questionTimers.delete(gameId); }
}

io.on("connection", (socket) => {
  console.log(`[socket] connected: ${socket.id}`);

  // ── Ведущий ──────────────────────────────────────────────────────────────

  socket.on("host:createGame", async (_payload, callback) => {
    const game = await createGame();
    socket.join(`game:${game.id}`);
    console.log(`[host] created game ${game.id}`);
    if (typeof callback === "function") {
      callback({ gameId: game.id, hostToken: game.hostToken });
    }
    broadcastGameState(game);
  });

  socket.on("host:joinGame", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game || game.hostToken !== payload.hostToken) {
      socket.emit("error", { code: "UNAUTHORIZED", message: "Неверный hostToken" });
      return;
    }
    socket.join(`game:${game.id}`);
    console.log(`[host] rejoined game ${game.id}`);
    socket.emit("game:state", getPublicGameState(game));
  });

  socket.on("host:startGame", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await startGame(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "START_FAILED", message: result.error }); return; }
    console.log(`[host] started game ${game.id}`);
    broadcastGameState(game);
  });

  socket.on("host:selectThemes", async (payload: { gameId: string; hostToken: string; themeIds: string[] }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await selectThemes(game, payload.hostToken, payload.themeIds);
    if (!result.ok) { socket.emit("error", { code: "SELECT_FAILED", message: result.error }); return; }
    broadcastGameState(game);
  });

  socket.on("host:startRound", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await startRound(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "START_ROUND_FAILED", message: result.error }); return; }
    console.log(`[host] started round ${game.currentRound} in game ${game.id}`);
    broadcastGameState(game);
  });

  socket.on("host:openQuestion", async (payload: { gameId: string; hostToken: string; questionId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await openQuestion(game, payload.hostToken, payload.questionId);
    if (!result.ok) { socket.emit("error", { code: "OPEN_FAILED", message: result.error }); return; }
    console.log(`[host] opened question ${payload.questionId} → BUZZER_OPEN`);
    if (game.currentQuestionState?.buzzerDeadline) {
      startBuzzerTimer(game.id, game.currentQuestionState.buzzerDeadline);
    }
    broadcastGameState(game);
  });

  socket.on("host:removeTeam", async (payload: { gameId: string; hostToken: string; teamId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await removeTeam(game, payload.hostToken, payload.teamId);
    if (!result.ok) { socket.emit("error", { code: "REMOVE_FAILED", message: result.error }); return; }
    console.log(`[host] removed team ${payload.teamId} from game ${game.id}`);
    broadcastGameState(game);
  });

  socket.on("host:adjustScore", async (payload: { gameId: string; hostToken: string; teamId: string; delta: number }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await adjustScore(game, payload.hostToken, payload.teamId, payload.delta);
    if (!result.ok) { socket.emit("error", { code: "ADJUST_FAILED", message: result.error }); return; }
    console.log(`[host] adjusted score: team ${payload.teamId} ${payload.delta > 0 ? "+" : ""}${payload.delta}`);
    broadcastGameState(game);
  });

  socket.on("host:closeQuestion", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await closeQuestion(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "CLOSE_FAILED", message: result.error }); return; }
    clearBuzzerTimer(game.id);
    console.log(`[host] closed question in game ${game.id}, status → ${game.status}`);
    broadcastGameState(game);
  });

  socket.on("host:nextRound", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await nextRound(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "NEXT_ROUND_FAILED", message: result.error }); return; }
    console.log(`[host] started round ${game.currentRound} in game ${game.id}`);
    broadcastGameState(game);
  });

  socket.on("host:markCorrect", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await markCorrect(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "MARK_FAILED", message: result.error }); return; }
    clearBuzzerTimer(game.id);
    console.log(`[host] marked CORRECT in game ${game.id}`);
    broadcastGameState(game);
  });

  socket.on("host:markWrong", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await markWrong(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "MARK_FAILED", message: result.error }); return; }
    if (game.status === "BUZZER_OPEN" && game.currentQuestionState?.buzzerDeadline) {
      startBuzzerTimer(game.id, game.currentQuestionState.buzzerDeadline);
    }
    console.log(`[host] marked WRONG in game ${game.id}, status → ${game.status}`);
    broadcastGameState(game);
  });

  // ── Общий экран ──────────────────────────────────────────────────────────

  socket.on("display:join", async (payload: { gameId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) {
      socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" });
      return;
    }
    socket.join(`game:${game.id}`);
    console.log(`[display] joined game ${game.id}`);
    socket.emit("game:state", getPublicGameState(game));
  });

  // ── Игрок ────────────────────────────────────────────────────────────────

  socket.on(
    "player:join",
    async (
      payload: { gameId: string; teamName: string; existingTeamId?: string; joinToken?: string },
      callback: (res: { ok: boolean; teamId?: string; joinToken?: string; error?: string }) => void
    ) => {
      if (typeof callback !== "function") return;
      const game = await store.getGame(payload.gameId);
      if (!game) { callback({ ok: false, error: "Игра не найдена" }); return; }

      if (payload.existingTeamId && payload.joinToken) {
        const result = await reconnectTeam(game, payload.existingTeamId, payload.joinToken, socket.id);
        if (result.ok) {
          socket.join(`game:${game.id}`);
          socketTeamMap.set(socket.id, { gameId: game.id, teamId: result.team.id });
          console.log(`[player] reconnected "${result.team.name}" in game ${game.id}`);
          callback({ ok: true, teamId: result.team.id, joinToken: result.team.joinToken });
          broadcastGameState(game);
          return;
        }
        callback({ ok: false, error: result.error });
        return;
      }

      const result = await joinTeam(game, payload.teamName, socket.id);
      if (!result.ok) { callback({ ok: false, error: result.error }); return; }
      socket.join(`game:${game.id}`);
      socketTeamMap.set(socket.id, { gameId: game.id, teamId: result.team.id });
      console.log(`[player] joined "${result.team.name}" in game ${game.id}`);
      callback({ ok: true, teamId: result.team.id, joinToken: result.team.joinToken });
      broadcastGameState(game);
    }
  );

  socket.on(
    "player:buzz",
    async (payload: { gameId: string; teamId: string; joinToken: string }) => {
      const game = await store.getGame(payload.gameId);
      if (!game) return;
      const result = await handleBuzz(game, payload.teamId, payload.joinToken);
      if (!result.ok) {
        socket.emit("error", { code: "BUZZ_REJECTED", message: result.error });
        return;
      }
      clearBuzzerTimer(game.id);
      console.log(`[player] buzz accepted: team ${payload.teamId} in game ${game.id}`);
      broadcastGameState(game);
    }
  );

  // ── Отключение ───────────────────────────────────────────────────────────

  socket.on("disconnect", async () => {
    const info = socketTeamMap.get(socket.id);
    if (info) {
      const game = await store.getGame(info.gameId);
      if (game) {
        await setTeamDisconnected(game, socket.id);
        broadcastGameState(game);
        console.log(`[player] disconnected from game ${info.gameId}`);
      }
      socketTeamMap.delete(socket.id);
    }
    console.log(`[socket] disconnected: ${socket.id}`);
  });
});

const gameRecoveryService = new GameRecoveryService(
  store,
  persistenceService,
  startBuzzerTimer,
  burnQuestion
);

httpServer.listen(PORT, () => {
  gameRecoveryService.recoverGames()
    .then(() => console.log(`[server] Backend running on http://localhost:${PORT}`))
    .catch((err) => {
      console.error("[recovery] Error during game recovery:", err);
      console.log(`[server] Backend running on http://localhost:${PORT}`);
    });
});
