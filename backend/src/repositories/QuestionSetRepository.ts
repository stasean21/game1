import { PrismaClient, Prisma } from "@prisma/client";

// ── Типы ──────────────────────────────────────────────────────────────────────

export type QuestionTemplateData = {
  id: string;
  price: number;
  text: string;
  answer: string;
  type: string;
  mediaType?: "image" | "audio" | "video";
  mediaUrl?: string;
  sortOrder: number;
};

export type ThemeTemplateData = {
  id: string;
  title: string;
  sortOrder: number;
  questions: QuestionTemplateData[];
};

export type QuestionSetData = {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  isPublic: boolean;
  forkCount: number;
  playCount: number;
  themes: ThemeTemplateData[];
};

export type QuestionSetLibraryItem = {
  id: string;
  title: string;
  description: string;
  ownerName: string;
  themesCount: number;
  questionsCount: number;
  forkCount: number;
  playCount: number;
  createdAt: number;
};

// Входные данные для create()/update() — id опциональны, генерируются репозиторием
export type QuestionTemplateInput = Omit<QuestionTemplateData, "id" | "sortOrder"> & {
  id?: string;
  sortOrder?: number;
};
export type ThemeTemplateInput = Omit<ThemeTemplateData, "id" | "sortOrder" | "questions"> & {
  id?: string;
  sortOrder?: number;
  questions: QuestionTemplateInput[];
};
export type QuestionSetInput = {
  title: string;
  description?: string;
  isPublic?: boolean;
  themes: ThemeTemplateInput[];
};

// ── Prisma row types ──────────────────────────────────────────────────────────

type PrismaQuestionSetRow = Prisma.QuestionSetGetPayload<{
  include: { themes: { include: { questions: true } } };
}>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deserialize(row: PrismaQuestionSetRow): QuestionSetData {
  return {
    id: row.id,
    ownerId: row.ownerId,
    title: row.title,
    description: row.description,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    isPublic: row.isPublic,
    forkCount: row.forkCount,
    playCount: row.playCount,
    themes: [...row.themes]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((theme) => ({
        id: theme.id,
        title: theme.title,
        sortOrder: theme.sortOrder,
        questions: [...theme.questions]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((q) => ({
            id: q.id,
            price: q.price,
            text: q.text,
            answer: q.answer,
            type: q.type,
            mediaType: (q.mediaType ?? undefined) as "image" | "audio" | "video" | undefined,
            mediaUrl: q.mediaUrl ?? undefined,
            sortOrder: q.sortOrder,
          })),
      })),
  };
}

const INCLUDE = { themes: { include: { questions: true } } } as const;

// ── QuestionSetRepository ────────────────────────────────────────────────────

export class QuestionSetRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(ownerId: string, input: QuestionSetInput): Promise<QuestionSetData> {
    const now = BigInt(Date.now());
    const id = genId();

    await this.prisma.questionSet.create({
      data: {
        id,
        ownerId,
        title: input.title,
        description: input.description ?? "",
        isPublic: input.isPublic ?? false,
        createdAt: now,
        updatedAt: now,
        themes: {
          create: input.themes.map((theme, themeIdx) => ({
            id: theme.id ?? genId(),
            title: theme.title,
            sortOrder: theme.sortOrder ?? themeIdx,
            questions: {
              create: theme.questions.map((q, qIdx) => ({
                id: q.id ?? genId(),
                price: q.price,
                text: q.text,
                answer: q.answer,
                type: q.type ?? "NORMAL",
                mediaType: q.mediaType ?? null,
                mediaUrl: q.mediaUrl ?? null,
                sortOrder: q.sortOrder ?? qIdx,
              })),
            },
          })),
        },
      },
    });

    const created = await this.findById(id);
    if (!created) throw new Error("Failed to create question set");
    return created;
  }

  // Полная замена набора: пересоздаёт темы и вопросы
  async update(id: string, input: QuestionSetInput): Promise<QuestionSetData> {
    const now = BigInt(Date.now());

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.questionSet.findUnique({ where: { id } });
      if (!existing) throw new Error(`QuestionSet "${id}" not found`);

      // Удаляем старые темы (cascade удалит вопросы) и пересоздаём
      await tx.themeTemplate.deleteMany({ where: { questionSetId: id } });

      await tx.questionSet.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description ?? "",
          ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
          updatedAt: now,
          themes: {
            create: input.themes.map((theme, themeIdx) => ({
              id: theme.id ?? genId(),
              title: theme.title,
              sortOrder: theme.sortOrder ?? themeIdx,
              questions: {
                create: theme.questions.map((q, qIdx) => ({
                  id: q.id ?? genId(),
                  price: q.price,
                  text: q.text,
                  answer: q.answer,
                  type: q.type ?? "NORMAL",
                  mediaType: q.mediaType ?? null,
                  mediaUrl: q.mediaUrl ?? null,
                  sortOrder: q.sortOrder ?? qIdx,
                })),
              },
            })),
          },
        },
      });
    });

    const updated = await this.findById(id);
    if (!updated) throw new Error("Failed to update question set");
    return updated;
  }

  async findById(id: string): Promise<QuestionSetData | null> {
    const row = await this.prisma.questionSet.findUnique({
      where: { id },
      include: INCLUDE,
    });
    return row ? deserialize(row) : null;
  }

  async findAll(): Promise<QuestionSetData[]> {
    const rows = await this.prisma.questionSet.findMany({
      include: INCLUDE,
      orderBy: { updatedAt: "desc" },
    });
    return rows.map(deserialize);
  }

  async findByOwner(ownerId: string): Promise<QuestionSetData[]> {
    const rows = await this.prisma.questionSet.findMany({
      where: { ownerId },
      include: INCLUDE,
      orderBy: { updatedAt: "desc" },
    });
    return rows.map(deserialize);
  }

  async delete(id: string): Promise<void> {
    // onDelete: Cascade — удаляет связанные ThemeTemplate и QuestionTemplate
    await this.prisma.questionSet.delete({ where: { id } });
  }

  // ── Этап 17: публичная библиотека ────────────────────────────────────────

  // Только опубликованные наборы (isPublic = true), с именем автора.
  async findPublic(): Promise<QuestionSetLibraryItem[]> {
    const rows = await this.prisma.questionSet.findMany({
      where: { isPublic: true },
      include: { ...INCLUDE, owner: true },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      ownerName: row.owner.displayName,
      themesCount: row.themes.length,
      questionsCount: row.themes.reduce((sum, t) => sum + t.questions.length, 0),
      forkCount: row.forkCount,
      playCount: row.playCount,
      createdAt: Number(row.createdAt),
    }));
  }

  // Полный набор, только если он опубликован.
  async findPublicById(id: string): Promise<QuestionSetData | null> {
    const row = await this.prisma.questionSet.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (!row || !row.isPublic) return null;
    return deserialize(row);
  }

  // Копирует чужой набор себе: новый id, ownerId = newOwnerId, isPublic = false,
  // forkCount/playCount = 0. Увеличивает forkCount исходного набора.
  async fork(sourceId: string, newOwnerId: string): Promise<QuestionSetData> {
    const source = await this.prisma.questionSet.findUnique({
      where: { id: sourceId },
      include: INCLUDE,
    });
    if (!source || !source.isPublic) throw new Error("Набор не найден");

    const now = BigInt(Date.now());
    const newId = genId();

    await this.prisma.$transaction(async (tx) => {
      await tx.questionSet.create({
        data: {
          id: newId,
          ownerId: newOwnerId,
          title: source.title,
          description: source.description,
          createdAt: now,
          updatedAt: now,
          isPublic: false,
          themes: {
            create: source.themes.map((theme) => ({
              id: genId(),
              title: theme.title,
              sortOrder: theme.sortOrder,
              questions: {
                create: theme.questions.map((q) => ({
                  id: genId(),
                  price: q.price,
                  text: q.text,
                  answer: q.answer,
                  type: q.type,
                  mediaType: q.mediaType ?? null,
                  mediaUrl: q.mediaUrl ?? null,
                  sortOrder: q.sortOrder,
                })),
              },
            })),
          },
        },
      });

      await tx.questionSet.update({
        where: { id: sourceId },
        data: { forkCount: { increment: 1 } },
      });
    });

    const created = await this.findById(newId);
    if (!created) throw new Error("Failed to fork question set");
    return created;
  }

  async incrementPlayCount(id: string): Promise<void> {
    await this.prisma.questionSet.update({
      where: { id },
      data: { playCount: { increment: 1 } },
    });
  }
}
