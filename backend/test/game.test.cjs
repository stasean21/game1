const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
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

  async function connect(session) {
    const socket = io(server.origin, { extraHeaders: session ? {Cookie:session} : {}, forceNew: true, reconnection: false });
    clients.push(socket);
    await once(socket, "connect", { signal: AbortSignal.timeout(timeout) });
    return socket;
  }
  async function request(path, options) {
    const response = await fetch(server.origin + path, { ...options, headers: { Cookie, ...options?.headers }, signal: AbortSignal.timeout(timeout) });
    assert.equal(response.status, 200, path);
    return response.json();
  }
  const state = (socket) =>
    once(socket, "game:state", { signal: AbortSignal.timeout(timeout) }).then(([s]) => s);
  async function register(email,mode="register") {
    const response=await fetch(server.origin+"/api/account/"+mode,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({name:"Организатор",email,password:"example-only-123"})
    });
    assert.equal(response.status,200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const guest=await connect();
  assert.ok((await guest.timeout(timeout).emitWithAck("host:createGame",{})).error);
  const Cookie=await register("first@example.org");
  await t.test("Один пульт на команду, проба кнопки и повторный вход",async()=>{
    const h=await connect(Cookie), a=await connect(), b=await connect(), spectator=await connect();
    const credentials=await h.timeout(timeout).emitWithAck("host:createGame",{title:"Телефоны",allThemes:themes()});
    const {gameId}=credentials;
    const enter=(s,details)=>s.timeout(timeout).emitWithAck("phone:enter",{gameId,...details});
    const receive=s=>once(s,"phone:state",{signal:AbortSignal.timeout(timeout)}).then(([data])=>data);
    const profile={teamName:"Ш".repeat(25),size:4,token:"a".repeat(48),color:"#076bef",avatar:"★"};
    const owner=receive(a);
    const first=await enter(a,profile);
    const {teamId}=first;
    assert.equal((await owner).code,undefined);
    const screen=state(spectator);
    spectator.emit("display:join",{gameId});
    const snapshot=await screen;
    assert.equal(snapshot.lobbyMembers,undefined);
    assert.ok(!JSON.stringify(snapshot).includes(profile.token));
    assert.equal(snapshot.teams[0].size,4);
    assert.equal(snapshot.teams[0].name,profile.teamName);
    const details={...profile,teamId,token:"b".repeat(48)};
    assert.ok((await enter(b,details)).error);
    assert.ok((await enter(b,{...profile,token:details.token})).error);
    const action=(s,token,action,extra={})=>s.timeout(timeout).emitWithAck("phone:lobby",{gameId,teamId,token,action,...extra});
    assert.ok(await action(a,profile.token,"test"));
    assert.equal(await db.scoreEvent.count({where:{gameId}}),0);
    const lobby=state(h);
    assert.ok(await action(a,profile.token,"ready",{ready:true}));
    const view=await lobby;
    assert.equal(view.lobbyMembers[teamId][0].ready,true);
    assert.ok(!JSON.stringify(view).includes(profile.token));
    assert.equal(await action(a,profile.token,"captain",{target:first.id}),false);
    const replacement=await connect();
    const privateState=receive(replacement);
    assert.equal((await enter(replacement,{token:profile.token})).id,first.id);
    const restored=await privateState;
    assert.equal(restored.members.length,1);
    assert.ok(restored.captain);
    assert.equal(await action(a,profile.token,"test"),false);
    const act=async(event,data={})=>{
      const update=state(h);
      h.emit("host:"+event,{...credentials,...data});
      return update;
    };
    await act("startGame");
    await act("selectThemes",{themeIds:["t0","t1","t2","t3","t4"]});
    await act("startRound");
    const opened=await act("openQuestion",{themeId:"t0",questionId:"q0-0"});
    const payload={gameId,teamId,questionId:"q0-0",deadline:opened.currentQuestion.deadline,joinToken:profile.token};
    const reject=once(replacement,"error",{signal:AbortSignal.timeout(timeout)});
    replacement.emit("player:buzz",{...payload,deadline:payload.deadline-1});
    assert.equal((await reject)[0].code,"BUZZ_REJECTED");
    const accepted=state(h);
    const duplicate=once(replacement,"error",{signal:AbortSignal.timeout(timeout)});
    replacement.emit("player:buzz",payload);
    replacement.emit("player:buzz",payload);
    assert.equal((await accepted).currentQuestion.answeringTeamId,teamId);
    assert.equal((await duplicate)[0].code,"BUZZ_REJECTED");
    const row=await db.game.findUniqueOrThrow({where:{id:gameId}});
    assert.equal(JSON.parse(row.currentQuestionStateJson).attempts.length,1);
    await request("/api/games/"+gameId,{method:"DELETE",headers:{Authorization:"Bearer "+credentials.hostToken}});
    for(const s of [h,a,b,replacement,spectator])s.disconnect();
  });
  let host = await connect(Cookie);
  const hostState = state(host);
  const credentials = await host.timeout(timeout).emitWithAck("host:createGame", {title:"Вечер пятницы"});
  const { gameId } = credentials;
  const editor = "/api/games/" + gameId + "/editor";
  const allThemes = themes();
  assert.equal((await hostState).status, "LOBBY");
  assert.equal(await db.game.count(), 1);
  assert.equal((await request("/health")).status, "ok");
  assert.deepEqual(await request("/ready"), { status: "ready" });
  const api = "/api/games/" + gameId;
  const headers = { Cookie, Authorization: "Bearer " + credentials.hostToken };
  const second=await register("second@example.org");
  const stolen={...headers,Cookie:second};
  assert.deepEqual(await request("/api/games",{headers:stolen}),[]);
  assert.deepEqual(await request("/api/analytics",{headers:stolen}),[]);
  assert.equal((await fetch(server.origin+editor,{headers:stolen})).status,403);
  const outsider=await connect(second);
  const denied=once(outsider,"error",{signal:AbortSignal.timeout(timeout)});
  outsider.emit("host:joinGame",credentials);
  assert.equal((await denied)[0].code,"UNAUTHORIZED");
  await request("/api/account/logout",{method:"POST",headers:stolen});
  assert.equal((await fetch(server.origin+"/api/account",{headers:stolen})).status,401);
  await register("second@example.org","login");
  const media = api + "/questions/q0-0/media";
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("iVBORw0KGgo=", "base64")], { type: "image/png" }), "cover.png");
  const other = await connect(Cookie);
  const foreign = await other.timeout(timeout).emitWithAck("host:createGame", {});
  const foreignHeaders = { Cookie, Authorization: "Bearer " + foreign.hostToken };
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
  await db.game.update({where:{id:foreign.gameId},data:{ownerId:null}});
  const claim=server.origin+"/api/games/"+foreign.gameId+"/claim";
  assert.equal((await fetch(claim,{method:"POST",headers})).status,403);
  assert.equal((await fetch(claim,{method:"POST",headers:foreignHeaders})).status,204);
  assert.equal((await fetch(claim,{method:"POST",headers:foreignHeaders})).status,403);
  await request("/api/games/" + foreign.gameId, { method: "DELETE", headers: foreignHeaders });
  assert.equal(await db.game.count(), 1);
  await request(editor, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ allThemes }),
  });
  assert.equal((await request(editor, { headers })).allThemes.length, 20);
  const beforeMedia = (await request(editor, { headers })).revision;
  assert.ok(beforeMedia);
  const upload = await fetch(server.origin + api + "/upload", { method: "POST", headers, body: form });
  assert.equal(upload.status, 201);
  const attachment = await upload.json();
  await request(media, {
    method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(attachment),
  });
  assert.equal((await request(editor, { headers })).allThemes[0].questions[0].media.url, attachment.mediaUrl);

  const revision = (await request(editor, { headers })).revision;
  assert.notEqual(revision, beforeMedia);
  const save = (data) => fetch(server.origin + editor, {
    method: "PUT", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.equal((await save({ allThemes, revision: beforeMedia })).status, 409);
  assert.equal((await save({ allThemes: [null], revision })).status, 400);
  assert.equal((await request(editor, { headers })).revision, revision);
  let display = await connect();
  const waiting = state(display);
  display.emit("display:join", { gameId });
  assert.equal((await waiting).status, "LOBBY");
  const invalidTeam = await connect();
  for (const teamName of ["", "  ", 42, "А".repeat(26)]) {
    const response = await invalidTeam.timeout(timeout).emitWithAck("player:join", { gameId, teamName, size:3 });
    assert.equal(response.ok, false);
    assert.ok(response.error);
  }
  let lobby;
  const players = [];
  for (const teamName of ["Альфа", "Бета"]) {
    const socket = await connect();
    const update = state(display);
    const joined = await socket.timeout(timeout).emitWithAck("player:join", { gameId, teamName, size:3 });
    assert.ok(joined.ok);
    players.push({ socket, teamId: joined.teamId, joinToken: joined.joinToken });
    lobby = await update;
    assert.equal(lobby.teams.length, players.length);
  }
  let attemptId;
  function checkPublic(snapshot) {
    if (snapshot.status === "ANSWER_REVEALED") assert.ok(snapshot.currentQuestion.answer);
    else assert.ok(!("answer" in (snapshot.currentQuestion ?? {})));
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
    const phone = await playerUpdate;
    checkPublic(phone);
    for(const snapshot of [privateState,phone]){
      assert.equal(snapshot.turnTeamId,result.turnTeamId);
      assert.deepEqual(snapshot.standings,result.standings);
    }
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
    host = await connect(Cookie);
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
      assert.equal(snapshot.status, expire ? "ANSWER_RESULT" : before.status);
      assert.equal(snapshot.currentRound, before.currentRound);
      assert.equal(snapshot.turnTeamId,before.turnTeamId);
      assert.deepEqual(snapshot.standings,before.standings);
      assert.deepEqual(scores(snapshot), scores(before));
      assert.ok(snapshot.teams.every((team) => !team.connected));
      if (expire) {
        const questions = snapshot.currentRoundThemes.flatMap((theme) => theme.questions);
        assert.equal(questions.find((q) => q.id === before.currentQuestion.id)?.status, "BURNED");
        assert.equal(snapshot.currentQuestion.outcome, "timeout");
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
  async function rejectedCommand(event, payload, expected) {
    const rejection = once(host, "error", { signal: AbortSignal.timeout(timeout) });
    host.emit("host:" + event, { ...credentials, ...payload });
    assert.equal((await rejection)[0].code, expected);
  }
  await rejectedCommand("startGame", { revision: beforeMedia }, "START_FAILED");
  // Проверка запуска выполняется и для сохранённых ранее черновиков.
  const full = (await request(editor, { headers })).allThemes;
  assert.equal((await request(editor, { headers })).title, "Вечер пятницы");
  const unfinished = structuredClone(full);
  unfinished[2].title = "";
  unfinished[0].questions[0].answer = "";
  const partial = { title:"Зимняя игра", allThemes:unfinished, revision };
  assert.equal((await save(partial)).status,400);
  assert.equal((await save({...partial,draft:true,title:"  "})).status,400);
  const updated = await save({...partial,draft:true});
  assert.equal(updated.status,200);
  const stored = await request(editor, { headers });
  assert.equal(stored.title, "Зимняя игра");
  assert.equal(stored.allThemes[0].questions[0].answer, "");
  assert.equal(stored.allThemes[0].questions[0].media.url, attachment.mediaUrl);
  await rejectedCommand("startGame", { revision:stored.revision }, "START_FAILED");
  const renamed = await save({...partial,draft:true,title:"Вечер пятницы",revision:stored.revision});
  assert.equal(renamed.status,200);
  const renamedRevision = (await renamed.json()).revision;
  assert.notEqual(stored.revision,renamedRevision);
  assert.equal((await save({...partial,draft:true,revision:stored.revision})).status,409);
  const draft = await save({ revision:renamedRevision, allThemes: full.slice(0, 14) });
  assert.equal(draft.status, 200);
  const draftRevision = (await draft.json()).revision;
  await rejectedCommand("startGame", { revision: draftRevision }, "START_FAILED");
  const restored = await save({ revision: draftRevision, allThemes: full });
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).revision, revision);
  assert.equal((await request("/api/games"))[0].status, "LOBBY");
  const previewEvent=once(display,"display:preview",{signal:AbortSignal.timeout(timeout)});
  const previewMessage=await host.timeout(timeout).emitWithAck("host:preview",{
    ...credentials,revision,questionId:full[0].questions[0].id
  });
  assert.match(previewMessage,/20 секунд/);
  const [preview]=await previewEvent;
  assert.equal(preview.text,full[0].questions[0].text);
  assert.equal(preview.answer,undefined);
  assert.deepEqual(Object.keys(preview).filter(key=>!["gameId","title","text","image"].includes(key)),[]);
  const broken=structuredClone(full);
  broken[0].questions[0].media.url="/uploads/missing-test.png";
  const missing=await save({revision,allThemes:broken});
  assert.equal(missing.status,200);
  const missingRev=(await missing.json()).revision;
  await rejectedCommand("startGame",{revision:missingRev},"START_FAILED");
  assert.equal((await save({revision:missingRev,allThemes:full})).status,200);
  let selection = await act("startGame", "THEME_SELECTION", { revision });
  await rejectedCommand("selectThemes", { themeIds: Array(5).fill("t0") }, "SELECT_FAILED");
  await rejectedCommand("selectThemes", { themeIds: null }, "SELECT_FAILED");
  await rejectedCommand("startRound", {}, "START_ROUND_FAILED");
  for (let round = 1; round <= 3; round++) {
    assert.equal(selection.availableThemes.length, 20 - 5 * (round - 1));
    const selected = allThemes.slice((round - 1) * 5, round * 5);
    const previous=[];
    const starter=selection.turnTeamId;
    assert.ok(players.some(p=>p.teamId===starter));
    for (const {id} of selected) {
      const command={round,themeId:id,previous:[...previous],undo:false};
      let picked=await act("pickTheme","THEME_SELECTION",command);
      if(!previous.length){
        assert.notEqual(picked.turnTeamId,starter);
        await rejectedCommand("pickTheme",command,"SELECT_FAILED");
        if(round===1)await restart(picked);
        const undone=await act("pickTheme","THEME_SELECTION",{...command,previous:[id],undo:true});
        assert.equal(undone.turnTeamId,starter);
        picked=await act("pickTheme","THEME_SELECTION",command);
      }
      previous.push(id);
      assert.deepEqual(picked.currentRoundThemes.map(t=>t.id),previous);
      if(previous.length===5)assert.equal(picked.turnTeamId,undefined);
    }
    const board = await act("startRound", "ROUND_BOARD");
    assert.equal(board.currentRound, round);
    assert.equal(board.turnTeamId,undefined);
    assert.equal(board.currentRoundThemes.length, 5);
    const questions = selected.flatMap((t) => t.questions);
    for (const [index, q] of questions.entries()) {
      const last = round === 3 && index === 24;
      // Укорачиваем ожидание только для последней ячейки в тестовой базе.
      if (last) await db.game.update({ where: { id: gameId }, data: { questionTimeLimitSeconds: 1 } });
      const opened = await act("openQuestion", "BUZZER_OPEN", { questionId: q.id });
      assert.equal(opened.currentQuestion.text, q.text);
      const next = index < 24 ? "ROUND_BOARD" : round === 3 ? "GAME_OVER" : "ROUND_BREAK";
      if (round === 1 && index === 2) {
        const file = new FormData();
        file.append("file",new Blob(["media fixture"],{type:"audio/wav"}),"test.wav");
        const response = await fetch(server.origin+api+"/upload",{method:"POST",headers,body:file});
        assert.equal(response.status,201);
        const audio = await response.json();
        const patch = (id, body) => fetch(server.origin+api+"/questions/"+id+"/media",{
          method:"PATCH", headers:{...headers,"Content-Type":"application/json"},
          body:JSON.stringify({...body,live:true}),
        });
        assert.equal((await patch("q0-0",audio)).status,409);
        assert.equal((await patch(q.id,{...audio,mediaType:"video"})).status,400);
        const updates=Promise.all([display,host, ...players.map(p=>p.socket)].map(state));
        assert.equal((await patch(q.id,audio)).status,200);
        const [screen,privateState,...publicStates]=await updates;
        checkPublic(screen);
        publicStates.forEach(checkPublic);
        assert.equal(privateState.currentQuestion.answer,q.answer);
        for (const snapshot of [screen,privateState,...publicStates]) {
          assert.equal(snapshot.currentQuestion.media.url,audio.mediaUrl);
          assert.equal(snapshot.currentQuestion.deadline,opened.currentQuestion.deadline);
        }
        const target = {gameId,questionId:q.id,url:audio.mediaUrl};
        await rejectedCommand("playMedia",{...target,hostToken:foreign.hostToken},"UNAUTHORIZED");
        await rejectedCommand("pauseMedia",{...target,url:"/uploads/old.wav"},"MEDIA_CHANGED");
        let leaked=false;
        players[0].socket.once("media:play",()=>{leaked=true});
        for (const [command,status] of [["play","playing"],["pause","paused"]]) {
          const message=once(display,"media:"+command,{signal:AbortSignal.timeout(timeout)});
          host.emit("host:"+command+"Media",{...credentials,...target});
          assert.deepEqual((await message)[0],target);
          const feedback=once(host,"media:status",{signal:AbortSignal.timeout(timeout)});
          display.emit("media:status",{...target,status});
          assert.equal((await feedback)[0].status,status);
        }
        const replaced=Promise.all([display,host,...players.map(p=>p.socket)].map(state));
        assert.equal((await patch(q.id,attachment)).status,200);
        for(const s of await replaced)assert.equal(s.currentQuestion.media.type,"image");
        await rejectedCommand("playMedia",target,"MEDIA_CHANGED");
        assert.equal(leaked,false);
      }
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
        attemptId = attempts[0].id;
        await rejectedCommand("closeQuestion", {questionId:q.id}, "REVIEW_FAILED");
        await act("markWrong", "BUZZER_OPEN");
        await act("buzz", "PLAYER_ANSWERING", {}, players.find(p => p.teamId === loser));
        const missed = await act("markWrong", "ANSWER_RESULT");
        assert.equal(missed.currentQuestion.outcome, "missed");
        for (const {teamId} of players) await act("adjustScore", "ANSWER_RESULT", {teamId, delta:q.price});
      }
      if (round === 2 && index === 0) await restart(opened);
      if (round === 2 && index === 1) {
        await restart(opened, { expire: true });
      } else if (round === 1 && index === 1) {
        // Both teams have already answered.
      } else if (last) {
        const [expired] = await Promise.all([display, host, ...players.map(p => p.socket)].map(state));
        assert.equal(expired.status, "ANSWER_RESULT");
        assert.equal(expired.currentRoundThemes.at(-1).questions.at(-1).status, "BURNED");
      } else if (round === 3 && index === 2) {
        // Команды меняются ролями на вопросе за 300 очков.
        await act("buzz", "PLAYER_ANSWERING", {}, players[1]);
        await act("markWrong", "BUZZER_OPEN");
        await act("buzz", "PLAYER_ANSWERING", {}, players[0]);
        const tie = await act("markCorrect", "ANSWER_RESULT");
        assert.deepEqual(
          tie.teams.map((t) => t.score),
          [0, 0],
        );
      } else if (index === 0) {
        const first = await act("buzz", "PLAYER_ANSWERING", {}, players[0]);
        assert.equal(first.currentQuestion.answeringTeamId, players[0].teamId);
        const staleAttempt = attemptId;
        const retry = await act("markWrong", "BUZZER_OPEN", {}, null, true);
        assert.equal(retry.currentQuestion.questionTimeLimitSeconds, 30);
        assert.equal(retry.currentQuestion.deadline - retry.currentQuestion.buzzerStartedAt,
          first.currentQuestion.deadline - first.currentQuestion.buzzedAt);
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
        const result = await act("markCorrect", "ANSWER_RESULT", {}, null, true);
        assert.equal(result.teams.find((t) => t.id === players[0].teamId).score, -100 * round);
        assert.equal(result.teams.find((t) => t.id === players[1].teamId).score, 100 * round);
      } else {
        const skipped = await act("closeQuestion", "ANSWER_RESULT", {questionId:q.id});
        assert.equal(skipped.currentQuestion.outcome, "skip");
      }
      const ref = {questionId:q.id};
      if (index === 0) {
        await rejectedCommand("finishQuestion", ref, "REVIEW_FAILED");
        await rejectedCommand("showAnswer", {questionId:"wrong"}, "REVIEW_FAILED");
        await rejectedCommand("showAnswer", {...ref,hostToken:foreign.hostToken}, "REVIEW_FAILED");
      }
      const revealed = await act("showAnswer", "ANSWER_REVEALED", ref);
      assert.equal(revealed.currentQuestion.answer, q.answer);
      if (round === 1 && index === 0) {
        await restart(revealed);
        await rejectedCommand("showAnswer", ref, "REVIEW_FAILED");
      }
      const continued = await act("finishQuestion", next, ref);
      assert.equal(continued.currentQuestion, undefined);
      if (round===1 && index<2)assert.equal(continued.turnTeamId,players[1].teamId);
      if (next==="ROUND_BREAK") {
        assert.equal(continued.standings.length,2);
        if(round===1)await restart(continued);
      }
    }
    if (round < 3) selection = await act("nextRound", "THEME_SELECTION");
  }
  assert.equal(await db.scoreEvent.count(), 12);
  assert.equal((await request("/api/games"))[0].isFinished, true);
  await stop(server);
  server = await start(dir, url);
  const [report]=await request("/api/analytics");
  assert.equal(report.history.length,75);
  assert.equal(report.scoreEvents.length,12);
  assert.ok(report.scoreEvents.every(e=>e.round>=1&&e.round<=3));
  assert.ok(report.history.some(q=>q.outcome==="skip"));
  assert.ok(report.history.some(q=>q.outcome==="timeout"));
  for (const team of report.teams) {
    const score=report.scoreEvents.filter(e=>e.teamId===team.id).reduce((sum,e)=>sum+e.delta,0);
    assert.equal(team.score,score);
  }
  assert.ok(report.startedAt && report.finishedAt>=report.startedAt);
  assert.equal(report.teams[0].size,3);
  assert.ok(report.history.some(q=>q.attempts.some(a=>a.reactionMs>=0)));
  assert.equal(report.hostToken,undefined);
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
  await t.test("Личные пакеты, проверка версии и независимые партии", async () => {
    const another = await register("second@example.org", "login");
    async function send(path, method, data, status, cookie = Cookie) {
      const response = await fetch(server.origin + "/api/packs" + path, {
        method, headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result).slice(0,200));
      return result;
    }
    const topics = themes().slice(0,15).map(t => ({
      name:t.title,
      items:t.questions.map(({text,answer,price})=>({text,answer,price,type:"Обычный"}))
    }));
    topics[0].items[0].answer = "";
    await send("", "GET", undefined, 401, "");
    const pack = await send("", "POST", {title:"Квиз",topics},201);
    const path = "/" + pack.id;
    const launch = () => ({revision:pack.revision,title:"Вечер"});
    assert.equal((await send("", "GET", undefined,200,another)).packs.length,0);
    await send(path,"PUT",pack,404,another);
    await send(path+"/games","POST",launch(),404,another);
    await send(path+"/games","POST",launch(),400);
    const first = pack.topics[0].items[0];
    first.answer = "Париж";
    first.price = 150;
    await send(path,"PUT",pack,400);
    first.price = 200;
    await send(path,"PUT",pack,400);
    first.price = 600;
    first.type = "Суперблиц";
    const update = async () => {
      const saved = await send(path,"PUT",pack,200);
      await send(path,"PUT",pack,409);
      pack.revision = saved.revision;
    };
    await update();
    await send(path+"/games","POST",launch(),400);
    first.type = "Обычный";
    first.media = {type:"image",url:"/uploads/123_deadbeef.png"};
    await update();
    await send(path+"/games","POST",launch(),400);
    delete first.media;
    pack.favorite = true;
    await update();
    const a = await send(path+"/games","POST",launch(),201);
    first.answer = "Лондон";
    await update();
    const b = await send(path+"/games","POST",launch(),201);
    const list = (await send("", "GET",undefined,200)).packs;
    assert.equal(list[0].favorite,true);
    assert.equal(list[0].games.length,2);
    assert.equal(list[0].games[0].hostToken,undefined);
    assert.notEqual(a.id,b.id);
    const load = async ({id})=>{
      const g = await db.game.findUniqueOrThrow({where:{id},include:{teams:true,scoreEvents:true}});
      assert.equal(g.status,"LOBBY");
      assert.deepEqual(g.teams,[]);
      assert.deepEqual(g.scoreEvents,[]);
      assert.equal(g.historyJson,"[]");
      return JSON.parse(g.allThemesJson)[0].questions[0];
    };
    const [qa,qb]=await Promise.all([load(a),load(b)]);
    assert.notEqual(qa.id,qb.id);
    assert.equal(qa.answer,"Париж");
    assert.equal(qb.answer,"Лондон");
    assert.equal(qa.price,600);
    const classic = themes().map(t => ({
      name:t.title,
      items:t.questions.map(({text,answer,price})=>({text,answer,price,type:"Обычный"}))
    }));
    const payload={title:"Классика", topics:classic};
    await send("/preview","POST",{...payload,topics:classic.slice(0,19)},400);
    classic[19].items[4].price=600;
    await send("/preview","POST",payload,400);
    classic[19].items[4].price=500;
    const complete=await send("", "POST",payload,201);
    const launched=await send("/"+complete.id+"/games","POST",{title:"Игра",revision:complete.revision},201);
    const game=await db.game.findUniqueOrThrow({where:{id:launched.id}});
    assert.equal(JSON.parse(game.allThemesJson).length,20);
    assert.deepEqual(JSON.parse(game.roundPricesJson)[3],[300,600,900,1200,1500]);
  });
  assert.equal(await db.scoreEvent.count(), 12);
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

test("Ошибка восстановления не открывает игровой порт и завершает процесс с ошибкой", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "game-unready-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dbPath = join(dir, "empty.db");
  writeFileSync(dbPath, "");
  const result = spawnSync(process.execPath, [join(backend, "dist/index.js")], {
    cwd: dir, timeout: 10000, encoding: "utf8",
    env: { ...process.env, PORT: "0", GAME_DATABASE_URL: "file:" + dbPath },
  });
  assert.equal(result.status, 1, result.error?.message);
  assert.match(result.stderr, /Не удалось восстановить игры/);
  assert.doesNotMatch(result.stdout, /Backend running/);
});

const { validateEditorThemes, validateStart, validSelection } = require("../dist/gameValidation");
const { defaultSettings, handleBuzz, joinTeam, markWrong } = require("../dist/gameEngine");
const { persistenceService } = require("../dist/services/PersistenceService");

test("Редактор проверяет привязки, ID, текст, ответ, доступность и цены", () => {
  const [a, b] = themes();
  const q = a.questions[0];
  const check = changes => validateEditorThemes([{ ...a, questions: [{ ...q, ...changes }] }]);
  assert.equal(check({}), null);
  for (const invalid of [null, 0, -5, 1.5, "100", 2147483648]) assert.match(check({ price: invalid }), /целую цену/);
  for (const key of ["text", "answer", "id", "themeId", "status"]) assert.ok(check({ [key]: " " }), key);
  assert.match(validateEditorThemes([a, a]), /ID/);
  assert.match(validateEditorThemes([a, { ...b, questions: [{ ...q, themeId: b.id }] }]), /ID/);
  assert.match(validateEditorThemes([{ ...a, questions: [q, { ...q, id: "other" }] }]), /цена/);
  for (const invalid of [null, [null], [], [{ ...a, questions: [null] }]]) assert.ok(validateEditorThemes(invalid));
});

test("Черновики сохраняются, старт требует полного поля, темы нельзя выбирать дважды", () => {
  const allThemes = themes().slice(0, 15);
  const game = { settings: defaultSettings, allThemes, usedThemeIds: [] };
  const draft = allThemes.slice(0, 14);
  assert.equal(validateEditorThemes(draft), null);
  assert.match(validateStart({ ...game, allThemes: draft }), /не хватает 1/);
  assert.equal(validateStart(game), null);
  const expensive = structuredClone(game);
  expensive.allThemes[0].questions[0].price = 2147483647;
  assert.match(validateStart(expensive), /предел счёта/);
  allThemes[0].questions.pop();
  assert.match(validateStart(game), /вопросов: 5/);
  assert.ok(validSelection(game, ["t0", "t1"]));
  assert.ok(!validSelection(game, ["t0", "t0"]));
  game.usedThemeIds.push("t1");
  assert.ok(!validSelection(game, ["t1"]));
});

test("Имена команд ограничены 25 символами, эквивалентные имена совпадают", async (t) => {
  t.mock.method(persistenceService, "saveGame", async () => {});
  const game = { id: "game", status: "LOBBY", settings: defaultSettings, teams: [] };
  assert.ok((await joinTeam(game, "  Ёж  ", "a")).ok);
  assert.equal((await joinTeam(game, "Е\u0308Ж", "b")).ok, false);
  assert.equal((await joinTeam(game, "я".repeat(26), "c")).ok, false);
  assert.ok((await joinTeam(game, "я".repeat(25), "d")).ok);
  assert.ok((await joinTeam(game, "Третья", "e")).ok);
  assert.equal((await joinTeam(game, "Четвёртая", "f")).ok,false);
  assert.equal(game.teams.length,3);
});

test("Учитывается время получения сигнала сервером, интервал не включает дедлайн", async (t) => {
  const saved = t.mock.method(persistenceService, "saveGame", async () => {});
  t.mock.method(Date, "now", () => 5000);
  const game = {
    teams: [{ id: "a", joinToken: "token" }], status: "BUZZER_OPEN",
    currentQuestionState: {
      buzzerStartedAt: 1000, buzzerDeadline: 2000, attempts: [], excludedTeamIds: [], questionId: "q",
    },
  };
  for (const at of [999, 2000, 2001]) {
    assert.equal((await handleBuzz(game, "a", "token", at)).ok, false);
    assert.equal(game.status, "BUZZER_OPEN");
  }
  assert.equal(saved.mock.callCount(), 0);
  for (const at of [1000, 1999]) {
    const copy = structuredClone(game);
    assert.ok((await handleBuzz(copy, "a", "token", at)).ok);
    assert.equal(copy.currentQuestionState.attempts[0].buzzedAt, at);
  }
  assert.equal(saved.mock.callCount(), 2);
});

test("Общий таймер вопроса исключает время ответа и сохраняет миллисекунды после каждой ошибки", async (t) => {
  t.mock.method(persistenceService, "saveGame", async () => {});
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const game = {
    hostToken: "host", status: "BUZZER_OPEN", settings: defaultSettings,
    teams: ["a", "b", "c"].map(id => ({ id, joinToken: id, score: 0 })),
    allThemes: [{ questions: [{ id: "q", price: 100 }] }], scoreEvents: [],
    currentQuestionState: {
      buzzerStartedAt: now, buzzerDeadline: now + 30000, attempts: [], excludedTeamIds: [], questionId: "q",
    },
  };
  const qs = game.currentQuestionState;
  for (const [id, elapsed, remaining] of [["a", 5000, 25000], ["b", 7321, 17679]]) {
    now += elapsed;
    assert.ok((await handleBuzz(game, id, id)).ok);
    now += 60000;
    assert.ok((await markWrong(game, "host", qs.attempts.at(-1).id)).ok);
    assert.equal(game.status, "BUZZER_OPEN");
    assert.equal(qs.attempts.at(-1).reactionMs, elapsed);
    assert.equal(qs.buzzerStartedAt, now);
    assert.equal(qs.buzzerDeadline, now + remaining);
    assert.equal((await handleBuzz(game, id, id)).ok, false);
  }
  now += 17679;
  assert.equal((await handleBuzz(game, "c", "c")).ok, false);
});

test("Черновик разрешает пустой текст, но сохраняет проверку цен и связей", () => {
  const draft = themes().slice(0,15);
  const q = draft[0].questions[0];
  q.text = "";
  assert.equal(validateEditorThemes(draft, true), null);
  assert.match(validateStart({settings:defaultSettings,allThemes:draft}),/текст/);
  q.price = 200;
  assert.match(validateEditorThemes(draft,true),/цена/);
  q.price = 100;
  q.themeId = "other";
  assert.match(validateEditorThemes(draft,true),/привязка/);
});

const engine = require("../dist/gameEngine");
async function specialFixture(t, type) {
  t.mock.method(persistenceService, "saveGame", async () => {});
  const q = { type, id:"q", themeId:"t", price:100, status:"AVAILABLE", text:"Q1",answer:"A1",
    hint:"Hint",aliases:"Alt",explanation:"Why",text2:"Q2",answer2:"A2",text3:"Q3",answer3:"A3",
    media:{type:"image",url:"/uploads/1_12345678.png"} };
  const game = {id:"game", status:"ROUND_BOARD", currentRound:1, hostToken:"host",
    teams:["a","b","c"].map(id=>({id,name:id,score:500,joinToken:id})),
    settings:defaultSettings, scoreEvents:[], usedThemeIds:["t"], selectedThemeIdsByRound:{1:["t"]},
    allThemes:[{id:"t",title:"Test",questions:[q]}]};
  assert.ok((await engine.openQuestion(game,"host","q")).ok);
  return game;
}
const command = (g,cmd,teamId,amount,from,turn=g.currentQuestionState.turn??0) =>
  engine.specialAction(g,"host",{command:cmd,questionId:"q",teamId,amount,from,turn});
const publicQ = g=>engine.getPublicGameState(g).currentQuestion;
test("Аукцион скрывает вопрос, соблюдает шаг, пас и исключительное право ответа", async t=>{
  const g=await specialFixture(t,"AUCTION");
  assert.equal(publicQ(g).deadline,undefined);
  assert.equal(publicQ(g).media,undefined);
  assert.equal(publicQ(g).text,"Аукцион");
  assert.equal((await handleBuzz(g,"b","b")).ok,false);
  for (const price of [0,150,600]) assert.equal((await command(g,"bid","a",price)).ok,false);
  assert.ok((await command(g,"bid","a",200)).ok);
  assert.equal((await command(g,"bid","b",300,undefined,0)).ok,false);
  assert.equal((await command(g,"award")).ok,false);
  assert.ok((await command(g,"pass","c")).ok);
  assert.equal((await command(g,"bid","c",300)).ok,false);
  assert.ok((await command(g,"bid","b",400)).ok);
  assert.ok((await command(g,"pass","a")).ok);
  const resumed=JSON.parse(JSON.stringify(g));
  assert.ok((await command(resumed,"award")).ok);
  assert.equal(publicQ(resumed).price,400);
  assert.equal(publicQ(resumed).hint,undefined);
  assert.equal(publicQ(resumed).aliases,undefined);
  assert.equal(publicQ(resumed).explanation,undefined);
  assert.equal(engine.getHostGameState(resumed).currentQuestion.aliases,"Alt");
  assert.ok((await command(resumed,"hint")).ok);
  assert.equal(publicQ(resumed).hint,"Hint");
  assert.equal((await handleBuzz(resumed,"a","a")).ok,false);
  assert.ok((await handleBuzz(resumed,"b","b")).ok);
  const id=resumed.currentQuestionState.attempts[0].id;
  assert.ok((await markWrong(resumed,"host",id)).ok);
  assert.equal((await markWrong(resumed,"host",id)).ok,false);
  assert.equal(resumed.teams[1].score,100);
  assert.equal(resumed.status,"ANSWER_RESULT");
  assert.ok((await engine.reviewQuestion(resumed,"host","q","showAnswer")).ok);
  assert.equal(publicQ(resumed).explanation,"Why");
});
test("Кот в мешке можно передать только другой команде",async t=>{
  const g=await specialFixture(t,"BAG");
  assert.equal((await command(g,"transfer","a",undefined,"a")).ok,false);
  assert.ok((await command(g,"transfer","b",undefined,"a")).ok);
  assert.equal((await handleBuzz(g,"c","c")).ok,false);
  assert.ok((await handleBuzz(g,"b","b")).ok);
});
test("Ва-банк фиксирует ставку, при нуле и минусе действует номинал",async t=>{
  const base=await specialFixture(t,"BANK");
  for(const score of [500,0,-200]){
    const g=structuredClone(base);
    g.teams[0].score=score;
    assert.ok((await command(g,"risk","a")).ok);
    assert.ok((await handleBuzz(g,"a","a")).ok);
    const id=g.currentQuestionState.attempts[0].id;
    assert.ok((await engine.markCorrect(g,"host",id)).ok);
    assert.equal((await engine.markCorrect(g,"host",id)).ok,false);
    assert.equal(g.teams[0].score,score+(score>0?score:100));
  }
});
test("Блиц открывает три таймера с отдельными попытками и итогом",async t=>{
  const g=await specialFixture(t,"BLITZ");
  for(let stage=1;stage<=3;stage++){
    const q=publicQ(g);
    assert.equal(q.deadline-q.buzzerStartedAt,10000);
    assert.equal(q.text,"Q"+stage);
    assert.ok((await handleBuzz(g,"a","a")).ok);
    assert.ok((await engine.markCorrect(g,"host",g.currentQuestionState.attempts[0].id)).ok);
    assert.equal((await engine.reviewQuestion(g,"host","q","finishQuestion",stage)).ok,false);
    assert.ok((await engine.reviewQuestion(g,"host","q","showAnswer",stage)).ok);
    assert.equal(publicQ(g).answer,"A"+stage);
    if(stage===3)assert.equal(publicQ(g).totals[0].delta,300);
    assert.ok((await engine.reviewQuestion(g,"host","q","finishQuestion",stage)).ok);
    assert.equal((await engine.reviewQuestion(g,"host","q","closeQuestion",stage)).ok,false);
  }
  assert.equal(g.status,"ROUND_BREAK");
  assert.equal(g.history.length,3);
});
test("Тайм-аут списывает ставку один раз, пропуск не меняет счёт",async t=>{
  const g=await specialFixture(t,"BANK");
  assert.ok((await command(g,"risk","a")).ok);
  const skip=structuredClone(g);
  await engine.burnQuestion(g);
  await engine.burnQuestion(g);
  assert.equal(g.teams[0].score,0);
  assert.equal(g.scoreEvents.length,1);
  assert.equal(g.history.length,1);
  assert.equal(g.scoreEvents[0].reason,"STAKE_TIMEOUT");
  assert.ok((await engine.reviewQuestion(skip,"host","q","closeQuestion")).ok);
  assert.equal(skip.teams[0].score,500);
});

for(const packId of [undefined,"pack"])test("Классика · "+(packId?"из библиотеки":"с нуля")+" · любые пять тем из 20, цены определяются раундом, пять тем остаются", async t=>{
  t.mock.method(require("../dist/store").store, "createGame", async()=>{});
  t.mock.method(persistenceService, "saveGame", async()=>{});
  const g=await engine.createGame("Тест",themes(),"owner",packId);
  const key=g.hostToken;
  g.teams=[{id:"a",score:0,joinToken:"a"}];
  assert.ok((await engine.startGame(g,key)).ok);
  for(const round of [1,2,3]){
    const state=engine.getPublicGameState(g);
    assert.equal(state.currentRoundThemes.length,0);
    assert.equal(state.availableThemes.length,25-5*round);
    const ids=state.availableThemes.slice(-5).map(t=>t.id);
    assert.ok((await engine.selectThemes(g,key,ids)).ok);
    assert.ok((await engine.startRound(g,key)).ok);
    for(const theme of engine.getPublicGameState(g).currentRoundThemes){
      assert.deepEqual(theme.questions.map(q=>q.price),[1,2,3,4,5].map(i=>round*100*i));
      for(const q of theme.questions){
        assert.ok((await engine.openQuestion(g,key,q.id)).ok);
        assert.ok((await handleBuzz(g,"a","a")).ok);
        assert.ok((await engine.markCorrect(g,key,g.currentQuestionState.attempts[0].id)).ok);
        assert.ok((await engine.reviewQuestion(g,key,q.id,"showAnswer")).ok);
        assert.ok((await engine.reviewQuestion(g,key,q.id,"finishQuestion")).ok);
      }
    }
    if(round<3)assert.ok((await engine.nextRound(g,key)).ok);
  }
  assert.equal(g.teams[0].score,45000);
  assert.equal(engine.getPublicGameState(g).availableThemes.length,5);
  assert.equal(g.history.length,75);
});

test("Итоги учитывают ручные изменения и ничью, выбор вопроса сбрасывается между раундами",()=>{
  const {roundView,enterSelection}=require("../dist/rounds");
  const g={status:"ROUND_BREAK",currentRound:2,settings:defaultSettings,selectedThemeIdsByRound:{},
    teams:[{id:"a",score:400,joinedAt:1},{id:"b",score:100,joinedAt:3},{id:"c",score:100,joinedAt:2}],
    scoreEvents:[{teamId:"b",round:1,delta:200},{teamId:"b",round:2,delta:-100,reason:"MANUAL_ADJUSTMENT"}],
    history:[{round:2,outcome:"correct",attempts:[{result:"CORRECT",teamId:"a"}]},{round:2,outcome:"skip",attempts:[]}]};
  assert.deepEqual(roundView(g).standings,[{teamId:"a",rank:1,delta:0},{teamId:"c",rank:2,delta:0},{teamId:"b",rank:2,delta:-100}]);
  g.status="ROUND_BOARD";
  assert.equal(roundView(g).turnTeamId,"a");
  g.currentRound=3;
  enterSelection(g);
  assert.equal(roundView(g).turnTeamId,"c");
  g.status="ROUND_BOARD";
  assert.equal(roundView(g).turnTeamId,undefined);
});

const {prepareFinal,hostFinal,submitFinal,finalView}=require("../dist/final");
function finalFixture(){
 const game={id:"test",usedThemeIds:[],scoreEvents:[],teams:[2400,0,-1,1000].map((score,i)=>({id:String(i),score,joinedAt:i})),
 allThemes:Array.from({length:5},(_,i)=>({id:String(i),title:"Тема "+i,questions:Array.from({length:5},(_,j)=>({id:i+"-"+j,text:"Вопрос "+j,answer:"Эталон"}))}))};
 prepareFinal(game);
 const command=(action,id,version=game.final.version)=>hostFinal(game,{action,id,version});
 assert.deepEqual(finalView(game).teams.map(t=>t.id),["3","0"]);
 assert.ok(command("start"));
 for(let i=0;i<4;i++){
   assert.equal(finalView(game).turn,i%2?"0":"3");
   assert.ok(command("ban",String(i)));
   assert.equal(command("ban",String(i+1),game.final.version-1),false);
 }
 assert.equal(finalView(game).question,undefined);
 assert.ok(!command("open"));
 for(const amount of [0,-5,1001,1.5,"100",null])assert.ok(!submitFinal(game,"3","stake",amount));
 assert.ok(!submitFinal(game,"1","stake",1));
 assert.ok(submitFinal(game,"3","stake",1000));
 assert.ok(!submitFinal(game,"3","stake",500));
 assert.ok(submitFinal(game,"0","stake",1234));
 assert.ok(command("open"));
 const view=finalView(game);
 assert.equal(view.question,"Вопрос 4");
 assert.equal(view.solution,undefined);
 assert.ok(view.deadline-Date.now()>59000);
 return {game,command};
}

test("Финал скрывает ставки и ответы, фиксирует очередь и меняет счёт один раз",()=>{
 const {game,command}=finalFixture();
 for(const id of ["0","3"])assert.ok(submitFinal(game,id,"answer","Секрет "+id,Date.now()));
 assert.equal(finalView(game).phase,"closed");
 assert.ok(!JSON.stringify(finalView(game)).includes("Секрет"));
 assert.ok(!command("show"));
 assert.ok(command("key"));
 assert.equal(finalView(game).solution,"Эталон");
 assert.ok(command("show"));
 assert.deepEqual(finalView(game).shown,{id:"3",stake:1000,answer:"Секрет 3",correct:undefined});
 assert.ok(!JSON.stringify(finalView(game)).includes("1234"));
 assert.ok(!command("wrong","0"));
 assert.ok(command("wrong","3"));
 assert.ok(!command("wrong","3"));
 assert.equal(game.teams[3].score,0);
 assert.ok(command("show"));
 assert.ok(command("correct","0"));
 assert.equal(game.teams[0].score,3634);
 assert.equal(game.scoreEvents.length,2);
 assert.ok(!command("winner","1"));
 assert.ok(command("winner","0"));
 assert.equal(game.status,"GAME_OVER");
 assert.equal(finalView(game).winner,"0");
});

test("Финал после перезапуска закрывает просроченный приём без раскрытия ответа",async()=>{
 const {game,command}=finalFixture();
 assert.ok(!submitFinal(game,"3","answer","Поздно",game.final.deadline));
 game.final.deadline=Date.now()-1;
 const {GameRecoveryService}=require("../dist/services/GameRecoveryService");
 const service=new GameRecoveryService({getAllGames:async()=>[game]},{saveGame:async()=>{}},assert.fail,assert.fail);
 await service.recoverGames();
 assert.equal(finalView(game).phase,"closed");
 assert.equal(finalView(game).solution,undefined);
 assert.ok(command("key")&&command("show"));
 assert.equal(finalView(game).shown.answer,undefined);
});

test("Редактор сохраняет старые поля и отличает их от классической сетки",()=>{
  const {classicGrid,isClassic}=require("../dist/gameValidation");
  const field=themes();
  assert.ok(classicGrid(field));
  assert.ok(!classicGrid(field.slice(0,15)));
  assert.ok(!isClassic({allThemes:field,settings:defaultSettings}));
  field[19].questions[4].price=600;
  assert.ok(!classicGrid(field));
});
