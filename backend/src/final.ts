import { randomUUID } from "node:crypto";
import type { Game, FinalView } from "./types";

type Entry = { id: string; stake?: number; answer?: string; correct?: boolean };
export type FinalState = Pick<
  FinalView,
  "phase" | "version" | "themes" | "deadline" | "winner"
> & {
  entries: Entry[];
  index: number;
};

export function prepareFinal(game: Game) {
  const themes = game.allThemes
    .filter((t) => !game.usedThemeIds.includes(t.id))
    .map(({ id, title }) => ({ id, title }));
  const entries = game.teams
    .filter((t) => t.score > 0)
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.joinedAt - b.joinedAt ||
        a.id.localeCompare(b.id),
    )
    .map(({ id }) => ({ id }));
  if (themes.length !== 5 || !entries.length) return;
  game.status = "FINAL";
  game.final = { phase: "ready", themes, entries, index: 0, version: 0 };
}

function question(game: Game) {
  const theme = game.allThemes.find((t) => t.id === game.final!.themes[0].id)!;
  return theme.questions[4];
}

// Whitelist public fields. Never expose the private entry list through a snapshot.
export function finalView(game: Game): FinalView | undefined {
  const f = game.final;
  if (!f) return;
  const { phase, themes, version, entries, index, winner, deadline } = f;
  const view: FinalView = {
    phase,
    themes,
    version,
    winner,
    deadline,
    teams: entries.map((e) => ({
      id: e.id,
      staked: e.stake !== undefined,
      answered: e.answer !== undefined,
    })),
  };
  if (phase === "ban")
    view.turn = entries[(5 - themes.length) % entries.length].id;
  if (["writing", "closed", "key", "reveal", "rated"].includes(phase)) {
    const q = question(game);
    view.question = q.text;
    view.media =
      q.media ??
      (q.mediaType && q.mediaUrl
        ? { type: q.mediaType, url: q.mediaUrl }
        : undefined);
    if (phase !== "writing" && phase !== "closed") view.solution = q.answer;
  }
  if (phase === "reveal" || phase === "rated") {
    const { id, stake, answer, correct } = entries[index];
    view.shown = { id, stake: stake!, answer, correct };
  }
  return view;
}

export function closeWriting(game: Game) {
  const f = game.final!;
  f.phase = "closed";
  delete f.deadline;
  f.version++;
}

export function submitFinal(
  game: Game,
  id: string,
  action: string,
  value: unknown,
  now: number,
) {
  const f = game.final;
  const e = f?.entries.find((e) => e.id === id);
  if (game.status !== "FINAL" || !f || !e) return false;
  if (action === "stake" && f.phase === "stake" && e.stake === undefined) {
    const score = game.teams.find((t) => t.id === id)!.score;
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > score ||
      value + score > 2147483647
    )
      return false;
    e.stake = value;
    return true;
  }
  if (
    action === "answer" &&
    f.phase === "writing" &&
    now < f.deadline! &&
    e.answer === undefined &&
    typeof value === "string" &&
    value.trim() &&
    value.length <= 500
  ) {
    e.answer = value.trim();
    if (f.entries.every((t) => t.answer !== undefined)) closeWriting(game);
    return true;
  }
  return false;
}

export function hostFinal(
  game: Game,
  cmd: { action: string; version: number; id?: string },
) {
  const f = game.final;
  if (game.status !== "FINAL" || !f || cmd.version !== f.version) return false;
  const { action, id } = cmd;
  const e = f.entries[f.index];
  if (action === "start" && f.phase === "ready") f.phase = "ban";
  else if (
    action === "ban" &&
    f.phase === "ban" &&
    f.themes.some((t) => t.id === id)
  ) {
    f.themes = f.themes.filter((t) => t.id !== id);
    if (f.themes.length === 1) f.phase = "stake";
  } else if (
    action === "open" &&
    f.phase === "stake" &&
    f.entries.every((t) => t.stake !== undefined)
  ) {
    f.phase = "writing";
    f.deadline = Date.now() + 60000;
  } else if (action === "key" && f.phase === "closed") f.phase = "key";
  else if (action === "show" && f.phase === "key") f.phase = "reveal";
  else if (
    action === "show" &&
    f.phase === "rated" &&
    f.index + 1 < f.entries.length
  ) {
    f.index++;
    f.phase = "reveal";
  } else if (
    (action === "correct" || action === "wrong") &&
    f.phase === "reveal" &&
    id === e.id
  ) {
    e.correct = action === "correct";
    // The public score stays unchanged while the stake is reserved.
    const delta = e.correct ? e.stake! : -e.stake!;
    game.teams.find((t) => t.id === id)!.score += delta;
    game.scoreEvents.push({
      id: randomUUID(),
      gameId: game.id,
      teamId: e.id,
      round: 4,
      questionId: question(game).id,
      delta,
      reason: e.correct ? "CORRECT_ANSWER" : "WRONG_ANSWER",
      createdAt: Date.now(),
    });
    f.phase = "rated";
  } else if (
    action === "winner" &&
    f.phase === "rated" &&
    f.index === f.entries.length - 1 &&
    f.entries.some((t) => t.id === id)
  ) {
    f.winner = id;
    f.phase = "done";
    game.status = "GAME_OVER";
    game.finishedAt = Date.now();
  } else return false;
  f.version++;
  return true;
}
