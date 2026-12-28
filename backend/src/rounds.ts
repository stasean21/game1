import { randomInt } from "node:crypto";
import type { Game, PublicGameState } from "./types";

function queue(game: Game) {
  return [...game.teams].sort(
    (a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id),
  );
}

export function enterSelection(game: Game) {
  const teams = queue(game);
  game.status = "THEME_SELECTION";
  game.roundStarterId =
    game.currentRound === 1
      ? teams[randomInt(teams.length)].id
      : teams.reduce((first, t) => (t.score < first.score ? t : first)).id;
}

export function roundView(
  game: Game,
): Pick<PublicGameState, "turnTeamId" | "nextTeamId" | "standings"> {
  if (!game.teams.length) return {};
  const teams = queue(game);
  const first = Math.max(
    0,
    teams.findIndex((t) => t.id === game.roundStarterId),
  );
  if (game.status === "THEME_SELECTION") {
    const count = game.selectedThemeIdsByRound[game.currentRound]?.length ?? 0;
    const remaining = game.settings.themesPerRound - count;
    return {
      turnTeamId:
        remaining > 0 ? teams[(first + count) % teams.length].id : undefined,
      nextTeamId:
        remaining > 1 && teams.length > 1
          ? teams[(first + count + 1) % teams.length].id
          : undefined,
    };
  }
  if (game.status === "ROUND_BOARD") {
    // До первого правильного ответа в этом раунде выбор распределяет ведущий.
    const last = game.history
      ?.slice()
      .reverse()
      .find((q) => q.round === game.currentRound && q.outcome === "correct");
    return {
      turnTeamId: last?.attempts.find((a) => a.result === "CORRECT")?.teamId,
    };
  }
  if (game.status === "ROUND_BREAK" || game.status === "GAME_OVER") {
    const totals = new Map<string, number>();
    for (const e of game.scoreEvents) {
      if (e.round === game.currentRound)
        totals.set(e.teamId, (totals.get(e.teamId) ?? 0) + e.delta);
    }
    teams.sort((a, b) => b.score - a.score);
    return {
      standings: teams.map((t) => ({
        teamId: t.id,
        rank: teams.findIndex((other) => other.score === t.score) + 1,
        delta: totals.get(t.id) ?? 0,
      })),
    };
  }
  return {};
}
