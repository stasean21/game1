import { PrismaClient, Prisma } from "@prisma/client";
import type { Team } from "../types";

// ── Prisma row type ───────────────────────────────────────────────────────────

type PrismaTeamRow = Prisma.TeamGetPayload<Record<string, never>>;

// ── Serialize / Deserialize ───────────────────────────────────────────────────

function serializeTeam(team: Team) {
  return {
    id: team.id,
    gameId: team.gameId,
    name: team.name,
    score: team.score,
    color: team.color ?? null,
    connected: team.connected,
    joinToken: team.joinToken,
    rosterJson:team.roster ? JSON.stringify(team.roster) : null,
    socketId: team.socketId ?? null,
    joinedAt: BigInt(team.joinedAt), // number → bigint (Date.now() ms)
  };
}

function deserializeTeam(row: PrismaTeamRow): Team {
  return {
    id: row.id,
    gameId: row.gameId,
    name: row.name,
    score: row.score,
    color: row.color ?? undefined,     // null → undefined
    connected: row.connected,
    joinToken: row.joinToken,
    roster:row.rosterJson ? JSON.parse(row.rosterJson) : undefined,
    socketId: row.socketId ?? undefined, // null → undefined
    joinedAt: Number(row.joinedAt),    // bigint → number
  };
}

// ── TeamRepository ────────────────────────────────────────────────────────────

export class TeamRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(team: Team): Promise<void> {
    await this.prisma.team.create({ data: serializeTeam(team) });
  }

  // Обновить поля команды (score, connected, socketId и т.д.)
  async update(team: Team): Promise<void> {
    const { id, ...data } = serializeTeam(team);
    await this.prisma.team.update({ where: { id }, data });
  }

  async findById(teamId: string): Promise<Team | null> {
    const row = await this.prisma.team.findUnique({ where: { id: teamId } });
    return row ? deserializeTeam(row) : null;
  }

  // Все команды конкретной игры — основной запрос для GameState
  async findByGameId(gameId: string): Promise<Team[]> {
    const rows = await this.prisma.team.findMany({
      where: { gameId },
      orderBy: { joinedAt: "asc" }, // порядок подключения
    });
    return rows.map(deserializeTeam);
  }

  async delete(teamId: string): Promise<void> {
    // onDelete: Cascade на ScoreEvent → все события очков команды тоже удалятся
    await this.prisma.team.delete({ where: { id: teamId } });
  }
}
