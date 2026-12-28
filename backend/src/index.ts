import {canPlay,enter,memberFor,publicMembers,syncTeam,type Enter} from "./phone";
import {hostFinal,submitFinal,closeWriting} from "./final";
import { packs } from "./routes/packs";
import path from "path";
import fs from "fs";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { accounts, account, requireAccount, sameOrigin, sessionId } from "./accounts";
import {
  createGame,
  getPublicGameState,
  getHostGameState,
  joinTeam,
  reconnectTeam,
  setTeamDisconnected,
  startGame,
  selectThemes,
  startRound,
  openQuestion, specialAction,
  handleBuzz,
  burnQuestion,
  markCorrect,
  markWrong,
  reviewQuestion,
  nextRound,
  removeTeam,
  adjustScore,
} from "./gameEngine";
import { classicGrid, isClassic, editorRevision, validateEditorThemes } from "./gameValidation";
import { inGameOrder } from "./gameQueue";
import { store } from "./store";
import { persistenceService } from "./services/PersistenceService";
import { GameRecoveryService } from "./services/GameRecoveryService";
import { uploadRouter } from "./routes/upload";
import { prisma } from "./db";
import type { Game } from "./types";

const PORT = process.env.PORT ?? 3001;

const app = express();
app.use((req,res,next) => sameOrigin(req) ? next() : res.sendStatus(403));
app.use("/api/games/:gameId/editor", express.json({ limit: "2mb" }));
app.use("/api/packs", requireAccount, express.json({ limit: "2mb" }), packs);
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
  allowRequest: (req, done) => done(null, sameOrigin(req)),
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

// Порт открывается только после восстановления. Проверка не возвращает данные игр.
app.get("/ready", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await prisma.game.count();
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});

// GET /api/games — список всех игр для экрана ведущего
accounts(app, id => io.in("session:" + id).disconnectSockets(true));
app.use("/api/games", requireAccount);

app.get("/api/games", async (_req, res, next) => {
  try {
    const games = await prisma.game.findMany({
      where: { ownerId: res.locals.owner.id }, orderBy: { updatedAt: "desc" },
      select: { id:true, title:true, status:true, currentRound:true, hostToken:true,
        createdAt:true, updatedAt:true, _count:{select:{teams:true}} },
    });
    res.json(games.map(({_count, ...g}) => ({
      ...g, teamsCount:_count.teams, createdAt:Number(g.createdAt), updatedAt:Number(g.updatedAt),
      isFinished:g.status==="GAME_OVER"
    })));
  } catch (error) { next(error); }
});

app.get("/api/analytics", requireAccount, async (_req, res, next) => {
  try {
    const games = await prisma.game.findMany({
      where: { ownerId: res.locals.owner.id }, orderBy: { createdAt: "desc" },
      select: { id:true, title:true, status:true, currentRound:true, createdAt:true,
        startedAt:true, finishedAt:true, finalJson:true, historyJson:true,
        teams:{select:{id:true,name:true,size:true,score:true},orderBy:{score:"desc"}},
        scoreEvents:{select:{round:true,teamId:true,delta:true,reason:true,questionId:true,createdAt:true},orderBy:{createdAt:"asc"}}
      }
    });
    res.json(games.map(({historyJson,finalJson,scoreEvents,...g}) => ({
      winnerId: finalJson ? JSON.parse(finalJson).winner : undefined,
      ...g, createdAt:Number(g.createdAt), startedAt:g.startedAt && Number(g.startedAt),
      finishedAt:g.finishedAt && Number(g.finishedAt), history:JSON.parse(historyJson),
      scoreEvents:scoreEvents.map(e => ({...e,createdAt:Number(e.createdAt)}))
    })));
  } catch (error) { next(error); }
});

app.post("/api/games/:gameId/claim", (req,res,next) => {
  const key = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!key) return res.sendStatus(401);
  const id = req.params.gameId;
  inGameOrder(id, async () => {
    const result = await prisma.game.updateMany({
      where:{id,ownerId:null,hostToken:key}, data:{ownerId:res.locals.owner.id}
    });
    res.sendStatus(result.count ? 204 : 403);
  }).catch(next);
});

// Все операции с содержимым игры требуют ключ именно этой партии.
// Для загрузки проверяем права до запуска multer.
const requireHost: express.RequestHandler = async (req, res, next) => {
  const auth = req.get("authorization");
  if (!auth) return res.status(401).json({ error: "Нужен ключ ведущего" });
  try {
    const game = await store.getGame(req.params.gameId);
    if (!game || game.ownerId !== res.locals.owner.id || auth !== `Bearer ${game.hostToken}`) {
      return res.status(403).json({ error: "Нет доступа к этой игре" });
    }
    res.set("Cache-Control", "no-store");
    next();
  } catch (error) {
    next(error);
  }
};

app.use("/api/games/:gameId", requireHost, uploadRouter);

function writeGame(handler: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler {
  return (req, res, next) => {
    inGameOrder(req.params.gameId, () => handler(req, res)).catch(next);
  };
}

app.delete("/api/games/:gameId", writeGame(async (req, res) => {
  try {
    const { gameId } = req.params;
    await store.deleteGame(gameId);
    clearBuzzerTimer(gameId);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to delete game" });
  }
}));

// PATCH /api/games/:gameId/questions/:questionId/media
// Привязывает уже загруженный файл к конкретному вопросу в игре.
app.patch("/api/games/:gameId/questions/:questionId/media", writeGame(async (req, res) => {
  const { gameId, questionId } = req.params;
  const { mediaType, mediaUrl } = req.body ?? {};
  const extensions: Record<string, RegExp> = {
    image: /\.(jpg|png|webp)$/, audio: /\.(mp3|wav|ogg|m4a)$/, video: /\.(mp4|webm)$/,
  };
  if (typeof mediaType !== "string" || !Object.prototype.hasOwnProperty.call(extensions, mediaType) ||
      typeof mediaUrl !== "string" || !/^\/uploads\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(mediaUrl) ||
      !extensions[mediaType].test(mediaUrl)) {
    return res.status(400).json({ error: "Проверьте тип и путь к медиафайлу" });
  }
  const game = await store.getGame(gameId);
  const question = game?.allThemes.flatMap(t => t.questions).find(q => q.id === questionId);
  if (!game || !question) return res.status(404).json({ error: "Вопрос не найден" });
  if (req.body.live && (game.currentQuestionState?.questionId !== questionId ||
      (game.currentQuestionState?.stage ?? 1) !== 1 ||
      !["BUZZER_OPEN","PLAYER_ANSWERING"].includes(game.status))) {
    return res.status(409).json({ error: "Вопрос уже изменился" });
  }
  if (!await fs.promises.stat(path.join(uploadsDir, path.basename(mediaUrl))).then(f => f.isFile(), () => false)) {
    return res.status(404).json({error:"Файл недоступен. Загрузите его повторно."});
  }
  const type = mediaType as "image" | "audio" | "video";
  question.mediaType = type;
  question.mediaUrl = mediaUrl;
  question.media = {type, url:mediaUrl};
  await store.setGame(game);
  if (game.currentQuestionState?.questionId === questionId) broadcastGameState(game);
  return res.json({ ok: true });
}));

// ── Editor routes ─────────────────────────────────────────────────────────────

app.get("/api/games/:gameId/editor", async (req, res) => {
  try {
    const game = await store.getGame(req.params.gameId);
    if (!game) return res.status(404).json({ error: "Игра не найдена" });
    return res.json({
      title: game.title,
      allThemes: game.allThemes,
      classic: isClassic(game),
      revision: editorRevision(game.allThemes, game.title),
      settings: {
        roundsCount: game.settings.roundsCount,
        themesPerRound: game.settings.themesPerRound,
        questionsPerTheme: game.settings.questionsPerTheme,
        roundPrices: game.settings.roundPrices,
      },
    });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/games/:gameId/editor", writeGame(async (req, res) => {
  try {
    const { gameId } = req.params;
    const game = await store.getGame(gameId);
    if (!game) return res.status(404).json({ error: "Игра не найдена" });
    if (game.status !== "LOBBY")
      return res.status(400).json({ error: "Редактировать можно только в лобби" });
    const { allThemes, revision } = req.body ?? {};
    if (revision !== undefined && revision !== editorRevision(game.allThemes, game.title)) {
      return res.status(409).json({ error: "Набор изменён в другой вкладке. Обновите редактор." });
    }
    const title = req.body?.title ?? game.title;
    if (typeof title !== "string" || title.length > 40 || (req.body?.title !== undefined && !title.trim())) {
      return res.status(400).json({ error: "Введите название до 40 символов" });
    }
    const validationError = validateEditorThemes(allThemes, req.body?.draft === true);
    if (validationError) return res.status(400).json({ error: validationError });
    if (isClassic(game) && !classicGrid(allThemes)) {
      return res.status(400).json({error:"В классическом пакете 20 тем по пять вопросов с автоматической ценой"});
    }
    game.title = title.trim();
    game.allThemes = allThemes as typeof game.allThemes;
    game.updatedAt = Date.now();
    await store.setGame(game);
    broadcastGameState(game);
    return res.json({ ok: true, revision: editorRevision(game.allThemes, game.title) });
  } catch {
    return res.status(500).json({ error: "Internal server error" });
  }
}));

// socketId → { gameId, teamId } — для обработки disconnect
const socketTeamMap = new Map<string, { gameId: string; teamId: string }>();

// gameId → таймер сгорания вопроса
const questionTimers = new Map<string, ReturnType<typeof setTimeout>>();

function broadcastGameState(game: Game) {
  const hostRoom = `host:${game.id}`;
  io.to(`game:${game.id}`).except(hostRoom).emit("game:state", getPublicGameState(game));
  io.to(hostRoom).emit("game:state", getHostGameState(game));
  for(const t of game.teams){
    if(!t.roster)continue;
    const members=game.status==="LOBBY"?publicMembers(t):undefined;
    for(const m of t.roster.members){
      if(!m.socketId||socketTeamMap.get(m.socketId)?.teamId!==t.id)continue;
      io.to(m.socketId).emit("phone:state",{
        gameId:game.id,teamId:t.id,id:m.id,captain:m.id===t.roster.captain,members,
        code:members&&m.id===t.roster.captain?t.roster.code:undefined
      });
    }
  }
  for (const entry of game.final?.entries ?? []) {
    const sid=game.teams.find(t=>t.id===entry.id)?.socketId;
    if(sid && socketTeamMap.get(sid)?.teamId===entry.id)
      io.to(sid).emit("final:private",{gameId:game.id,id:entry.id,stake:entry.stake});
  }
}

function startBuzzerTimer(gameId: string, deadline: number) {
  const existing = questionTimers.get(gameId);
  if (existing) clearTimeout(existing);

  const remaining = deadline - Date.now();

  const timer = setTimeout(() => inGameOrder(gameId, async () => {
    if (questionTimers.get(gameId) !== timer) return;
    questionTimers.delete(gameId);
    const game = await store.getGame(gameId);
    if(game?.status==="FINAL" && game.final?.phase==="writing" && game.final.deadline===deadline){
      closeWriting(game);
      game.updatedAt=Date.now();
      await persistenceService.saveGame(game);
      broadcastGameState(game);
      return;
    }
    if (!game || game.status !== "BUZZER_OPEN" || game.currentQuestionState?.buzzerDeadline!==deadline) return;
    console.log(`[timer] question burned by timeout in game ${gameId}`);
    await burnQuestion(game);
    broadcastGameState(game);
  }).catch((error) => console.error("[timer]", error)), Math.max(0, remaining));

  questionTimers.set(gameId, timer);
}

function clearBuzzerTimer(gameId: string) {
  const t = questionTimers.get(gameId);
  if (t) { clearTimeout(t); questionTimers.delete(gameId); }
}

io.on("connection", (socket) => {
  console.log(`[socket] connected: ${socket.id}`);

  async function organizer() {
    const session = await account(socket.request);
    if (!session || !socket.connected) return;
    const room = "session:" + sessionId(socket.request);
    if (!socket.rooms.has(room)) {
      socket.join(room);
      const expiry = setTimeout(() => socket.disconnect(true), Number(session.expiresAt) - Date.now());
      socket.once("disconnect", () => clearTimeout(expiry));
    }
    return session.organizer;
  }

  function onGame<P extends { gameId: string }, A extends unknown[]>(
    event: string, handler: (payload: P, receivedAt: number, ...args: A) => Promise<void>
  ) {
    socket.on(event, (payload: P, ...args: A) => {
      if (typeof payload?.gameId !== "string") {
        socket.emit("error", { code: "INVALID_GAME", message: "Не указан код игры" });
        return;
      }
      // Фиксируем время до ожидания очереди и чтения SQLite. Клиент его не задаёт.
      const receivedAt = Date.now();
      inGameOrder(payload.gameId, async () => {
        if (event.startsWith("host:")) {
          const user = await organizer();
          if (!user || !await prisma.game.count({where:{id:payload.gameId,ownerId:user.id}})) {
            socket.emit("error", {code:"UNAUTHORIZED", message:"Нет доступа к этой игре"});
            return;
          }
        }
        await handler(payload, receivedAt, ...args);
      }).catch((error) => {
        console.error("[game]", error);
        socket.emit("error", { code: "GAME_ERROR", message: "Не удалось выполнить действие" });
      });
    });
  }

  // ── Ведущий ──────────────────────────────────────────────────────────────

  socket.on("host:createGame", async (payload, callback) => {
    const title = payload?.title ?? "";
    const themes = payload?.allThemes ?? [];
    if (typeof title !== "string" || title.length > 40 || (payload?.title !== undefined && !title.trim())
        || !Array.isArray(themes) || (themes.length && validateEditorThemes(themes, true))) {
      if (typeof callback === "function") callback({ error: "Проверьте название игры и набор вопросов" });
      return;
    }
    let game: Game;
    try {
      const user = await organizer();
      if (!user) {
        if (typeof callback === "function") callback({error:"Войдите в аккаунт организатора"});
        return;
      }
      game = await createGame(title.trim(), themes, user.id);
    } catch (error) {
      console.error("[host] createGame", error);
      if (typeof callback === "function") callback({ error: "Не удалось создать игру" });
      return;
    }
    socket.join([`game:${game.id}`, `host:${game.id}`]);
    console.log(`[host] created game ${game.id}`);
    if (typeof callback === "function") {
      callback({ gameId: game.id, hostToken: game.hostToken });
    }
    broadcastGameState(game);
  });

  onGame("host:joinGame", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game || game.hostToken !== payload.hostToken) {
      socket.emit("error", { code: "UNAUTHORIZED", message: "Неверный hostToken" });
      return;
    }
    socket.join([`game:${game.id}`, `host:${game.id}`]);
    console.log(`[host] rejoined game ${game.id}`);
    socket.emit("game:state", getHostGameState(game));
  });

  // Только сохранённый вопрос и только на уже подключённом табло.
  onGame("host:preview", async (payload: {gameId:string; hostToken:string; questionId:string; revision:string}, _time, callback) => {
    if (typeof callback !== "function") return;
    const game = await store.getGame(payload.gameId);
    if (!game || game.status !== "LOBBY" || game.hostToken !== payload.hostToken ||
        payload.revision !== editorRevision(game.allThemes, game.title)) {
      return callback("Обновите редактор и сохраните изменения.");
    }
    const theme = game.allThemes.find(t => t.questions.some(q => q.id === payload.questionId));
    const q = theme?.questions.find(q => q.id === payload.questionId);
    if (!theme || !q?.text.trim()) return callback("Сначала заполните вопрос.");
    const room = "display:" + game.id;
    if (!io.sockets.adapter.rooms.get(room)?.size) return callback("Сначала откройте общий экран.");
    io.to(room).emit("display:preview", { gameId:game.id, title:theme.title, text:q.text,
      image:q.media?.type==="image" ? q.media.url : q.mediaType==="image" ? q.mediaUrl : undefined });
    callback("Вопрос отправлен на табло на 20 секунд.");
  });

  onGame("host:startGame", async (payload: { gameId: string; hostToken: string; revision?: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    if (game.status==="LOBBY" && game.hostToken===payload.hostToken) {
      for (const theme of game.allThemes) {
        for (const [i,q] of theme.questions.entries()) {
          const url = q.media?.url ?? q.mediaUrl;
          if (!q.media && !q.mediaType && !url) continue;
          if (typeof url !== "string" || !/^\/uploads\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(url) ||
              !await fs.promises.stat(path.join(uploadsDir,path.basename(url))).then(f=>f.isFile(),()=>false)) {
            socket.emit("error",{code:"START_FAILED",questionId:q.id,
              message:"Вложение недоступно · "+theme.title+" · вопрос "+(i+1)+". Замените или удалите файл."});
            return;
          }
        }
      }
    }
    const result = await startGame(game, payload.hostToken, payload.revision);
    if (!result.ok) { socket.emit("error", { code: "START_FAILED", message: result.error }); return; }
    console.log(`[host] started game ${game.id}`);
    broadcastGameState(game);
  });

  onGame("host:final",async (payload:{gameId:string;hostToken:string;action:string;version:number;id?:string})=>{
    const game=await store.getGame(payload.gameId);
    if(!game || game.hostToken!==payload.hostToken || !hostFinal(game,payload)){
      socket.emit("error",{code:"FINAL_FAILED",message:"Действие недоступно. Проверьте этап финала."});
      return;
    }
    game.updatedAt=Date.now();
    await persistenceService.saveGame(game);
    if(game.final?.deadline)startBuzzerTimer(game.id,game.final.deadline);
    broadcastGameState(game);
  });

  onGame("player:final",async (payload:{gameId:string;teamId:string;joinToken:string;action:string;value:unknown},receivedAt,ack)=>{
    const game=await store.getGame(payload.gameId);
    const team=game?.teams.find(t=>t.id===payload.teamId);
    if(!game || !team || team.socketId!==socket.id || !canPlay(team,socket.id,payload.joinToken) ||
       !submitFinal(game,team.id,payload.action,payload.value,receivedAt)){
      if(typeof ack==="function")ack(false);
      socket.emit("error",{code:"FINAL_FAILED",message:"Не удалось принять ставку или ответ. Проверьте данные и время."});
      return;
    }
    game.updatedAt=Date.now();
    await persistenceService.saveGame(game);
    if(typeof ack==="function")ack(true);
    if(game.final?.phase==="closed")clearBuzzerTimer(game.id);
    broadcastGameState(game);
  });

  onGame("host:pickTheme", async (payload: {
    gameId: string; hostToken: string; round: number; themeId: string; undo: boolean; previous: string[];
  }) => {
    const game = await store.getGame(payload.gameId);
    if (!game || game.hostToken !== payload.hostToken) {
      socket.emit("error", {code:"UNAUTHORIZED", message:"Нет доступа к игре"});
      return;
    }
    const ids = game.selectedThemeIdsByRound[game.currentRound] ?? [];
    if (game.status !== "THEME_SELECTION" || payload.round !== game.currentRound ||
        !Array.isArray(payload.previous) || payload.previous.length !== ids.length ||
        ids.some((id,i) => payload.previous[i] !== id) ||
        (payload.undo && (!ids.length || ids[ids.length-1] !== payload.themeId))) {
      socket.emit("game:state", getHostGameState(game));
      socket.emit("error", {code:"SELECT_FAILED",message:"Ход уже изменился. Проверьте выбранные темы."});
      return;
    }
    const next = payload.undo ? ids.slice(0,-1) : [...ids,payload.themeId];
    const result = await selectThemes(game, payload.hostToken, next);
    if (!result.ok) { socket.emit("error", {code:"SELECT_FAILED", message:result.error}); return; }
    broadcastGameState(game);
  });

  onGame("host:selectThemes", async (payload: { gameId: string; hostToken: string; themeIds: string[] }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await selectThemes(game, payload.hostToken, payload.themeIds);
    if (!result.ok) { socket.emit("error", { code: "SELECT_FAILED", message: result.error }); return; }
    broadcastGameState(game);
  });

  onGame("host:startRound", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await startRound(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "START_ROUND_FAILED", message: result.error }); return; }
    console.log(`[host] started round ${game.currentRound} in game ${game.id}`);
    broadcastGameState(game);
  });

  onGame("host:special", async (payload: import("./special").Decision & {gameId:string;hostToken:string})=>{
    const game=await store.getGame(payload.gameId);
    if(!game)return;
    const before=game.status;
    const result=await specialAction(game,payload.hostToken,payload);
    if(!result.ok){socket.emit("error",{code:"SPECIAL_ERROR",message:result.error});return;}
    if(before==="QUESTION_OPENED" && game.currentQuestionState?.buzzerDeadline) startBuzzerTimer(game.id,game.currentQuestionState.buzzerDeadline);
    broadcastGameState(game);
  });

  onGame("host:openQuestion", async (payload: { gameId: string; hostToken: string; questionId: string }) => {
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

  // Команды относятся к конкретному вложению. Не сохраняем воспроизведение
  // в игровой таймер и не отправляем команды на телефоны.
  for (const action of ["play", "pause"] as const) {
    onGame(action === "play" ? "host:playMedia" : "host:pauseMedia", async (payload: {
      gameId: string; hostToken: string; questionId: string; url: string;
    }) => {
      const game = await store.getGame(payload.gameId);
      if (!game || game.hostToken !== payload.hostToken) {
        socket.emit("error", {code:"UNAUTHORIZED", message:"Нет доступа к управлению табло"});
        return;
      }
      const q = getPublicGameState(game).currentQuestion;
      if (!q?.media || q.id !== payload.questionId || q.media.url !== payload.url ||
          q.media.type === "image" || game.status === "ANSWER_REVEALED") {
        socket.emit("error", {code:"MEDIA_CHANGED", message:"Медиафайл недоступен или вопрос изменился"});
        return;
      }
      const room = "display:" + game.id;
      if (!io.sockets.adapter.rooms.get(room)?.size) {
        socket.emit("error", {code:"NO_DISPLAY", message:"Откройте экран зрителей"});
        return;
      }
      io.to(room).emit("media:" + action, { gameId:game.id, questionId:q.id, url:q.media.url });
    });
  }

  socket.on("media:status", (data) => {
    if (typeof data?.gameId !== "string" || !socket.rooms.has("display:" + data.gameId) ||
        typeof data.questionId !== "string" || typeof data.url !== "string" ||
        !["playing","paused","blocked","ended","failed"].includes(data.status)) return;
    io.to("host:" + data.gameId).emit("media:status", {
      gameId:data.gameId, questionId:data.questionId, url:data.url, status:data.status, screen:socket.id,
    });
  });
  socket.on("disconnecting", () => {
    for (const room of socket.rooms) {
      if (room.startsWith("display:")) io.to("host:" + room.slice(8)).emit("media:left",socket.id);
    }
  });

  onGame("host:removeTeam", async (payload: { gameId: string; hostToken: string; teamId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await removeTeam(game, payload.hostToken, payload.teamId);
    if (!result.ok) { socket.emit("error", { code: "REMOVE_FAILED", message: result.error }); return; }
    console.log(`[host] removed team ${payload.teamId} from game ${game.id}`);
    broadcastGameState(game);
  });

  onGame("host:adjustScore", async (payload: { gameId: string; hostToken: string; teamId: string; delta: number }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await adjustScore(game, payload.hostToken, payload.teamId, payload.delta);
    if (!result.ok) { socket.emit("error", { code: "ADJUST_FAILED", message: result.error }); return; }
    console.log(`[host] adjusted score: team ${payload.teamId} ${payload.delta > 0 ? "+" : ""}${payload.delta}`);
    broadcastGameState(game);
  });

  for (const action of ["closeQuestion", "showAnswer", "finishQuestion"] as const) {
    onGame("host:" + action, async (payload: { gameId: string; hostToken: string; questionId: string; stage?:number }) => {
      const game = await store.getGame(payload.gameId);
      if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
      const result = await reviewQuestion(game, payload.hostToken, payload.questionId, action,payload.stage);
      if (!result.ok) { socket.emit("error", { code: "REVIEW_FAILED", message: result.error }); return; }
      clearBuzzerTimer(game.id);
      if(game.status==="BUZZER_OPEN" && game.currentQuestionState?.buzzerDeadline) startBuzzerTimer(game.id,game.currentQuestionState.buzzerDeadline);
      broadcastGameState(game);
    });
  }

  onGame("host:nextRound", async (payload: { gameId: string; hostToken: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await nextRound(game, payload.hostToken);
    if (!result.ok) { socket.emit("error", { code: "NEXT_ROUND_FAILED", message: result.error }); return; }
    console.log(`[host] started round ${game.currentRound} in game ${game.id}`);
    broadcastGameState(game);
  });

  onGame("host:markCorrect", async (payload: { gameId: string; hostToken: string; attemptId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await markCorrect(game, payload.hostToken, payload.attemptId);
    if (!result.ok) { socket.emit("error", { code: "MARK_FAILED", message: result.error }); return; }
    clearBuzzerTimer(game.id);
    console.log(`[host] marked CORRECT in game ${game.id}`);
    broadcastGameState(game);
  });

  onGame("host:markWrong", async (payload: { gameId: string; hostToken: string; attemptId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) { socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" }); return; }
    const result = await markWrong(game, payload.hostToken, payload.attemptId);
    if (!result.ok) { socket.emit("error", { code: "MARK_FAILED", message: result.error }); return; }
    if (game.status === "BUZZER_OPEN" && game.currentQuestionState?.buzzerDeadline) {
      startBuzzerTimer(game.id, game.currentQuestionState.buzzerDeadline);
    }
    console.log(`[host] marked WRONG in game ${game.id}, status → ${game.status}`);
    broadcastGameState(game);
  });

  // ── Общий экран ──────────────────────────────────────────────────────────

  onGame("display:join", async (payload: { gameId: string }) => {
    const game = await store.getGame(payload.gameId);
    if (!game) {
      socket.emit("error", { code: "GAME_NOT_FOUND", message: "Игра не найдена" });
      return;
    }
    socket.join([`game:${game.id}`, `display:${game.id}`]);
    console.log(`[display] joined game ${game.id}`);
    socket.emit("game:state", getPublicGameState(game));
  });

  // ── Игрок ────────────────────────────────────────────────────────────────

  socket.on("phone:ping",(ack)=>{if(typeof ack==="function")ack(Date.now())});
  onGame("phone:list",async ({gameId}:{gameId:string},_time,ack)=>{
    if(typeof ack!=="function")return;
    const game=await store.getGame(gameId);
    if(!game||game.status!=="LOBBY")return ack({error:game?"Игра уже началась":"Игра не найдена"});
    ack({teams:game.teams.filter(t=>t.roster).map(({id,name})=>({id,name}))});
  });

  let failures=0, retryAt=0;
  onGame("phone:enter",async(p:Enter,now,ack)=>{
    if(typeof ack!=="function")return;
    if(now<retryAt)return ack({error:"Повторите через минуту"});
    if(socketTeamMap.has(socket.id))return ack({error:"Устройство уже подключено"});
    const game=await store.getGame(p.gameId);
    if(!game)return ack({error:"Игра не найдена",gone:true});
    const result=await enter(game,p,socket.id,joinTeam);
    if(!result.team){
      if(p.code && ++failures>=5){retryAt=now+60000;failures=0}
      return ack(result);
    }
    const {team,member,previous}=result;
    if(previous&&previous!==socket.id){
      const old=io.sockets.sockets.get(previous);
      old?.emit("phone:replaced");
      old?.leave("game:"+game.id);
      socketTeamMap.delete(previous);
    }
    if(!socket.connected){await setTeamDisconnected(game,socket.id);broadcastGameState(game);return}
    socketTeamMap.set(socket.id,{gameId:game.id,teamId:team.id});
    socket.join("game:"+game.id);
    ack({teamId:team.id,id:member.id,captain:team.roster!.captain===member.id});
    broadcastGameState(game);
  });

  onGame("phone:lobby",async(p:{gameId:string;teamId:string;token:string;action:string;target?:string;ready?:boolean},_time,ack)=>{
    if(typeof ack!=="function")return;
    const game=await store.getGame(p.gameId);
    const team=game?.teams.find(t=>t.id===p.teamId);
    const m=team&&memberFor(team,socket.id,p.token);
    if(!game||game.status!=="LOBBY"||!team?.roster||!m)return ack(false);
    if(p.action==="test")return ack(true);
    if(p.action==="ready"&&typeof p.ready==="boolean")m.ready=p.ready;
    else if(p.action==="captain"&&team.roster.captain===m.id&&team.roster.members.some(x=>x.id===p.target&&x.socketId)){
      team.roster.captain=p.target!;
      syncTeam(team);
    }else return ack(false);
    await persistenceService.saveGame(game);
    ack(true);
    broadcastGameState(game);
  });

  onGame(
    "player:join",
    async (
      payload: { gameId: string; teamName: string; size?: number; existingTeamId?: string; joinToken?: string },
      _receivedAt: number,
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

      const result = await joinTeam(game, payload.teamName, socket.id, payload.size);
      if (!result.ok) { callback({ ok: false, error: result.error }); return; }
      socket.join(`game:${game.id}`);
      socketTeamMap.set(socket.id, { gameId: game.id, teamId: result.team.id });
      console.log(`[player] joined "${result.team.name}" in game ${game.id}`);
      callback({ ok: true, teamId: result.team.id, joinToken: result.team.joinToken });
      broadcastGameState(game);
    }
  );

  onGame(
    "player:buzz",
    async (payload: { gameId: string; teamId: string; joinToken: string; questionId?:string; deadline?:number }, receivedAt, ack) => {
      const game = await store.getGame(payload.gameId);
      if (!game) return;
      const team=game.teams.find(t=>t.id===payload.teamId);
      if(!team||!canPlay(team,socket.id,payload.joinToken)||
          (team.roster&&(payload.questionId!==game.currentQuestionState?.questionId||payload.deadline!==game.currentQuestionState?.buzzerDeadline))){
        socket.emit("error",{code:"BUZZ_REJECTED",message:"Сигнал недоступен"});return;
      }
      const result = await handleBuzz(game, payload.teamId, team.joinToken, receivedAt);
      if (!result.ok) {
        socket.emit("error", { code: "BUZZ_REJECTED", message: result.error });
        return;
      }
      clearBuzzerTimer(game.id);
      if(typeof ack==="function")ack(true);
      console.log(`[player] buzz accepted: team ${payload.teamId} in game ${game.id}`);
      broadcastGameState(game);
    }
  );

  // ── Отключение ───────────────────────────────────────────────────────────

  socket.on("disconnect", async () => {
    const info = socketTeamMap.get(socket.id);
    if (info) {
      socketTeamMap.delete(socket.id);
      await inGameOrder(info.gameId, async () => {
        const game = await store.getGame(info.gameId);
        if (game) {
          await setTeamDisconnected(game, socket.id);
          broadcastGameState(game);
          console.log(`[player] disconnected from game ${info.gameId}`);
        }
      }).catch((error) => console.error("[disconnect]", error));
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

async function startServer() {
  await gameRecoveryService.recoverGames();
  httpServer.listen(Number(PORT), () => {
    const address = httpServer.address();
    if (!address || typeof address === "string") throw new Error("Нет TCP-адреса сервера");
    console.log(`[server] Backend running on http://localhost:${address.port}`);
  });
}

startServer().catch(async (error) => {
  console.error("[recovery] Не удалось восстановить игры", error);
  for (const timer of questionTimers.values()) clearTimeout(timer);
  process.exitCode = 1;
  await prisma.$disconnect();
});
