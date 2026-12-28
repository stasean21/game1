import { randomInt, randomUUID } from "node:crypto";
import type { Game, Team, LobbyMember } from "./types";

import { persistenceService } from "./services/PersistenceService";

type Member = Pick<
  LobbyMember,
  "name" | "avatar" | "color" | "id" | "ready"
> & {
  token: string;
  socketId?: string;
};
export type Roster = { code: string; captain: string; members: Member[] };
export type Enter = {
  gameId: string;
  token: string;
  teamName?: string;
  teamId?: string;
  code?: string;
  name?: string;
  avatar?: string;
  color?: string;
  size?: number;
};

export function publicMembers(team: Team): LobbyMember[] {
  return (
    team.roster?.members.map(
      ({ name, id, color, avatar, ready, socketId }) => ({
        name,
        id,
        color,
        avatar,
        ready: !!socketId && ready,
        online: !!socketId,
        captain: id === team.roster?.captain,
      }),
    ) ?? []
  );
}

export function syncTeam(team: Team) {
  const r = team.roster!;
  team.socketId = r.members.find((m) => m.id === r.captain)?.socketId;
  team.connected = r.members.some((m) => m.socketId);
}

export function memberFor(team: Team, sid: string, token: string) {
  return team.roster?.members.find(
    (m) => m.socketId === sid && m.token === token,
  );
}

export function canPlay(team: Team | undefined, sid: string, token: string) {
  return (
    !!team &&
    (team.roster
      ? !!memberFor(team, sid, token)
      : team.socketId === sid && team.joinToken === token)
  );
}

export async function enter(
  game: Game,
  p: Enter,
  sid: string,
  joinTeam: typeof import("./gameEngine").joinTeam,
) {
  if (typeof p.token !== "string" || !/^[a-f0-9]{48}$/.test(p.token))
    return { error: "Обновите страницу для входа" };
  // Повтор запроса после потери подтверждения использует тот же секрет устройства.
  for (const t of game.teams) {
    const m = t.roster?.members.find((v) => v.token === p.token);
    if (m) {
      const previous = m.socketId;
      m.socketId = sid;
      syncTeam(t);
      await persistenceService.saveGame(game);
      return { team: t, member: m, previous };
    }
  }
  if (!p.name && !p.teamName)
    return { error: "Команда больше не доступна", gone: true };
  if (game.status !== "LOBBY") return { error: "Игра уже началась" };
  const name = typeof p.name === "string" ? p.name.trim().normalize("NFC") : "";
  if (
    !name ||
    name.length > 24 ||
    !["★", "◆", "▲", "●", "✦"].includes(p.avatar ?? "") ||
    !["#076bef", "#854fea", "#009c77", "#f78430", "#eb467e"].includes(
      p.color ?? "",
    )
  )
    return { error: "Проверьте имя, аватар и цвет" };
  const member: Member = {
    id: randomUUID(),
    token: p.token,
    name,
    color: p.color!,
    avatar: p.avatar!,
    ready: false,
    socketId: sid,
  };
  if (p.teamId) {
    const team = game.teams.find((t) => t.id === p.teamId);
    if (!team?.roster || !p.code || p.code !== team.roster.code)
      return { error: "Проверьте код команды" };
    if (team.size && team.roster.members.length >= team.size)
      return { error: "В команде нет свободных мест" };
    if (
      team.roster.members.some(
        (m) => m.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return { error: "Это имя уже занято в команде" };
    team.roster.members.push(member);
    syncTeam(team);
    await persistenceService.saveGame(game);
    return { team, member };
  }
  const roster = {
    code: String(randomInt(100000, 1000000)),
    captain: member.id,
    members: [member],
  };
  const joined = await joinTeam(game, p.teamName ?? "", sid, p.size, roster);
  return joined.ok ? { team: joined.team, member } : { error: joined.error };
}
