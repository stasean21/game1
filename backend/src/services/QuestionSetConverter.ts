import { PrismaClient } from "@prisma/client";
import type { Theme, Question, QuestionType } from "../types";
import { QuestionSetRepository } from "../repositories/QuestionSetRepository";

// ── QuestionSetConverter ──────────────────────────────────────────────────────
//
// Преобразует QuestionSet (библиотека контента) в формат Theme[],
// совместимый с Game.allThemes. Пока НЕ используется внутри createGame() —
// только подготовка для следующего этапа (Пользователь → QuestionSet → GameSession).

export class QuestionSetConverter {
  private readonly questionSetRepository: QuestionSetRepository;

  constructor(prisma: PrismaClient) {
    this.questionSetRepository = new QuestionSetRepository(prisma);
  }

  // Конвертирует QuestionSet в Theme[] для Game.allThemes.
  // Возвращает null, если набор не найден.
  async createGameContent(questionSetId: string): Promise<Theme[] | null> {
    const set = await this.questionSetRepository.findById(questionSetId);
    if (!set) return null;

    return set.themes.map((theme): Theme => ({
      id: theme.id,
      title: theme.title,
      questions: theme.questions.map((q): Question => ({
        id: q.id,
        themeId: theme.id,
        price: q.price,
        text: q.text,
        answer: q.answer,
        type: (q.type as QuestionType) ?? "NORMAL",
        status: "AVAILABLE",
        mediaType: q.mediaType,
        mediaUrl: q.mediaUrl,
        media: q.mediaType && q.mediaUrl ? { type: q.mediaType, url: q.mediaUrl } : undefined,
      })),
    }));
  }
}
