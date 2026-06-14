# Анализ архитектуры и план миграции на Prisma + SQLite

---

## 1. Архитектура проекта

### Дерево файлов

```
game1/
│
├── package.json                  ← корневой: scripts dev/install:all
│
├── backend/
│   ├── package.json              ← express ^4.18, socket.io ^4.7, ts-node-dev
│   ├── tsconfig.json             ← target ES2020, module commonjs, resolveJsonModule
│   └── src/
│       ├── index.ts              ← ТОЧКА ВХОДА: HTTP + Socket.IO сервер, таймеры
│       ├── gameEngine.ts         ← ВСЯ игровая логика (чистые синхронные функции)
│       ├── store.ts              ← Map-хранилище (единственный слой "БД")
│       ├── types.ts              ← TypeScript типы (Game, Team, Theme, ...)
│       └── data/
│           └── questions.json    ← 15 тем × 5 вопросов = 75 вопросов (шаблоны)
│
├── frontend/
│   ├── package.json              ← react ^18, vite, socket.io-client, react-router-dom
│   ├── vite.config.ts            ← proxy /socket.io → localhost:3001, port 5173
│   ├── index.html                ← Inter font, root div
│   └── src/
│       ├── App.tsx               ← BrowserRouter + Routes (3 маршрута)
│       ├── socket.ts             ← singleton io(BACKEND_URL, { autoConnect: false })
│       ├── types.ts              ← PublicGameState (зеркало backend)
│       ├── main.tsx              ← ReactDOM.createRoot
│       ├── animations.css        ← @keyframes winnerGlow, fadeInUp, pulseRing
│       ├── pages/
│       │   ├── HostPage.tsx      ← /host, /host/:gameId
│       │   ├── DisplayPage.tsx   ← /display/:gameId
│       │   └── PlayerPage.tsx    ← /player/:gameId
│       ├── components/
│       │   └── GameBoard.tsx     ← сетка тем × вопросов
│       └── hooks/
│           ├── useCountdown.ts   ← countdown по deadline timestamp
│           └── useSounds.ts      ← Web Audio API buzz/correct/wrong
│
└── docs/
    ├── STATUS.md
    ├── MIGRATION_ANALYSIS.md     ← этот файл
    └── ai-brief/                 ← ТЗ и этапы разработки
```

---

## 2. Зависимости между модулями

```
index.ts
  ├── импортирует gameEngine.ts  (все 15 функций)
  ├── импортирует store.ts       (store.getGame, store.getAllGames)
  └── импортирует types.ts       (Game — для типа аргумента broadcastGameState)

gameEngine.ts
  ├── импортирует store.ts       (store.setGame — каждая функция вызывает в конце)
  ├── импортирует types.ts       (Game, Team, Theme, Question, ...)
  └── импортирует data/questions.json  (только в loadThemes() при createGame)

store.ts
  └── импортирует types.ts       (Game)

frontend/socket.ts
  └── используется во всех трёх Pages
```

### Граф зависимостей (backend)

```
questions.json
      │
      ▼
gameEngine.ts ──► store.ts ──► Map<string, Game>
      │
      ▼
index.ts (Socket.IO) ──► broadcastGameState → клиенты
```

---

## 3. Где хранится игровой state

### `store.ts` — единственная точка хранения

```typescript
const games = new Map<string, Game>();  // gameId → Game
```

Только 4 метода:
| Метод | Используется |
|---|---|
| `getGame(id)` | index.ts: перед каждым событием (15 раз) |
| `setGame(game)` | gameEngine.ts: конец каждой функции (14 вызовов) |
| `deleteGame(id)` | нигде не вызывается (мёртвый код) |
| `getAllGames()` | нигде не вызывается (мёртвый код) |

### Структура объекта `Game` (то, что лежит в Map)

```
Game {
  id, hostToken, status, currentRound
  createdAt, updatedAt

  settings: {                         ← вложенный объект (не меняется)
    maxTeams, roundsCount, themesPerRound,
    questionsPerTheme, questionTimeLimitSeconds,
    allowNegativeScores,
    roundPrices: Record<number, number[]>
  }

  teams: Team[] {                     ← мутируемый массив
    id, gameId, name, score, connected,
    joinToken, socketId, joinedAt
  }

  allThemes: Theme[] {                ← 75 вопросов, загружаются из JSON при createGame
    id, title,
    questions: Question[] {           ← статус меняется в процессе игры
      id, themeId, price, text, answer,
      type, media?, status           ← ключевое поле: AVAILABLE → OPENED → ANSWERED/BURNED
    }
  }

  selectedThemeIdsByRound: {          ← Record<roundNumber, themeId[]>
    1: ["theme-01", "theme-03", ...],
    2: [...],
    3: [...]
  }

  usedThemeIds: string[]              ← накапливается по раундам

  currentQuestionState?: {            ← временный объект, undefined между вопросами
    questionId, themeId
    openedAt, buzzerStartedAt, buzzerDeadline
    answeringTeamId?
    excludedTeamIds: string[]         ← массив, растёт при markWrong
    attempts: AnswerAttempt[]         ← лог нажатий бузера
  }

  scoreEvents: ScoreEvent[]           ← лог изменений очков (растёт)
}
```

---

## 4. Все Socket.IO события

### Backend (index.ts) — принимает от клиентов

| Событие | Откуда | Действие в gameEngine | store.setGame |
|---|---|---|---|
| `host:createGame` | HostPage | `createGame()` | ✓ |
| `host:joinGame` | HostPage | — (только чтение) | — |
| `host:startGame` | HostPage | `startGame()` | ✓ |
| `host:selectThemes` | HostPage | `selectThemes()` | ✓ |
| `host:startRound` | HostPage | `startRound()` | ✓ |
| `host:openQuestion` | HostPage | `openQuestion()` | ✓ |
| `host:markCorrect` | HostPage | `markCorrect()` | ✓ |
| `host:markWrong` | HostPage | `markWrong()` | ✓ |
| `host:closeQuestion` | HostPage | `closeQuestion()` | ✓ |
| `host:nextRound` | HostPage | `nextRound()` | ✓ |
| `host:removeTeam` | HostPage | `removeTeam()` | ✓ |
| `host:adjustScore` | HostPage | `adjustScore()` | ✓ |
| `player:join` | PlayerPage | `joinTeam()` / `reconnectTeam()` | ✓ |
| `player:buzz` | PlayerPage | `handleBuzz()` | ✓ |
| `display:join` | DisplayPage | — (только чтение) | — |
| `disconnect` (авто) | все | `setTeamDisconnected()` | ✓ |

### Таймер (setTimeout в index.ts)

```typescript
// При истечении таймера вопроса:
burnQuestion(game)      // ← gameEngine, вызывает store.setGame
broadcastGameState(game)
```

---

## 5. Все TypeScript типы

```typescript
// Перечисления (enum-like unions)
GameStatus    = "LOBBY" | "THEME_SELECTION" | "ROUND_BOARD" | "QUESTION_OPENED"
              | "BUZZER_OPEN" | "PLAYER_ANSWERING" | "ANSWER_RESULT"
              | "QUESTION_CLOSED" | "ROUND_BREAK" | "GAME_OVER"

QuestionStatus = "AVAILABLE" | "OPENED" | "ANSWERED" | "BURNED"
QuestionType   = "NORMAL" | "BAG" | "AUCTION"

// Вложенные объекты
QuestionMedia  { type: "image"|"audio"|"video", url: string }
Question       { id, themeId, price, text, answer, type, media?, status }
Theme          { id, title, questions: Question[] }
Team           { id, gameId, name, score, color?, connected, joinToken, socketId?, joinedAt }
AnswerAttempt  { teamId, questionId, buzzedAt, result?, scoreChange? }
CurrentQuestionState { questionId, themeId, openedAt, buzzerStartedAt?, buzzerDeadline?,
                       answeringTeamId?, excludedTeamIds: string[], attempts: AnswerAttempt[] }
ScoreEvent     { id, gameId, teamId, delta, reason, questionId?, createdAt }
GameSettings   { maxTeams, roundsCount, themesPerRound, questionsPerTheme,
                 questionTimeLimitSeconds, allowNegativeScores, roundPrices }
Game           { id, hostToken, status, currentRound, teams, allThemes,
                 selectedThemeIdsByRound, usedThemeIds, currentQuestionState?,
                 settings, scoreEvents, createdAt, updatedAt }

// Публичный срез (отправляется клиентам через Socket.IO)
PublicGameState { gameId, status, currentRound, teams[], availableThemes[],
                  currentRoundThemes[], currentQuestion? }
```

---

## 6. Точки входа

### Backend
```
backend/src/index.ts
  └─ httpServer.listen(3001)
       └─ io.on("connection") — весь Socket.IO слой
```

### Frontend
```
frontend/index.html → <script src="/src/main.tsx">
  └─ ReactDOM.createRoot(#root).render(<App />)
       └─ App.tsx → BrowserRouter + Routes
            ├── /display/:gameId → DisplayPage
            ├── /player/:gameId  → PlayerPage
            ├── /host/:gameId    → HostPage
            └── /host            → HostPage
```

---

## 7. Потенциальные проблемы при переходе на SQLite

### Проблема 1 — Прямая мутация объектов (критично)

Все 14 функций gameEngine.ts мутируют `game` in-place:
```typescript
// Примеры мутаций в markCorrect():
team.score += price;                    // ← мутация team внутри game.teams
q.status = "ANSWERED";                 // ← мутация question внутри game.allThemes
game.currentQuestionState = undefined; // ← мутация самого game
game.status = nextStatusAfterQuestion(game);
store.setGame(game);                   // ← один вызов "сохранения"
```

С Prisma каждая мутация = отдельный `await prisma.X.update(...)`. Нельзя просто вставить `await` в конце.

---

### Проблема 2 — gameEngine.ts полностью синхронный (критично)

```typescript
// Сейчас — синхронно:
export function markCorrect(game: Game, hostToken: string): Result { ... }

// После миграции — обязательно async:
export async function markCorrect(game: Game, hostToken: string): Promise<Result> { ... }
```

Нужно изменить сигнатуру всех 14 функций + все вызовы в index.ts.

---

### Проблема 3 — `allThemes` содержит изменяемый статус вопросов

Вопросы загружаются из JSON при каждом `createGame()` и становятся частью `Game`. Статус (`AVAILABLE → OPENED → ANSWERED/BURNED`) меняется в `game.allThemes[i].questions[j].status`.

В реляционной БД это требует отдельной таблицы:
```
GameQuestion (id, gameId, templateQuestionId, status)
```
Иначе придётся хранить весь `allThemes` как JSON-блоб.

---

### Проблема 4 — Поля с массивами в `CurrentQuestionState`

```typescript
excludedTeamIds: string[]    // ['team-abc', 'team-def']
attempts: AnswerAttempt[]    // [{ teamId, questionId, buzzedAt, result, scoreChange }]
```

Нет прямого аналога в SQLite. Два варианта:
- Хранить как `TEXT` (JSON.stringify)
- Создать таблицы `ExcludedTeam` и `AnswerAttempt`

---

### Проблема 5 — `selectedThemeIdsByRound: Record<number, string[]>`

```typescript
{ 1: ["theme-01", "theme-03", ...], 2: [...] }
```

В SQLite — только через отдельную таблицу или JSON-блоб:
```sql
CREATE TABLE selected_themes (gameId, round INTEGER, themeId, position INTEGER)
```

---

### Проблема 6 — `socketId` и `connected` — volatile поля

```typescript
team.socketId = socket.id    // теряет смысл при перезапуске сервера
team.connected = false/true  // runtime-состояние
```

При загрузке из SQLite нужно сбрасывать `connected = false` и `socketId = null` для всех команд всех незавершённых игр.

---

### Проблема 7 — `burnQuestion` вызывается из setTimeout

```typescript
const timer = setTimeout(() => {
  const game = store.getGame(gameId);    // sync
  burnQuestion(game);                    // sync
  broadcastGameState(game);              // sync
}, remaining);
```

После миграции:
```typescript
const timer = setTimeout(async () => {
  const game = await loadGameFromDB(gameId);
  await burnQuestion(game);
  broadcastGameState(game);
}, remaining);
```

Таймеры также не переживают перезапуск сервера — нужно восстанавливать их при старте.

---

### Проблема 8 — `getPublicGameState` делает сложные вычисления из `game`

```typescript
const availableThemes = game.allThemes
  .filter((t) => !game.usedThemeIds.includes(t.id))
  .map((t) => ({ id: t.id, title: t.title }));
```

Если `allThemes` и `usedThemeIds` живут в разных таблицах — нужен JOIN или несколько async запросов перед каждым broadcast.

---

### Проблема 9 — `settings.roundPrices: Record<number, number[]>`

```typescript
roundPrices: { 1: [100,200,300,400,500], 2: [...], 3: [...] }
```

Не маппится на стандартные SQL-поля. Нужен JSON-блоб или отдельная таблица.

---

## 8. Предлагаемая схема Prisma

```prisma
// prisma/schema.prisma

datasource db {
  provider = "sqlite"
  url      = "file:./svoya-igra.db"
}

generator client {
  provider = "prisma-client-js"
}

enum GameStatus {
  LOBBY
  THEME_SELECTION
  ROUND_BOARD
  QUESTION_OPENED
  BUZZER_OPEN
  PLAYER_ANSWERING
  ANSWER_RESULT
  QUESTION_CLOSED
  ROUND_BREAK
  GAME_OVER
}

enum QuestionStatus {
  AVAILABLE
  OPENED
  ANSWERED
  BURNED
}

model Game {
  id           String     @id
  hostToken    String
  status       GameStatus @default(LOBBY)
  currentRound Int        @default(1)
  createdAt    DateTime   @default(now())
  updatedAt    DateTime   @updatedAt

  // settings (сплющены в Game)
  maxTeams                 Int     @default(3)
  roundsCount              Int     @default(3)
  themesPerRound           Int     @default(5)
  questionsPerTheme        Int     @default(5)
  questionTimeLimitSeconds Int     @default(30)
  allowNegativeScores      Boolean @default(true)
  roundPricesJson          String  @default("{}") // JSON

  // сложные поля — JSON-блобы
  usedThemeIds             String  @default("[]") // JSON: string[]
  allThemesJson            String  // JSON: Theme[] (75 вопросов + их статусы)
  currentQuestionStateJson String? // JSON: CurrentQuestionState | null

  // реляции
  teams         Team[]
  scoreEvents   ScoreEvent[]
  selectedThemes SelectedTheme[]
}

model Team {
  id        String   @id
  gameId    String
  name      String
  score     Int      @default(0)
  connected Boolean  @default(false) // сбрасывается при старте сервера
  joinToken String
  socketId  String?                  // сбрасывается при старте сервера
  joinedAt  DateTime

  game        Game         @relation(fields: [gameId], references: [id])
  scoreEvents ScoreEvent[]
}

model SelectedTheme {
  id      String @id @default(cuid())
  gameId  String
  round   Int
  themeId String
  position Int   @default(0)

  game Game @relation(fields: [gameId], references: [id])

  @@unique([gameId, round, themeId])
}

model ScoreEvent {
  id         String   @id
  gameId     String
  teamId     String
  delta      Int
  reason     String   // "CORRECT_ANSWER" | "WRONG_ANSWER" | "MANUAL_ADJUSTMENT"
  questionId String?
  createdAt  DateTime @default(now())

  game Game @relation(fields: [gameId], references: [id])
  team Team @relation(fields: [teamId], references: [id])
}

// Шаблоны вопросов (глобальные, не зависят от игры)
model QuestionTemplate {
  id        String @id
  themeId   String
  price     Int
  text      String
  answer    String
  type      String @default("NORMAL")
  mediaType String?
  mediaUrl  String?

  theme ThemeTemplate @relation(fields: [themeId], references: [id])
}

model ThemeTemplate {
  id        String             @id
  title     String
  questions QuestionTemplate[]
}
```

> **Примечание:** `allThemesJson` хранит весь массив тем с изменяемыми статусами вопросов как JSON-блоб. Это компромисс между сложностью миграции и чистотой схемы. Полностью реляционный вариант потребовал бы таблицы `GameQuestion` с `status` на каждый вопрос в каждой игре.

---

## 9. План миграции (пошагово)

### Этап 0 — Подготовка (не трогать gameEngine.ts)

```
1. npm install prisma @prisma/client --prefix backend
2. npx prisma init --datasource-provider sqlite
3. Создать schema.prisma (см. выше)
4. npx prisma migrate dev --name init
5. Создать backend/src/db.ts — singleton PrismaClient
```

---

### Этап 1 — Заменить store.ts

Текущий `store.ts` (10 строк) заменяется на async-обёртку над Prisma:

```typescript
// backend/src/store.ts (новый)
import { PrismaClient } from "@prisma/client";
import type { Game } from "./types";

const prisma = new PrismaClient();

export const store = {
  async getGame(id: string): Promise<Game | undefined> {
    const row = await prisma.game.findUnique({ where: { id }, include: { teams: true, scoreEvents: true, selectedThemes: true } });
    if (!row) return undefined;
    return deserializeGame(row);  // JSON.parse полей-блобов
  },

  async setGame(game: Game): Promise<void> {
    await prisma.game.upsert({
      where: { id: game.id },
      update: serializeGame(game),
      create: serializeGame(game),
    });
    // Sync teams
    // Sync scoreEvents
    // ...
  },
};
```

---

### Этап 2 — Сделать gameEngine.ts async

Каждая функция получает `async` + `await store.setGame()`:

```typescript
// Было:
export function markCorrect(game: Game, hostToken: string): Result { ... }

// Стало:
export async function markCorrect(game: Game, hostToken: string): Promise<Result> {
  // ... логика без изменений ...
  await store.setGame(game);   // ← добавить await везде
  return ok();
}
```

Список функций для изменения:
- `joinTeam`, `reconnectTeam`, `setTeamDisconnected`
- `createGame`, `startGame`, `selectThemes`, `startRound`
- `openQuestion`, `handleBuzz`, `markCorrect`, `markWrong`
- `closeQuestion`, `nextRound`, `burnQuestion`
- `removeTeam`, `adjustScore`

---

### Этап 3 — Обновить index.ts

Все Socket.IO обработчики становятся `async`:

```typescript
// Было:
socket.on("host:markCorrect", (payload) => {
  const game = store.getGame(payload.gameId);
  const result = markCorrect(game, payload.hostToken);
  broadcastGameState(game);
});

// Стало:
socket.on("host:markCorrect", async (payload) => {
  const game = await store.getGame(payload.gameId);
  const result = await markCorrect(game, payload.hostToken);
  broadcastGameState(game);
});
```

---

### Этап 4 — Восстановление таймеров при старте

```typescript
// backend/src/index.ts (добавить при старте сервера)
async function restoreTimers() {
  const activeGames = await prisma.game.findMany({
    where: { status: { in: ["BUZZER_OPEN"] } }
  });
  for (const game of activeGames) {
    const g = await store.getGame(game.id);
    if (g?.currentQuestionState?.buzzerDeadline) {
      startBuzzerTimer(g.id, g.currentQuestionState.buzzerDeadline);
    }
  }
}
// httpServer.listen(PORT, () => { restoreTimers(); });
```

---

### Этап 5 — Сброс volatile полей при старте

```typescript
// При старте — сбросить socketId и connected для всех команд
await prisma.team.updateMany({
  data: { connected: false, socketId: null }
});
```

---

### Этап 6 — Сид данных вопросов

Вопросы из `questions.json` перенести в таблицы `ThemeTemplate` / `QuestionTemplate`:

```typescript
// prisma/seed.ts
import { PrismaClient } from "@prisma/client";
import questionsData from "../backend/src/data/questions.json";

const prisma = new PrismaClient();

async function main() {
  for (const theme of questionsData.themes) {
    await prisma.themeTemplate.upsert({
      where: { id: theme.id },
      update: {},
      create: {
        id: theme.id,
        title: theme.title,
        questions: { create: theme.questions.map(q => ({ id: q.id, price: q.price, text: q.text, answer: q.answer, type: q.type })) }
      }
    });
  }
}
main();
```

---

## 10. Сводная таблица — что придётся менять

| Файл | Сложность | Что меняется |
|---|---|---|
| `store.ts` | 🔴 высокая | Полная замена: Map → Prisma async CRUD |
| `gameEngine.ts` | 🔴 высокая | Все функции → async, await store.setGame |
| `index.ts` | 🟡 средняя | Все socket.on → async, await store.getGame, await engine functions |
| `types.ts` | 🟢 низкая | Не меняется (TypeScript типы остаются) |
| `data/questions.json` | 🟢 низкая | Используется только для seed, потом можно удалить |
| `frontend/*` | 🟢 нет | Не меняется — frontend работает через Socket.IO |
| `prisma/schema.prisma` | — | Новый файл |
| `prisma/seed.ts` | — | Новый файл |

---

## 11. Рекомендация по стратегии

### Быстрый путь (2–3 дня) — JSON-блобы

Хранить `allThemesJson` и `currentQuestionStateJson` как JSON в SQLite. Только `teams`, `scoreEvents`, `selectedThemes` — нормальные таблицы. Практически не меняет gameEngine.ts логику, только добавляет async и сериализацию/десериализацию.

### Чистый путь (5–7 дней) — полностью реляционный

Создать `GameQuestion` с per-game `status`, убрать JSON-блобы, сделать правильные JOIN-запросы в `getPublicGameState`. Правильно с точки зрения SQL, но требует значительного переписывания gameEngine.ts.

**Для текущего MVP рекомендуется быстрый путь.** Чистый путь оправдан только если планируется аналитика по вопросам (кто и сколько раз ошибся на каком вопросе).
