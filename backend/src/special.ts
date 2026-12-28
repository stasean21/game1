import type { Game, Question, CurrentQuestionState } from "./types";
export type Decision = {
  questionId: string;
  turn: number;
  command: "bid" | "pass" | "award" | "transfer" | "risk" | "hint";
  teamId?: string;
  from?: string;
  amount?: number;
};
export function part(q: Question, state: CurrentQuestionState) {
  switch (state.stage) {
    case 2:
      return { text: q.text2!, answer: q.answer2! };
    case 3:
      return { text: q.text3!, answer: q.answer3! };
    default:
      return { text: q.text, answer: q.answer };
  }
}
export function startClock(game: Game, now: number) {
  const state = game.currentQuestionState!;
  state.buzzerStartedAt = now;
  state.buzzerDeadline =
    now + (state.stage ? 10 : game.settings.questionTimeLimitSeconds) * 1000;
  game.status = "BUZZER_OPEN";
}
export function decide(game: Game, d: Decision): string | undefined {
  const s = game.currentQuestionState;
  if (!s || d.questionId !== s.questionId || d.turn !== (s.turn ?? 0))
    return "Действие устарело";
  const q = game.allThemes
    .find((t) => t.id === s.themeId)
    ?.questions.find((q) => q.id === s.questionId);
  if (!q) return "Вопрос не найден";
  if (
    d.command === "hint" &&
    game.status === "BUZZER_OPEN" &&
    q.hint &&
    (!s.stage || s.stage === 1)
  ) {
    s.hintVisible = true;
    return;
  }
  if (game.status !== "QUESTION_OPENED") return "Выбор уже завершён";
  const team = game.teams.find((t) => t.id === d.teamId);
  if (q.type === "AUCTION" && (d.command === "bid" || d.command === "pass")) {
    if (!team || team.id === s.leader || s.passed?.includes(team.id))
      return "Команда не участвует в торгах";
    if (d.command === "pass") (s.passed ??= []).push(team.id);
    else {
      const amount = d.amount;
      if (
        !amount ||
        !Number.isSafeInteger(amount) ||
        amount % 100 ||
        amount < (s.stake !== undefined ? s.stake + 100 : q.price) ||
        amount > Math.max(q.price, team.score) ||
        amount + team.score > 2147483647 ||
        team.score - amount < -2147483648
      )
        return "Недопустимая ставка";
      s.leader = team.id;
      s.stake = amount;
    }
    return;
  }
  if (q.type === "AUCTION" && d.command === "award" && s.leader) {
    if (
      game.teams.some(
        (t) =>
          t.id !== s.leader &&
          !s.passed?.includes(t.id) &&
          Math.max(q.price, t.score) >= (s.stake ?? 0) + 100,
      )
    )
      return "Остальные команды должны спасовать";
  } else if (
    q.type === "BAG" &&
    d.command === "transfer" &&
    team &&
    game.teams.some((t) => t.id === d.from && t.id !== team.id)
  ) {
    s.leader = team.id;
  } else if (q.type === "BANK" && d.command === "risk" && team) {
    const stake = team.score > 0 ? team.score : q.price;
    if (team.score + stake > 2147483647 || team.score - stake < -2147483648)
      return "Ставка превышает предел счёта";
    s.stake = stake;
    s.leader = team.id;
  } else return "Проверьте выбор команды";
  s.excludedTeamIds = game.teams
    .filter((t) => t.id !== s.leader)
    .map((t) => t.id);
  startClock(game, Date.now());
}
