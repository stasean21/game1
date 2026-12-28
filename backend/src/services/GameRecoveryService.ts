import {closeWriting} from "../final";
import type { Game } from "../types";
import type { GamePersistence } from "./PersistenceService";

// ── Зависимости ───────────────────────────────────────────────────────────────
// Минимальные интерфейсы — сервис не знает о деталях реализации.

interface GameStore {
  getAllGames(): Promise<Game[]>;
}

// Функция запуска таймера бузера — из index.ts через DI.
type StartTimerFn = (gameId: string, deadline: number) => void;

// Функция сжигания вопроса — из gameEngine.ts через DI.
type BurnQuestionFn = (game: Game) => Promise<void>;

// ── GameRecoveryService ───────────────────────────────────────────────────────
// Восстанавливает состояние незавершённых игр после рестарта сервера.
//
// Что делает:
//   1. Загружает все игры из БД.
//   2. Пропускает GAME_OVER (завершены, нечего восстанавливать).
//   3. Для каждой активной игры сбрасывает volatile-поля команд.
//   4. Если игра в BUZZER_OPEN с дедлайном — восстанавливает таймер
//      или немедленно сжигает вопрос, если дедлайн уже прошёл.
//
// Что НЕ делает:
//   - Не создаёт новых Socket.IO событий.
//   - Не меняет игровую логику.
//   - Не трогает Prisma schema.

export class GameRecoveryService {
  constructor(
    private readonly store: GameStore,
    private readonly persistenceService: GamePersistence,
    private readonly startBuzzerTimer: StartTimerFn,
    private readonly burnQuestion: BurnQuestionFn
  ) {}

  async recoverGames(): Promise<void> {
    const all = await this.store.getAllGames();
    const active = all.filter((g) => g.status !== "GAME_OVER");

    console.log(
      `[recovery] ${all.length} game(s) in DB — ${active.length} active, ${all.length - active.length} skipped (GAME_OVER)`
    );

    for (const game of active) {
      await this.recoverGame(game);
    }

    console.log("[recovery] Complete");
  }

  private async recoverGame(game: Game): Promise<void> {
    console.log(
      `[recovery] Game ${game.id} — status: ${game.status}, teams: ${game.teams.length}`
    );

    // ── 1. Сбросить volatile-поля команд ────────────────────────────────────
    // Старые socket.id не существуют после рестарта.
    // Игроки переподключатся сами через existingTeamId + joinToken.
    for (const team of game.teams) {
      team.connected = false;
      team.socketId = undefined;
      for(const m of team.roster?.members??[])m.socketId=undefined;
    }
    if(game.status==="FINAL" && game.final?.phase==="writing" && game.final.deadline){
      if(game.final.deadline<=Date.now())closeWriting(game);
      else this.startBuzzerTimer(game.id,game.final.deadline);
    }
    await this.persistenceService.saveGame(game);

    // ── 2. Восстановить таймер вопроса (только BUZZER_OPEN) ─────────────────
    // В PLAYER_ANSWERING таймер уже был остановлен при нажатии бузера.
    // В других статусах таймер не запущен.
    if (game.status !== "BUZZER_OPEN") return;

    const deadline = game.currentQuestionState?.buzzerDeadline;
    if (!deadline) return;

    const remaining = deadline - Date.now();

    if (remaining > 0) {
      // Дедлайн ещё не наступил — восстанавливаем setTimeout
      console.log(
        `[recovery] Restoring buzzer timer for game ${game.id} (${Math.round(remaining / 1000)}s remaining)`
      );
      this.startBuzzerTimer(game.id, deadline);
    } else {
      // Дедлайн уже прошёл — сжигаем вопрос немедленно
      console.log(
        `[recovery] Buzzer deadline already passed for game ${game.id} — burning question`
      );
      // burnQuestion сохраняет игру через persistenceService внутри
      await this.burnQuestion(game);
    }
  }
}
