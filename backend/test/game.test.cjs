const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { cpSync, readdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createInterface } = require("node:readline");
const { PrismaClient } = require("@prisma/client");
const { createRequire } = require("node:module");
const frontend = createRequire(join(__dirname, "../../frontend/package.json"));
const { io } = frontend("socket.io-client");

const backend = join(__dirname, "..");
const timeout = 5000;

async function start(dir, url) {
  const child = spawn(process.execPath, [join(backend, "dist/index.js")], {
    cwd: dir,
    env: { ...process.env, PORT: "0", GAME_DATABASE_URL: url },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const lines = createInterface({ input: child.stdout });
  const timer = setTimeout(() => child.kill(), 10000);
  try {
    for await (const line of lines) {
      const match = line.match(/Backend running on http:\/\/localhost:(\d+)/);
      if (match) return { child, origin: "http://127.0.0.1:" + match[1] };
    }
    throw new Error("Сервер не запустился");
  } finally {
    clearTimeout(timer);
    lines.close();
    child.stdout.resume();
  }
}

async function stop({ child }) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

function themes() {
  return Array.from({ length: 20 }, (_, i) => ({
    id: "t" + i,
    title: "Тема " + i,
    questions: Array.from({ length: 5 }, (_, j) => ({
      id: "q" + i + "-" + j,
      themeId: "t" + i,
      price: (j + 1) * 100,
      text: "Вопрос " + i + "-" + j,
      answer: "Ответ " + j,
      status: "AVAILABLE",
      type: "NORMAL",
    })),
  }));
}

test("Три раунда через HTTP и Socket.IO на отдельной SQLite", { timeout: 90000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "game-audit-"));
  const file = join(dir, "dev.db");
  const url = "file:" + file;
  const db = new PrismaClient({ datasourceUrl: url });
  const clients = [];
  let server;
  t.after(async () => {
    if (server) await stop(server);
    clients.forEach((s) => s.disconnect());
    await db.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });
  // Схема задаёт путь относительно своего файла. Копируем только схему и миграции.
  cpSync(join(backend, "prisma/schema.prisma"), join(dir, "schema.prisma"));
  cpSync(join(backend, "prisma/migrations"), join(dir, "migrations"), { recursive: true });
  writeFileSync(file, "");
  execFileSync(
    process.execPath,
    [require.resolve("prisma"), "migrate", "deploy", "--schema", join(dir, "schema.prisma")],
    { cwd: dir },
  );
  server = await start(dir, url);

  async function connect() {
    const socket = io(server.origin, { forceNew: true, reconnection: false });
    clients.push(socket);
    await once(socket, "connect", { signal: AbortSignal.timeout(timeout) });
    return socket;
  }
  async function request(path, options) {
    const response = await fetch(server.origin + path, { ...options, signal: AbortSignal.timeout(timeout) });
    assert.equal(response.status, 200, path);
    return response.json();
  }
  const state = (socket) =>
    once(socket, "game:state", { signal: AbortSignal.timeout(timeout) }).then(([s]) => s);
  let host = await connect();
  const hostState = state(host);
  const credentials = await host.timeout(timeout).emitWithAck("host:createGame", {});
  const { gameId } = credentials;
  const editor = "/api/games/" + gameId + "/editor";
  const allThemes = themes();
  assert.equal((await hostState).status, "LOBBY");
  assert.equal(await db.game.count(), 1);
  assert.equal((await request("/health")).status, "ok");
  const api = "/api/games/" + gameId;
  const headers = { Authorization: "Bearer " + credentials.hostToken };
  const media = api + "/questions/q0-0/media";
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("iVBORw0KGgo=", "base64")], { type: "image/png" }), "cover.png");
  const other = await connect();
  const foreign = await other.timeout(timeout).emitWithAck("host:createGame", {});
  const foreignHeaders = { Authorization: "Bearer " + foreign.hostToken };
  for (const [path, method, body] of [
    [editor, "GET"], [editor, "PUT", JSON.stringify({ allThemes })],
    [api + "/upload", "POST", form], [media, "PATCH", JSON.stringify({ mediaType: "image", mediaUrl: "/uploads/test.png" })],
    [api, "DELETE"],
  ]) {
    for (const [auth, status] of [[{}, 401], [foreignHeaders, 403]]) {
      const response = await fetch(server.origin + path, {
        method, body, headers: typeof body === "string" ? { ...auth, "Content-Type": "application/json" } : auth,
      });
      assert.equal(response.status, status, method + " " + path);
    }
  }
  assert.deepEqual(readdirSync(join(dir, "uploads")), []);
  assert.equal((await request(editor, { headers })).allThemes.length, 0);
  await request("/api/games/" + foreign.gameId, { method: "DELETE", headers: foreignHeaders });
  assert.equal(await db.game.count(), 1);
  await request(editor, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ allThemes }),
  });
  assert.equal((await request(editor, { headers })).allThemes.length, 20);
  const upload = await fetch(server.origin + api + "/upload", { method: "POST", headers, body: form });
  assert.equal(upload.status, 201);
  const attachment = await upload.json();
  await request(media, {
    method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(attachment),
  });
  assert.equal((await request(editor, { headers })).allThemes[0].questions[0].media.url, attachment.mediaUrl);

  let display = await connect();
  const waiting = state(display);
  display.emit("display:join", { gameId });
  assert.equal((await waiting).status, "LOBBY");
  let lobby;
  const players = [];
  for (const teamName of ["Альфа", "Бета"]) {
    const socket = await connect();
    const update = state(display);
    const joined = await socket.timeout(timeout).emitWithAck("player:join", { gameId, teamName });
    assert.ok(joined.ok);
    players.push({ socket, teamId: joined.teamId, joinToken: joined.joinToken });
    lobby = await update;
    assert.equal(lobby.teams.length, players.length);
  }
  let attemptId;
  function checkPublic(snapshot) {
    assert.ok(!("answer" in (snapshot.currentQuestion ?? {})));
    assert.ok(!("attemptId" in (snapshot.currentQuestion ?? {})));
  }
  async function act(event, expected, data = {}, player, repeat = false) {
    const hostUpdate = state(host);
    const playerUpdate = state(players[0].socket);
    const rejection = repeat && once(host, "error", { signal: AbortSignal.timeout(timeout) });
    const wait = state(display);
    if (player) {
      player.socket.emit("player:buzz", { gameId, teamId: player.teamId, joinToken: player.joinToken });
    } else {
      const payload = { ...credentials, ...data, attemptId };
      host.emit("host:" + event, payload);
      if (repeat) host.emit("host:" + event, payload);
    }
    const result = await wait;
    const privateState = await hostUpdate;
    checkPublic(result);
    checkPublic(await playerUpdate);
    if (rejection) assert.equal((await rejection)[0].code, "MARK_FAILED");
    assert.equal(result.status, expected, event);
    assert.equal(privateState.status, expected);
    if (expected === "BUZZER_OPEN") assert.ok(privateState.currentQuestion.answer);
    attemptId = privateState.currentQuestion?.attemptId;
    if (expected === "PLAYER_ANSWERING") {
      assert.ok(attemptId);
      const { buzzerStartedAt, buzzedAt, deadline } = result.currentQuestion;
      assert.ok(buzzerStartedAt <= buzzedAt && buzzedAt <= deadline);
    }
    return result;
  }

  async function restart(before, { expire = false } = {}) {
    const eventCount = await db.scoreEvent.count();
    await stop(server);
    if (expire) {
      // Имитируем истечение срока во время простоя без ожидания реального таймера.
      const row = await db.game.findUniqueOrThrow({ where: { id: gameId } });
      const question = JSON.parse(row.currentQuestionStateJson);
      assert.equal(question.buzzerDeadline, before.currentQuestion.deadline);
      question.buzzerDeadline = Date.now() - 1000;
      await db.game.update({
        where: { id: gameId },
        data: { currentQuestionStateJson: JSON.stringify(question) },
      });
    }
    server = await start(dir, url);
    host = await connect();
    display = await connect();
    const hostReady = state(host);
    host.emit("host:joinGame", credentials);
    const restored = await hostReady;
    const displayReady = state(display);
    display.emit("display:join", { gameId });
    const scores = (game) => Object.fromEntries(game.teams.map((team) => [team.id, team.score]));
    const publicState = await displayReady;
    checkPublic(publicState);
    if (before.status === "PLAYER_ANSWERING") assert.equal(restored.currentQuestion.attemptId, attemptId);
    for (const snapshot of [restored, publicState]) {
      assert.equal(snapshot.status, expire ? "ROUND_BOARD" : before.status);
      assert.equal(snapshot.currentRound, before.currentRound);
      assert.deepEqual(scores(snapshot), scores(before));
      assert.ok(snapshot.teams.every((team) => !team.connected));
      if (expire) {
        const questions = snapshot.currentRoundThemes.flatMap((theme) => theme.questions);
        assert.equal(questions.find((q) => q.id === before.currentQuestion.id)?.status, "BURNED");
        assert.ok(!snapshot.currentQuestion);
      } else {
        for (const key of ["id", "deadline", "buzzerStartedAt", "buzzedAt", "answeringTeamId", "excludedTeamIds"]) {
          assert.deepEqual(snapshot.currentQuestion?.[key], before.currentQuestion?.[key], key);
        }
      }
    }
    assert.equal(await db.scoreEvent.count(), eventCount);
    for (const player of players) {
      player.socket = await connect();
      const updates = Promise.all([state(display), state(host), state(players[0].socket)]);
      const joined = await player.socket.timeout(timeout).emitWithAck("player:join", {
        gameId,
        existingTeamId: player.teamId,
        joinToken: player.joinToken,
      });
      assert.equal(joined.teamId, player.teamId);
      const [screen, panel, phone] = await updates;
      checkPublic(phone);
      for (const snapshot of [screen, panel, phone]) {
        assert.ok(snapshot.teams.find((t) => t.id === player.teamId).connected);
      }
    }
  }

  await restart(lobby);
  let selection = await act("startGame", "THEME_SELECTION");
  for (let round = 1; round <= 3; round++) {
    assert.equal(selection.availableThemes.length, 20 - 5 * (round - 1));
    const selected = allThemes.slice((round - 1) * 5, round * 5);
    await act("selectThemes", "THEME_SELECTION", { themeIds: selected.map((t) => t.id) });
    const board = await act("startRound", "ROUND_BOARD");
    assert.equal(board.currentRound, round);
    assert.equal(board.currentRoundThemes.length, 5);
    const questions = selected.flatMap((t) => t.questions);
    for (const [index, q] of questions.entries()) {
      const last = round === 3 && index === 24;
      // Укорачиваем ожидание только для последней ячейки в тестовой базе.
      if (last) await db.game.update({ where: { id: gameId }, data: { questionTimeLimitSeconds: 1 } });
      const opened = await act("openQuestion", "BUZZER_OPEN", { questionId: q.id });
      assert.equal(opened.currentQuestion.text, q.text);
      const next = index < 24 ? "ROUND_BOARD" : round === 3 ? "GAME_OVER" : "ROUND_BREAK";
      if (round === 1 && index === 1) {
        const snapshots = Promise.all([display, host, ...players.map(p => p.socket)].map(state));
        const controller = new AbortController();
        const rejected = Promise.race(players.map(async (player) => {
          const [error] = await once(player.socket, "error", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)]),
          });
          assert.equal(error.code, "BUZZ_REJECTED");
          return player.teamId;
        }));
        for (const { socket, teamId, joinToken } of players) {
          socket.emit("player:buzz", { gameId, teamId, joinToken });
        }
        const [loser, states] = await Promise.all([rejected, snapshots]);
        controller.abort();
        const winner = players.find(p => p.teamId !== loser).teamId;
        for (const snapshot of states) {
          assert.equal(snapshot.status, "PLAYER_ANSWERING");
          assert.equal(snapshot.currentQuestion.answeringTeamId, winner);
        }
        const row = await db.game.findUniqueOrThrow({ where: { id: gameId } });
        const attempts = JSON.parse(row.currentQuestionStateJson).attempts;
        assert.deepEqual(attempts.map(a => a.teamId), [winner]);
      }
      if (round === 2 && index === 0) await restart(opened);
      if (round === 2 && index === 1) {
        await restart(opened, { expire: true });
        continue;
      }
      if (last) {
        const expired = await state(display);
        assert.equal(expired.status, "GAME_OVER");
        assert.equal(expired.currentRoundThemes.at(-1).questions.at(-1).status, "BURNED");
      } else if (round === 3 && index === 2) {
        // Команды меняются ролями на вопросе за 300 очков.
        await act("buzz", "PLAYER_ANSWERING", {}, players[1]);
        await act("markWrong", "BUZZER_OPEN");
        await act("buzz", "PLAYER_ANSWERING", {}, players[0]);
        const tie = await act("markCorrect", next);
        assert.deepEqual(
          tie.teams.map((t) => t.score),
          [0, 0],
        );
      } else if (index === 0) {
        const first = await act("buzz", "PLAYER_ANSWERING", {}, players[0]);
        assert.equal(first.currentQuestion.answeringTeamId, players[0].teamId);
        const staleAttempt = attemptId;
        const retry = await act("markWrong", "BUZZER_OPEN", {}, null, true);
        assert.deepEqual(retry.currentQuestion.excludedTeamIds, [players[0].teamId]);
        const answering = await act("buzz", "PLAYER_ANSWERING", {}, players[1]);
        if (round === 2) {
          assert.equal(answering.currentQuestion.answeringTeamId, players[1].teamId);
          assert.deepEqual(answering.currentQuestion.excludedTeamIds, [players[0].teamId]);
          await restart(answering);
        }
        assert.notEqual(staleAttempt, attemptId);
        for (const invalid of [{ attemptId: staleAttempt }, {}, { attemptId, hostToken: foreign.hostToken }]) {
          const denied = once(host, "error", { signal: AbortSignal.timeout(timeout) });
          host.emit("host:markCorrect", { ...credentials, ...invalid });
          assert.equal((await denied)[0].code, "MARK_FAILED");
        }
        const result = await act("markCorrect", next, {}, null, true);
        assert.equal(result.teams.find((t) => t.id === players[0].teamId).score, -100 * round);
        assert.equal(result.teams.find((t) => t.id === players[1].teamId).score, 100 * round);
      } else {
        await act("closeQuestion", next);
      }
    }
    if (round < 3) selection = await act("nextRound", "THEME_SELECTION");
  }
  assert.equal(await db.scoreEvent.count(), 8);
  assert.equal((await request("/api/games"))[0].isFinished, true);
  await stop(server);
  server = await start(dir, url);
  const viewer = await connect();
  const final = state(viewer);
  viewer.emit("display:join", { gameId });
  const saved = await final;
  assert.equal(saved.status, "GAME_OVER");
  assert.deepEqual(
    saved.teams.map((t) => t.score),
    [0, 0],
  );
  assert.equal(saved.availableThemes.length, 5);
  assert.equal(await db.scoreEvent.count(), 8);
});

test("Восстановление запускает один таймер только для открытого вопроса с остатком времени", async (t) => {
  const { GameRecoveryService } = require("../dist/services/GameRecoveryService");
  const now = 1700000000000;
  t.mock.method(Date, "now", () => now);
  const games = [
    ["waiting", "LOBBY"],
    ["active", "BUZZER_OPEN", now + 5000],
    ["answer", "PLAYER_ANSWERING", now + 5000],
    ["expired", "BUZZER_OPEN", now - 1],
    ["boundary", "BUZZER_OPEN", now],
    ["final", "GAME_OVER"],
  ].map(([id, status, buzzerDeadline]) => ({
    id, status, teams: [],
    currentQuestionState: buzzerDeadline ? { buzzerDeadline } : undefined,
  }));
  const timers = [];
  const burned = [];
  const saved = [];
  const service = new GameRecoveryService(
    { getAllGames: async () => games },
    { saveGame: async (game) => saved.push(game.id) },
    (id, deadline) => timers.push([id, deadline]),
    async (game) => burned.push(game.id),
  );
  await service.recoverGames();
  assert.deepEqual(timers, [["active", now + 5000]]);
  assert.deepEqual(burned.sort(), ["boundary", "expired"]);
  assert.ok(!saved.includes("final"));
});
