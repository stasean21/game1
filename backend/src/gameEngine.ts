import {teamBadge,publicMembers,syncTeam,type Roster} from "./phone";
import {prepareFinal,finalView} from "./final";
import { enterSelection, roundView } from "./rounds";
import { decide, part, startClock, type Decision } from "./special";
import { modes } from "./gameValidation";
import { store } from "./store";
import { randomBytes } from "crypto";
import type { Game, GameSettings, PublicGameState, Team, Question } from "./types";
import { persistenceService } from "./services/PersistenceService";
import { classicGrid, isClassic, validateStart, validSelection } from "./gameValidation";

export const defaultSettings: GameSettings = {
  maxTeams: 3,
  roundsCount: 3,
  themesPerRound: 5,
  questionsPerTheme: 5,
  questionTimeLimitSeconds: 30,
  allowNegativeScores: true,
  roundPrices: {
    1: [100, 200, 300, 400, 500],
    2: [100, 200, 300, 400, 500],
    3: [100, 200, 300, 400, 500],
  },
};

// ── Генераторы ID ────────────────────────────────────────────────────────────

function generateGameId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  const bytes = randomBytes(6);
  for (let i = 0; i < 6; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

function generateToken(): string {
  return randomBytes(24).toString("hex");
}

function generateTeamId(): string {
  return randomBytes(4).toString("hex");
}

// ── Универсальный тип результата ─────────────────────────────────────────────

type Result = { ok: true } | { ok: false; error: string };

function ok(): { ok: true } {
  return { ok: true };
}
function err(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function verifyHost(game: Game, hostToken: string): { ok: false; error: string } | null {
  if (game.hostToken !== hostToken) return err("Нет доступа");
  return null;
}

// ── Команды ─────────────────────────────────────────────────────────────────

type JoinResult = { ok: true; team: Team } | { ok: false; error: string };

export async function joinTeam(game: Game, teamName: string, socketId: string, size?: number, roster?:Roster): Promise<JoinResult> {
  if (game.status !== "LOBBY") return err("Игра уже началась");
  if (game.teams.length >= game.settings.maxTeams) return err("Игра заполнена");
  if (typeof teamName !== "string") return err("Введите название команды");
  if (size !== undefined && (!Number.isInteger(size) || size < 1 || size > 2147483647)) return err("Укажите число участников");
  const name = teamName.trim().normalize("NFC");
  if (Array.from(name).length > 25) return err("Название команды не должно превышать 25 символов");
  if (!name) return err("Введите название команды");
  if (game.teams.some((t) => t.name.normalize("NFC").toLowerCase() === name.toLowerCase())) {
    return err("Команда с таким названием уже есть");
  }
  const now = Date.now();
  const team: Team = {
    id: generateTeamId(),
    gameId: game.id,
    name,
    score: 0,
    connected: true,
    joinToken: generateToken(),
    roster,
    socketId,
    size,
    joinedAt: now,
  };
  game.teams.push(team);
  game.updatedAt = now;
  await persistenceService.saveGame(game);
  return { ok: true, team };
}

export async function reconnectTeam(game: Game, teamId: string, joinToken: string, socketId: string): Promise<JoinResult> {
  const team = game.teams.find((t) => t.id === teamId);
  if (!team) return err("Команда не найдена");
  if (team.roster || team.joinToken !== joinToken) return err("Неверный joinToken");
  team.connected = true;
  team.socketId = socketId;
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return { ok: true, team };
}

export async function setTeamDisconnected(game: Game, socketId: string): Promise<boolean> {
  for(const t of game.teams){
    const player=t.roster?.members.find(m=>m.socketId===socketId);
    if(!player)continue;
    player.socketId=undefined;
    syncTeam(t);
    await persistenceService.saveGame(game);
    return true;
  }
  const team = game.teams.find((t) => t.socketId === socketId);
  if (!team) return false;
  team.connected = false;
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return true;
}

// ── Создание игры ────────────────────────────────────────────────────────────

export async function createGame(title: string, allThemes: Game["allThemes"], ownerId: string, packId?: string): Promise<Game> {
  const now = Date.now();
  const game: Game = {
    id: generateGameId(),
    ownerId,
    packId,
    history: [],
    hostToken: generateToken(),
    status: "LOBBY",
    currentRound: 1,
    teams: [],
    title,
    allThemes,
    selectedThemeIdsByRound: {},
    usedThemeIds: [],
    settings: classicGrid(allThemes) ? {
      ...defaultSettings,
      roundPrices: {
        1: [100, 200, 300, 400, 500],
        2: [200, 400, 600, 800, 1000],
        3: [300, 600, 900, 1200, 1500],
      },
    } : defaultSettings,
    scoreEvents: [],
    createdAt: now,
    updatedAt: now,
  };
  // При совпадении кода нельзя перезаписывать чужую игру.
  await store.createGame(game);
  return game;
}

// ── Игровой процесс ──────────────────────────────────────────────────────────

export async function startGame(game: Game, hostToken: string, revision?: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "LOBBY") return err("Игра уже запущена");
  if (game.teams.length === 0) return err("Нет ни одной команды");
  const invalid = validateStart(game, revision);
  if (invalid) return err(invalid);
  game.startedAt = Date.now();
  enterSelection(game);
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function selectThemes(game: Game, hostToken: string, themeIds: string[]): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "THEME_SELECTION") return err("Неверный статус игры");
  if (!validSelection(game, themeIds)) return err("Выбраны недопустимые или повторяющиеся темы");

  game.selectedThemeIdsByRound[game.currentRound] = themeIds;
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function startRound(game: Game, hostToken: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "THEME_SELECTION") return err("Неверный статус игры");
  const selected = game.selectedThemeIdsByRound[game.currentRound] ?? [];
  if (!validSelection(game, selected) || selected.length !== game.settings.themesPerRound) {
    return err(`Выберите ровно ${game.settings.themesPerRound} тем`);
  }
  if (isClassic(game)) {
    for (const theme of game.allThemes) {
      if (!selected.includes(theme.id)) continue;
      theme.questions.forEach((q,i) => { q.price = game.settings.roundPrices[game.currentRound][i]; });
    }
  }
  game.usedThemeIds.push(...selected);
  game.status = "ROUND_BOARD";
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

// Проверяет, завершены ли все вопросы текущего раунда
function isRoundComplete(game: Game): boolean {
  const ids = game.selectedThemeIdsByRound[game.currentRound] ?? [];
  return ids.every((themeId) => {
    const theme = game.allThemes.find((t) => t.id === themeId);
    return theme?.questions.every(
      (q) => q.status === "ANSWERED" || q.status === "BURNED"
    ) ?? false;
  });
}

function nextStatusAfterQuestion(game: Game): Game["status"] {
  if (!isRoundComplete(game)) return "ROUND_BOARD";
  return game.currentRound < game.settings.roundsCount ? "ROUND_BREAK" : "GAME_OVER";
}

export async function openQuestion(game: Game, hostToken: string, questionId: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "ROUND_BOARD") return err("Неверный статус игры");

  const currentRoundThemeIds = game.selectedThemeIdsByRound[game.currentRound] ?? [];
  let foundQuestion: Question | undefined;
  let foundThemeId: string | undefined;

  for (const themeId of currentRoundThemeIds) {
    const theme = game.allThemes.find((t) => t.id === themeId);
    const q = theme?.questions.find((q) => q.id === questionId);
    if (q) { foundQuestion = q; foundThemeId = themeId; break; }
  }

  if (!foundQuestion || !foundThemeId) return err("Вопрос не найден в текущем раунде");
  if (foundQuestion.status !== "AVAILABLE") return err("Вопрос уже использован");

  const now = Date.now();
  foundQuestion.status = "OPENED";
  game.currentQuestionState = {
    questionId: foundQuestion.id,
    themeId: foundThemeId,
    openedAt: now,
    excludedTeamIds: [],
    attempts: [],
    stage: foundQuestion.type==="BLITZ"?1:undefined,
  };
  if(["BANK","BAG","AUCTION"].includes(foundQuestion.type)) game.status="QUESTION_OPENED";
  else startClock(game,now);
  game.updatedAt = now;
  await persistenceService.saveGame(game);
  return ok();
}

export async function specialAction(game:Game, token:string, d:Decision):Promise<Result>{
  const auth=verifyHost(game,token);
  if(auth) return auth;
  const error=decide(game,d);
  if(error) return err(error);
  game.currentQuestionState!.turn=d.turn+1;
  game.updatedAt=Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function handleBuzz(game: Game, teamId: string, joinToken: string, receivedAt = Date.now()): Promise<Result> {
  const team = game.teams.find((t) => t.id === teamId);
  if (!team) return err("Команда не найдена");
  if (team.joinToken !== joinToken) return err("Неверный токен");
  if (game.status !== "BUZZER_OPEN") return err("Кнопка сейчас не активна");
  if (!game.currentQuestionState) return err("Нет активного вопроса");

  const now = receivedAt;
  const { buzzerStartedAt, buzzerDeadline, excludedTeamIds, answeringTeamId } = game.currentQuestionState;
  if (buzzerStartedAt !== undefined && now < buzzerStartedAt) return err("Приём ответов ещё не начался");
  if (buzzerDeadline !== undefined && now >= buzzerDeadline) return err("Время вышло");
  if (excludedTeamIds.includes(teamId)) return err("Вы уже ошиблись на этом вопросе");
  if (answeringTeamId) return err("Кто-то уже отвечает");

  game.currentQuestionState.answeringTeamId = teamId;
  game.currentQuestionState.attempts.push({
    id: generateToken(),
    teamId,
    questionId: game.currentQuestionState.questionId,
    buzzedAt: now,
    reactionMs: buzzerStartedAt === undefined ? undefined : now - buzzerStartedAt,
  });
  game.status = "PLAYER_ANSWERING";
  game.updatedAt = now;
  await persistenceService.saveGame(game);
  return ok();
}

// Для уже начатых партий сохраняем возможность оценить старую попытку.
function activeAttemptId(game: Game): string | undefined {
  const qs = game.currentQuestionState;
  if (!qs?.answeringTeamId || game.status !== "PLAYER_ANSWERING") return;
  const attempt = qs.attempts[qs.attempts.length - 1];
  if (!attempt || attempt.result || attempt.teamId !== qs.answeringTeamId) return;
  return attempt.id ?? JSON.stringify([qs.openedAt, qs.questionId, attempt.teamId, attempt.buzzedAt]);
}

export async function markCorrect(game: Game, hostToken: string, attemptId: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "PLAYER_ANSWERING") return err("Неверный статус игры");
  const qs = game.currentQuestionState;
  if (!qs) return err("Нет активного вопроса");
  if (!qs.answeringTeamId) return err("Нет отвечающей команды");
  if (!attemptId || activeAttemptId(game) !== attemptId) return err("Попытка уже завершена или изменилась");

  const team = game.teams.find((t) => t.id === qs.answeringTeamId);
  if (!team) return err("Команда не найдена");

  const cell = game.allThemes.flatMap(t => t.questions).find(q => q.id === qs.questionId);
  if (!cell) return err("Вопрос не найден");
  const price = qs.stake ?? cell.price;
  if (team.score + price > 2147483647) return err("Превышен предел счёта");
  cell.status = "ANSWERED";
  team.score += price;

  const attempt = qs.attempts.slice().reverse().find((a) => a.teamId === qs.answeringTeamId);
  if (attempt && !attempt.result) { attempt.result = "CORRECT"; attempt.scoreChange = price; }

  game.scoreEvents.push({
    round: game.currentRound,
    id: randomBytes(8).toString("hex"),
    gameId: game.id,
    teamId: qs.answeringTeamId,
    delta: price,
    reason: "CORRECT_ANSWER",
    questionId: qs.questionId,
    createdAt: Date.now(),
  });

  qs.outcome = "correct";
  recordResult(game);
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function markWrong(game: Game, hostToken: string, attemptId: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "PLAYER_ANSWERING") return err("Неверный статус игры");
  const qs = game.currentQuestionState;
  if (!qs) return err("Нет активного вопроса");
  if (!qs.answeringTeamId) return err("Нет отвечающей команды");
  if (!attemptId || activeAttemptId(game) !== attemptId) return err("Попытка уже завершена или изменилась");

  const team = game.teams.find((t) => t.id === qs.answeringTeamId);
  if (!team) return err("Команда не найдена");

  let price = 0;
  for (const theme of game.allThemes) {
    const q = theme.questions.find((q) => q.id === qs.questionId);
    if (q) { price = qs.stake ?? q.price; break; }
  }

  // activeAttemptId проверил последнюю попытку. Время устного ответа не расходует лимит.
  const attempt = qs.attempts[qs.attempts.length - 1];
  const remainingMs = qs.buzzerDeadline === undefined ? 0 : qs.buzzerDeadline - attempt.buzzedAt;
  if(team.score-price < -2147483648) return err("Превышен предел счёта");
  team.score -= price;
  attempt.result = "WRONG";
  attempt.scoreChange = -price;

  game.scoreEvents.push({
    round: game.currentRound,
    id: randomBytes(8).toString("hex"),
    gameId: game.id,
    teamId: qs.answeringTeamId,
    delta: -price,
    reason: "WRONG_ANSWER",
    questionId: qs.questionId,
    createdAt: Date.now(),
  });

  qs.excludedTeamIds.push(qs.answeringTeamId);
  qs.answeringTeamId = undefined;

  const now = Date.now();
  const allExcluded = game.teams.every((t) => qs.excludedTeamIds.includes(t.id));

  if (allExcluded || remainingMs <= 0) {
    await burnQuestion(game, allExcluded ? "missed" : "timeout");
    return ok();
  } else {
    qs.buzzerStartedAt = now;
    qs.buzzerDeadline = now + remainingMs;
    game.status = "BUZZER_OPEN";
  }

  game.updatedAt = now;
  await persistenceService.saveGame(game);
  return ok();
}

export async function removeTeam(game: Game, hostToken: string, teamId: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "LOBBY") return err("Удалять команды можно только в лобби");
  const idx = game.teams.findIndex((t) => t.id === teamId);
  if (idx === -1) return err("Команда не найдена");
  game.teams.splice(idx, 1);
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function adjustScore(game: Game, hostToken: string, teamId: string, delta: number): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if(game.final)return err("В финале счёт меняется при оценке ответа");
  const team = game.teams.find((t) => t.id === teamId);
  if (!team) return err("Команда не найдена");
  const stake = game.currentQuestionState?.leader===teamId && game.status==="BUZZER_OPEN" ? game.currentQuestionState.stake??0 : 0;
  if(!Number.isSafeInteger(delta) || team.score+delta+stake>2147483647 || team.score+delta-stake < -2147483648) return err("Проверьте размер изменения счёта");
  team.score += delta;
  game.scoreEvents.push({
    round: game.currentRound,
    id: randomBytes(8).toString("hex"),
    gameId: game.id,
    teamId,
    delta,
    reason: "MANUAL_ADJUSTMENT",
    createdAt: Date.now(),
  });
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function reviewQuestion(game: Game, hostToken: string, questionId: string,
  action: "closeQuestion" | "showAnswer" | "finishQuestion", stage?:number): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (!questionId || game.currentQuestionState?.questionId !== questionId) return err("Вопрос изменился");
  const state=game.currentQuestionState;
  if(state.stage && stage!==state.stage) return err("Вопрос блица изменился");
  if (action === "closeQuestion" && (game.status === "BUZZER_OPEN" || game.status==="QUESTION_OPENED")) {
    await burnQuestion(game, "skip");
    return ok();
  }
  if (action === "showAnswer" && game.status === "ANSWER_RESULT") {
    game.status = "ANSWER_REVEALED";
  } else if (action === "finishQuestion" && game.status === "ANSWER_REVEALED") {
    if(state.stage && state.stage<3){
      game.currentQuestionState={questionId,themeId:state.themeId,openedAt:Date.now(),stage:state.stage+1,excludedTeamIds:[],attempts:[]};
      const cell=game.allThemes.flatMap(t=>t.questions).find(q=>q.id===questionId)!;
      cell.status="OPENED";
      startClock(game,Date.now());
      game.updatedAt=Date.now();
      await persistenceService.saveGame(game);
      return ok();
    }
    game.currentQuestionState = undefined;
    game.status = nextStatusAfterQuestion(game);
    if (game.status === "GAME_OVER") prepareFinal(game);
    if (game.status === "GAME_OVER") game.finishedAt = Date.now();
  } else {
    return err("Действие недоступно на этом этапе");
  }
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

export async function nextRound(game: Game, hostToken: string): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (game.status !== "ROUND_BREAK") return err("Неверный статус игры");
  game.currentRound += 1;
  enterSelection(game);
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return ok();
}

function recordResult(game: Game) {
  const state = game.currentQuestionState!;
  const theme = game.allThemes.find(t => t.id === state.themeId);
  const question = theme?.questions.find(q => q.id === state.questionId);
  (game.history ??= []).push({
    questionId: state.questionId, round: game.currentRound,
    price: state.stake ?? question?.price, theme: theme?.title ?? "", text: question ? part(question,state).text : "",
    openedAt: state.openedAt, outcome: state.outcome,
    closedAt: state.outcome === "timeout" ? state.buzzerDeadline ?? Date.now() : Date.now(),
    attempts: state.attempts,
  });
  game.status = "ANSWER_RESULT";
}

export async function burnQuestion(game: Game, outcome: "missed" | "timeout" | "skip" = "timeout"): Promise<void> {
  const state = game.currentQuestionState;
  if (!state || state.outcome) return;
  const { questionId, stake, leader } = state;
  // Пропуск ведущим аннулирует вопрос. Истечение времени после принятия ставки — проигрыш.
  if (outcome === "timeout" && stake && leader && game.status==="BUZZER_OPEN") {
    const team = game.teams.find(t=>t.id===leader);
    if(team){
      team.score -= stake;
      game.scoreEvents.push({
        id:generateToken(),gameId:game.id,teamId:leader,questionId,
        round:game.currentRound,delta:-stake,reason:"STAKE_TIMEOUT",
        createdAt:state.buzzerDeadline??Date.now(),
      });
    }
  }
  for (const theme of game.allThemes) {
    const q = theme.questions.find((q) => q.id === questionId);
    if (q) { q.status = "BURNED"; break; }
  }
  state.outcome = outcome;
  recordResult(game);
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
}

// ── Публичное состояние ───────────────────────────────────────────────────────

export function getPublicGameState(game: Game): PublicGameState {
  const currentRoundThemeIds = game.selectedThemeIdsByRound[game.currentRound] ?? [];

  const currentRoundThemes = currentRoundThemeIds
    .map((id) => game.allThemes.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .map((theme) => ({
      id: theme.id,
      title: theme.title,
      questions: theme.questions.map((q) => ({
        id: q.id,
        price: q.price,
        status: q.status,
      })),
    }));

  const availableThemes = game.allThemes
    .filter((t) => !game.usedThemeIds.includes(t.id))
    .map((t) => ({ id: t.id, title: t.title }));

  return {
    ...roundView(game),
    final:finalView(game),
    gameId: game.id,
    title: game.title,
    status: game.status,
    currentRound: game.currentRound,
    maxTeams:game.settings.maxTeams,
    roundsCount: game.settings.roundsCount,
    teams: game.teams.map((t) => ({
      id: t.id,
      name: t.name,
      size: t.size,
      badge: teamBadge(t),
      score: t.score,
      connected: t.connected,
    })),
    availableThemes,
    currentRoundThemes,
    currentQuestion: game.currentQuestionState
      ? buildCurrentQuestion(game)
      : undefined,
  };
}

function buildCurrentQuestion(game: Game) {
  const qs = game.currentQuestionState!;
  const theme = game.allThemes.find((t) => t.id === qs.themeId);
  const question = theme?.questions.find((q) => q.id === qs.questionId);
  if (!theme || !question) return undefined;
  const hidden=game.status==="QUESTION_OPENED";
  const current=part(question,qs);
  const mode=[...modes].find(([,id])=>id===question.type)?.[0];
  const revealed=game.status==="ANSWER_REVEALED";
  return {
    id: question.id,
    themeId: theme.id,
    themeTitle: theme.title,
    price: qs.stake ?? question.price,
    mode: question.type==="NORMAL"?undefined:mode,
    stage:qs.stage, leader:qs.leader, passed:qs.passed,turn:qs.turn??0,
    difficulty:question.difficulty,
    totals:qs.stage===3 && revealed ? game.teams.map(t=>({name:t.name,delta:game.scoreEvents.filter(e=>e.questionId===question.id && e.teamId===t.id).reduce((sum,e)=>sum+e.delta,0)})):undefined,
    text: hidden ? mode! : current.text,
    media: hidden || (qs.stage??1)>1 ? undefined : question.media,
    hintVisible:qs.hintVisible,
    hint:qs.hintVisible?question.hint:undefined,
    explanation:revealed && (!qs.stage || qs.stage===3)?question.explanation:undefined,
    answeringTeamId: qs.answeringTeamId,
    excludedTeamIds: qs.excludedTeamIds,
    outcome: qs.outcome,
    answer: revealed ? current.answer : undefined,
    deadline: qs.outcome ? undefined : qs.buzzerDeadline,
    questionTimeLimitSeconds: game.settings.questionTimeLimitSeconds,
    buzzerStartedAt: qs.buzzerStartedAt,
    buzzedAt: qs.answeringTeamId ? qs.attempts[qs.attempts.length - 1]?.buzzedAt : undefined,
  };
}

export function getHostGameState(game: Game): PublicGameState {
  const state = getPublicGameState(game);
  if(game.status==="LOBBY")state.lobbyMembers=Object.fromEntries(game.teams.map(t=>[t.id,publicMembers(t)]));
  state.recentAnswers = game.scoreEvents.filter(e => e.reason !== "MANUAL_ADJUSTMENT")
    .sort((a,b) => b.createdAt - a.createdAt).slice(0, 3).map(({teamId, delta}) => ({teamId, delta}));
  const q = state.currentQuestion;
  if (q) {
    const original=game.allThemes.find(t=>t.id===q.themeId)?.questions.find(item=>item.id===q.id);
    if(original && game.status!=="QUESTION_OPENED"){
      q.answer=part(original,game.currentQuestionState!).answer;
      if((q.stage??1)===1){
        q.aliases=original.aliases;
        q.hint=original.hint;
      }
    }
    q.attemptId = activeAttemptId(game);
  }
  return state;
}
