import type { Game } from "./types";

const games = new Map<string, Game>();

export const store = {
  getGame: (id: string): Game | undefined => games.get(id),
  setGame: (game: Game): void => { games.set(game.id, game); },
  deleteGame: (id: string): void => { games.delete(id); },
  getAllGames: (): Game[] => Array.from(games.values()),
};
