import { PrismaClient } from "@prisma/client";
import type { Question } from "../types";
import { GameRepository } from "./GameRepository";

// ── QuestionRepository ────────────────────────────────────────────────────────
//
// Вопросы хранятся внутри Game.allThemesJson (JSON-блоб).
// Отдельной таблицы Question ещё не существует.
//
// QuestionRepository — адаптер-переходник:
//   - читает/пишет вопросы через GameRepository
//   - подготавливает API, который останется стабильным после нормализации схемы
//     (когда появится отдельная таблица Question)
//
// DI: получает PrismaClient, внутри создаёт GameRepository.

const VALID_MEDIA_TYPES = new Set<string>(["image", "audio", "video"]);

export class QuestionRepository {
  private readonly gameRepository: GameRepository;

  constructor(private readonly prisma: PrismaClient) {
    this.gameRepository = new GameRepository(prisma);
  }

  // Найти вопрос по ID внутри конкретной игры.
  // Возвращает null, если игра или вопрос не найдены.
  async findQuestion(gameId: string, questionId: string): Promise<Question | null> {
    const game = await this.gameRepository.findById(gameId);
    if (!game) return null;

    for (const theme of game.allThemes) {
      const question = theme.questions.find((q) => q.id === questionId);
      if (question) return question;
    }

    return null;
  }

  // Обновить вопрос (например, сменить status: AVAILABLE → ANSWERED).
  // Находит вопрос по question.id, заменяет его и сохраняет всю игру.
  // Бросает ошибку, если игра или вопрос не существуют.
  async updateQuestion(gameId: string, question: Question): Promise<void> {
    if (
      question.mediaType !== undefined &&
      !VALID_MEDIA_TYPES.has(question.mediaType)
    ) {
      throw new Error(
        `Invalid mediaType "${question.mediaType}". Allowed values: image, audio, video.`
      );
    }

    const game = await this.gameRepository.findById(gameId);
    if (!game) {
      throw new Error(`Game "${gameId}" not found`);
    }

    let found = false;
    for (const theme of game.allThemes) {
      const idx = theme.questions.findIndex((q) => q.id === question.id);
      if (idx !== -1) {
        theme.questions[idx] = question;
        found = true;
        break;
      }
    }

    if (!found) {
      throw new Error(`Question "${question.id}" not found in game "${gameId}"`);
    }

    await this.gameRepository.update(game);
  }
}
