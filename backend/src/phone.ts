import { randomUUID } from "node:crypto";
import type { Game, Team, LobbyMember } from "./types";

import { persistenceService } from "./services/PersistenceService";

type Member = Pick<
  LobbyMember,
  "name" | "avatar" | "color" | "id" | "ready"
> & {
  token: string;
  socketId?: string;
};
export type Roster = { captain: string; members: Member[] };
export type Enter = {
  gameId: string;
  token: string;
  teamName?: string;
  teamId?: string;
  avatar?: string;
  color?: string;
  size?: number;
};

export function teamBadge(team: Team) {
  const remote = team.roster?.members.find(m => m.id === team.roster?.captain);
  if (remote) return { avatar: remote.avatar, color: remote.color };
}

export function publicMembers(team: Team): LobbyMember[] {
  return (
    team.roster?.members.filter(m => m.id === team.roster?.captain).map(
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
  team.connected = !!team.socketId;
}

export function memberFor(team: Team, sid: string, token: string) {
  return team.roster?.members.find(
    (m) => m.id === team.roster?.captain && m.socketId === sid && m.token === token,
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
      // Для старых игр с несколькими устройствами сохраняем пульт капитана.
      if (m.id !== t.roster?.captain)
        return { error: "У команды уже есть пульт", gone: true };
      const previous = m.socketId;
      m.socketId = sid;
      syncTeam(t);
      await persistenceService.saveGame(game);
      return { team: t, member: m, previous };
    }
  }
  if (p.teamId) return { error: "У команды уже есть пульт" };
  if (!p.teamName)
    return { error: "Команда больше не доступна", gone: true };
  if (game.status !== "LOBBY") return { error: "Игра уже началась" };
  const name = typeof p.teamName === "string" ? p.teamName.trim().normalize("NFC") : "";
  if (
    !["★", "◆", "▲", "●", "✦"].includes(p.avatar ?? "") ||
    !["#076bef", "#854fea", "#009c77", "#f78430", "#eb467e"].includes(
      p.color ?? "",
    )
  )
    return { error: "Проверьте значок и цвет команды" };
  const member: Member = {
    id: randomUUID(),
    token: p.token,
    name,
    color: p.color!,
    avatar: p.avatar!,
    ready: false,
    socketId: sid,
  };
  const roster = {
    captain: member.id,
    members: [member],
  };
  const joined = await joinTeam(game, p.teamName ?? "", sid, p.size, roster);
  return joined.ok ? { team: joined.team, member } : { error: joined.error };
}
