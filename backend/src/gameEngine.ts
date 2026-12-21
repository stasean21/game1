import { store } from "./store";
import { randomBytes } from "crypto";
import type { Game, GameSettings, PublicGameState, Team, Question } from "./types";
import { persistenceService } from "./services/PersistenceService";
import { validateStart, validSelection } from "./gameValidation";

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

export async function joinTeam(game: Game, teamName: string, socketId: string, size?: number): Promise<JoinResult> {
  if (game.status !== "LOBBY") return err("Игра уже началась");
  if (game.teams.length >= game.settings.maxTeams) return err("Игра заполнена");
  if (typeof teamName !== "string") return err("Введите название команды");
  if (size !== undefined && (!Number.isInteger(size) || size < 1 || size > 2147483647)) return err("Укажите число участников");
  const name = teamName.trim().normalize("NFC");
  if (name.length > 24) return err("Название команды не должно превышать 24 символа");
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
  if (team.joinToken !== joinToken) return err("Неверный joinToken");
  team.connected = true;
  team.socketId = socketId;
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return { ok: true, team };
}

export async function setTeamDisconnected(game: Game, socketId: string): Promise<boolean> {
  const team = game.teams.find((t) => t.socketId === socketId);
  if (!team) return false;
  team.connected = false;
  game.updatedAt = Date.now();
  await persistenceService.saveGame(game);
  return true;
}

// ── Создание игры ────────────────────────────────────────────────────────────

export async function createGame(title: string, allThemes: Game["allThemes"], ownerId: string): Promise<Game> {
  const now = Date.now();
  const game: Game = {
    id: generateGameId(),
    ownerId,
    history: [],
    hostToken: generateToken(),
    status: "LOBBY",
    currentRound: 1,
    teams: [],
    title,
    allThemes,
    selectedThemeIdsByRound: {},
    usedThemeIds: [],
    settings: defaultSettings,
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
  game.status = "THEME_SELECTION";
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
    buzzerStartedAt: now,
    buzzerDeadline: now + game.settings.questionTimeLimitSeconds * 1000,
    excludedTeamIds: [],
    attempts: [],
  };
  // Сразу открываем кнопку — без отдельного «Разрешить отвечать»
  game.status = "BUZZER_OPEN";
  game.updatedAt = now;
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

  let price = 0;
  for (const theme of game.allThemes) {
    const q = theme.questions.find((q) => q.id === qs.questionId);
    if (q) { price = q.price; q.status = "ANSWERED"; break; }
  }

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
    if (q) { price = q.price; break; }
  }

  // activeAttemptId проверил последнюю попытку. Время устного ответа не расходует лимит.
  const attempt = qs.attempts[qs.attempts.length - 1];
  const remainingMs = qs.buzzerDeadline === undefined ? 0 : qs.buzzerDeadline - attempt.buzzedAt;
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
  const team = game.teams.find((t) => t.id === teamId);
  if (!team) return err("Команда не найдена");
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
  action: "closeQuestion" | "showAnswer" | "finishQuestion"): Promise<Result> {
  const authErr = verifyHost(game, hostToken);
  if (authErr) return authErr;
  if (!questionId || game.currentQuestionState?.questionId !== questionId) return err("Вопрос изменился");
  if (action === "closeQuestion" && game.status === "BUZZER_OPEN") {
    await burnQuestion(game, "skip");
    return ok();
  }
  if (action === "showAnswer" && game.status === "ANSWER_RESULT") {
    game.status = "ANSWER_REVEALED";
  } else if (action === "finishQuestion" && game.status === "ANSWER_REVEALED") {
    game.currentQuestionState = undefined;
    game.status = nextStatusAfterQuestion(game);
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
  game.status = "THEME_SELECTION";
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
    price: question?.price, theme: theme?.title ?? "", text: question?.text ?? "",
    openedAt: state.openedAt, outcome: state.outcome,
    closedAt: state.outcome === "timeout" ? state.buzzerDeadline ?? Date.now() : Date.now(),
    attempts: state.attempts,
  });
  game.status = "ANSWER_RESULT";
}

export async function burnQuestion(game: Game, outcome: "missed" | "timeout" | "skip" = "timeout"): Promise<void> {
  if (!game.currentQuestionState) return;
  const { questionId } = game.currentQuestionState;
  for (const theme of game.allThemes) {
    const q = theme.questions.find((q) => q.id === questionId);
    if (q) { q.status = "BURNED"; break; }
  }
  game.currentQuestionState.outcome = outcome;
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
    gameId: game.id,
    title: game.title,
    status: game.status,
    currentRound: game.currentRound,
    roundsCount: game.settings.roundsCount,
    teams: game.teams.map((t) => ({
      id: t.id,
      name: t.name,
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
  return {
    id: question.id,
    themeId: theme.id,
    themeTitle: theme.title,
    price: question.price,
    text: question.text,
    media: question.media,
    answeringTeamId: qs.answeringTeamId,
    excludedTeamIds: qs.excludedTeamIds,
    outcome: qs.outcome,
    answer: game.status === "ANSWER_REVEALED" ? question.answer : undefined,
    deadline: qs.outcome ? undefined : qs.buzzerDeadline,
    questionTimeLimitSeconds: game.settings.questionTimeLimitSeconds,
    buzzerStartedAt: qs.buzzerStartedAt,
    buzzedAt: qs.answeringTeamId ? qs.attempts[qs.attempts.length - 1]?.buzzedAt : undefined,
  };
}

export function getHostGameState(game: Game): PublicGameState {
  const state = getPublicGameState(game);
  state.recentAnswers = game.scoreEvents.filter(e => e.reason !== "MANUAL_ADJUSTMENT")
    .sort((a,b) => b.createdAt - a.createdAt).slice(0, 3).map(({teamId, delta}) => ({teamId, delta}));
  const q = state.currentQuestion;
  if (q) {
    q.answer = game.allThemes.find(t => t.id === q.themeId)?.questions.find(item => item.id === q.id)?.answer;
    q.attemptId = activeAttemptId(game);
  }
  return state;
}
