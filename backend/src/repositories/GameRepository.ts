import { PrismaClient, Prisma } from "@prisma/client";
import type {
  Game,
  Team,
  Theme,
  CurrentQuestionState,
  GameSettings,
  ScoreEvent,
  GameStatus,
} from "../types";

// ── Prisma row types ──────────────────────────────────────────────────────────
// Точный тип строки, которую возвращает prisma.game.findUnique/findMany
// при include: { teams: true, scoreEvents: true }.

type PrismaGameRow = Prisma.GameGetPayload<{
  include: { teams: true; scoreEvents: true };
}>;

type PrismaTeamRow = PrismaGameRow["teams"][number];
type PrismaScoreEventRow = PrismaGameRow["scoreEvents"][number];

// ── Serialize: Game → Prisma input ───────────────────────────────────────────

function serializeGame(game: Game) {
  return {
    id: game.id,
    title: game.title,
    ownerId: game.ownerId,
    packId: game.packId,
    roundStarterId: game.roundStarterId ?? null,
    finalJson: game.final ? JSON.stringify(game.final) : null,
    historyJson: JSON.stringify(game.history ?? []),
    startedAt: game.startedAt ? BigInt(game.startedAt) : null,
    finishedAt: game.finishedAt ? BigInt(game.finishedAt) : null,
    hostToken: game.hostToken,
    status: game.status as string,
    currentRound: game.currentRound,
    createdAt: BigInt(game.createdAt),
    updatedAt: BigInt(game.updatedAt),
    // GameSettings сплющены
    maxTeams: game.settings.maxTeams,
    roundsCount: game.settings.roundsCount,
    themesPerRound: game.settings.themesPerRound,
    questionsPerTheme: game.settings.questionsPerTheme,
    questionTimeLimitSeconds: game.settings.questionTimeLimitSeconds,
    allowNegativeScores: game.settings.allowNegativeScores,
    // JSON-блобы
    roundPricesJson: JSON.stringify(game.settings.roundPrices),
    allThemesJson: JSON.stringify(game.allThemes),
    usedThemeIdsJson: JSON.stringify(game.usedThemeIds),
    selectedThemesByRoundJson: JSON.stringify(game.selectedThemeIdsByRound),
    currentQuestionStateJson: game.currentQuestionState
      ? JSON.stringify(game.currentQuestionState)
      : null,
  };
}

function serializeTeam(team: Team) {
  return {
    id: team.id,
    gameId: team.gameId,
    name: team.name,
    score: team.score,
    size: team.size ?? null,
    color: team.color ?? null,
    connected: team.connected,
    joinToken: team.joinToken,
    rosterJson:team.roster ? JSON.stringify(team.roster) : null,
    socketId: team.socketId ?? null,
    joinedAt: BigInt(team.joinedAt),
  };
}

function serializeScoreEvent(event: ScoreEvent) {
  return {
    id: event.id,
    gameId: event.gameId,
    teamId: event.teamId,
    delta: event.delta,
    round: event.round ?? null,
    reason: event.reason as string,
    questionId: event.questionId ?? null,
    createdAt: BigInt(event.createdAt),
  };
}

// ── Deserialize: Prisma row → TypeScript type ────────────────────────────────

function deserializeTeam(row: PrismaTeamRow): Team {
  return {
    id: row.id,
    gameId: row.gameId,
    name: row.name,
    score: row.score,
    size: row.size ?? undefined,
    color: row.color ?? undefined,
    connected: row.connected,
    joinToken: row.joinToken,
    roster:row.rosterJson ? JSON.parse(row.rosterJson) : undefined,
    socketId: row.socketId ?? undefined,
    joinedAt: Number(row.joinedAt),
  };
}

function deserializeScoreEvent(row: PrismaScoreEventRow): ScoreEvent {
  return {
    id: row.id,
    gameId: row.gameId,
    teamId: row.teamId,
    delta: row.delta,
    round: row.round ?? undefined,
    reason: row.reason as ScoreEvent["reason"],
    questionId: row.questionId ?? undefined,
    createdAt: Number(row.createdAt),
  };
}

function deserializeGame(row: PrismaGameRow): Game {
  const settings: GameSettings = {
    maxTeams: row.maxTeams,
    roundsCount: row.roundsCount,
    themesPerRound: row.themesPerRound,
    questionsPerTheme: row.questionsPerTheme,
    questionTimeLimitSeconds: row.questionTimeLimitSeconds,
    allowNegativeScores: row.allowNegativeScores,
    roundPrices: JSON.parse(row.roundPricesJson) as Record<number, number[]>,
  };

  return {
    id: row.id,
    title: row.title,
    ownerId: row.ownerId ?? undefined,
    packId: row.packId ?? undefined,
    roundStarterId: row.roundStarterId ?? undefined,
    final: row.finalJson ? JSON.parse(row.finalJson) : undefined,
    history: JSON.parse(row.historyJson),
    startedAt: row.startedAt ? Number(row.startedAt) : undefined,
    finishedAt: row.finishedAt ? Number(row.finishedAt) : undefined,
    hostToken: row.hostToken,
    status: row.status as GameStatus,
    currentRound: row.currentRound,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    settings,
    allThemes: (JSON.parse(row.allThemesJson) as Theme[]).map((theme) => ({
      ...theme,
      questions: theme.questions.map((q) => ({
        ...q,
        // buildCurrentQuestion в gameEngine.ts читает question.media для PublicGameState.
        // Если q.media ещё не задан — строим его из плоских полей mediaType/mediaUrl.
        media: q.media ?? (q.mediaType && q.mediaUrl
          ? { type: q.mediaType as "image" | "audio" | "video", url: q.mediaUrl }
          : undefined),
      })),
    })),
    usedThemeIds: JSON.parse(row.usedThemeIdsJson) as string[],
    selectedThemeIdsByRound: JSON.parse(row.selectedThemesByRoundJson) as Record<number, string[]>,
    currentQuestionState: row.currentQuestionStateJson
      ? (JSON.parse(row.currentQuestionStateJson) as CurrentQuestionState)
      : undefined,
    teams: row.teams.map(deserializeTeam),
    scoreEvents: row.scoreEvents.map(deserializeScoreEvent),
  };
}

// ── GameRepository ────────────────────────────────────────────────────────────

export class GameRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // Создать игру вместе со всеми командами и событиями очков
  async create(game: Game): Promise<void> {
    const data = serializeGame(game);
    await this.prisma.$transaction(async (tx) => {
      await tx.game.create({ data });
      for (const team of game.teams) {
        await tx.team.create({ data: serializeTeam(team) });
      }
      for (const event of game.scoreEvents) {
        await tx.scoreEvent.create({ data: serializeScoreEvent(event) });
      }
    });
  }

  // Полная замена состояния игры (аналог store.setGame)
  async update(game: Game): Promise<void> {
    const { id, ...gameData } = serializeGame(game);
    await this.prisma.$transaction(async (tx) => {
      // 1. Обновить поля самой игры
      await tx.game.update({ where: { id }, data: gameData });

      // 2. Удалить команды, которых больше нет в game.teams
      //    (например, после host:removeTeam в LOBBY)
      const liveTeamIds = game.teams.map((t) => t.id);
      await tx.team.deleteMany({
        where: { gameId: id, id: { notIn: liveTeamIds } },
      });

      // 3. Upsert оставшихся команд
      for (const team of game.teams) {
        const { id: teamId, ...teamData } = serializeTeam(team);
        await tx.team.upsert({
          where: { id: teamId },
          update: teamData,
          create: { id: teamId, ...teamData },
        });
      }

      // 4. Upsert событий очков (только добавляются, никогда не удаляются)
      for (const event of game.scoreEvents) {
        const { id: eventId, ...eventData } = serializeScoreEvent(event);
        await tx.scoreEvent.upsert({
          where: { id: eventId },
          update: eventData,
          create: { id: eventId, ...eventData },
        });
      }
    });
  }

  async findById(gameId: string): Promise<Game | null> {
    const row = await this.prisma.game.findUnique({
      where: { id: gameId },
      include: { teams: true, scoreEvents: true },
    });
    return row ? deserializeGame(row) : null;
  }

  async findAll(): Promise<Game[]> {
    const rows = await this.prisma.game.findMany({
      include: { teams: true, scoreEvents: true },
    });
    return rows.map(deserializeGame);
  }

  async delete(gameId: string): Promise<void> {
    // onDelete: Cascade — автоматически удаляет связанные Team и ScoreEvent
    await this.prisma.game.delete({ where: { id: gameId } });
  }
}
