import type { Game } from "../types";
import { store } from "../store";

// ── Интерфейс ─────────────────────────────────────────────────────────────────
// Единая контрактная точка для записи состояния игры.
// Позволяет будущим реализациям (тесты, event sourcing, аудит)
// подменять механизм сохранения без изменения gameEngine.ts.

export interface GamePersistence {
  saveGame(game: Game): Promise<void>;
}

// Минимальный интерфейс зависимости — только то, что нужно сервису.
// PersistenceService не знает о getGame, deleteGame и прочих методах store.
interface GameStore {
  setGame(game: Game): Promise<void>;
}

// ── PersistenceService ────────────────────────────────────────────────────────
// Единая точка сохранения состояния игры.
// Получает зависимости через конструктор (DI), не создаёт singleton внутри.
// Сейчас реализует простую делегацию в store.
// В будущем сюда добавятся: журналирование, автосохранение, аудит-трейл.

export class PersistenceService implements GamePersistence {
  constructor(private readonly store: GameStore) {}

  async saveGame(game: Game): Promise<void> {
    await this.store.setGame(game);
  }
}

// ── Singleton-инстанс ─────────────────────────────────────────────────────────
// Создаётся один раз при импорте модуля.
// gameEngine.ts импортирует его и не знает о деталях реализации.

export const persistenceService = new PersistenceService(store);
