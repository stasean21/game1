# AI_STATE — состояние проекта для новых чатов

Этот файл нужно обновлять после каждого этапа.
При начале нового чата сначала прочитай этот файл, а потом файлы из `docs/ai-brief/`.

---

## Текущий этап

**Завершён: Этапы 13+14** — финальный экран с анимацией победителя, звуки, удаление команды, корректировка очков.
**Статус:** MVP полностью реализован. Все игровые этапы 1–14 завершены.

---

## Что уже сделано

### Этап 1 — каркас проекта ✅
- `frontend/` — React + Vite + TypeScript, порт 5173
- `backend/` — Node.js + Express + Socket.IO + TypeScript, порт 3001
- Три страницы: `/display/:gameId`, `/player/:gameId`, `/host/:gameId`
- Endpoint `GET /health`
- Socket.IO соединение frontend → backend
- Корневой `package.json` с `concurrently` для запуска обоих серверов одной командой

### Этап 2 — создание игры и общий экран ✅
- Типы данных: `Game`, `Team`, `Theme`, `Question`, `PublicGameState` и др. — `backend/src/types.ts`
- In-memory хранилище — `backend/src/store.ts`
- Игровой движок — `backend/src/gameEngine.ts`: `createGame()`, `getPublicGameState()`
- Socket.IO обработчики в `backend/src/index.ts`:
  - `host:createGame` → создаёт игру, возвращает `{ gameId, hostToken }` через callback
  - `host:joinGame` → проверяет hostToken, добавляет в комнату, отправляет `game:state`
  - `display:join` → добавляет в комнату, отправляет `game:state`
- `frontend/src/types.ts` — `PublicGameState` для TypeScript
- `HostPage` — кнопка «Создать игру», после создания редирект на `/host/:gameId`, показ статуса LOBBY и команд
- `DisplayPage` — QR-код (`qrcode.react`), код игры, три слота команд
- `hostToken` сохраняется в `localStorage` под ключом `hostToken_{gameId}`
- `vite dev` запускается с флагом `--host` (для доступа с телефонов по LAN)

### Этап 3 — подключение игроков ✅
- `joinTeam()`, `reconnectTeam()`, `setTeamDisconnected()` в `gameEngine.ts`
- `socketTeamMap` в `index.ts` — отслеживает socket → команда для обработки disconnect
- `player:join` обработчик: новый вход + переподключение по `existingTeamId`/`joinToken`
- При disconnect команда помечается как `connected: false`, рассылается `game:state`
- `PlayerPage` — форма входа (`JoinForm`) и игровая панель (`PlayerView`) в одном файле
- `teamId` и `joinToken` сохраняются в `localStorage` под ключами `teamId_{gameId}` / `joinToken_{gameId}`
- При обновлении страницы — автоматическое переподключение через `player:join` с токенами
- Если токен протух (сервер перезапустился) — localStorage очищается, показывается форма входа
- Кнопка «+ Тестовая команда» в HostPage (LOBBY) — эмитирует `player:join` от имени ведущего

### Этап 4 — старт игры и выбор тем ✅
- `backend/src/data/questions.json` — 20 тем × 5 вопросов, загружаются при `createGame()`
- `startGame()` — `LOBBY` → `THEME_SELECTION`, требует ≥1 команды
- `selectThemes()` — сохраняет текущий выбор (0–5 тем), вызывается при каждом клике, рассылает `game:state`
- `startRound()` — проверяет что выбрано ровно 5, добавляет в `usedThemeIds`, переходит в `ROUND_BOARD`
- `HostPage` — кнопка «Начать игру» (активна при ≥1 команде), интерактивная сетка тем с подсветкой, кнопка «Начать раунд» (активна при 5 выбранных)
- `DisplayPage` — экран выбора тем с сеткой доступных тем и real-time подсветкой выбранных

### Этап 5 — игровое поле 5×5 ✅
- `frontend/src/components/GameBoard.tsx` — переиспользуемый компонент: очки команд, номер раунда, сетка 5×5, hover + клик на ячейку
- Ячейки: доступная (тёмно-синяя + жёлтая цена), открытая (синяя с обводкой), использованная (чёрная, без цены)
- `DisplayPage` — `ROUND_BOARD` → `GameBoard` (без клика)
- `HostPage` — `ROUND_BOARD` → `GameBoard` (с кликом → `host:openQuestion`)

### Этапы 13+14 — финал и полировка ✅
- `removeTeam(game, hostToken, teamId)` — удаление команды только из LOBBY
- `adjustScore(game, hostToken, teamId, delta)` — ручная корректировка очков, любой delta, пишет в `scoreEvents`
- `host:removeTeam` и `host:adjustScore` в `index.ts`
- `HostPage LOBBY`: кнопка × рядом с каждой командой (удаление)
- `HostPage`: панель «Корректировка очков» (−100 / +100 на команду) в ROUND_BOARD, ROUND_BREAK, GAME_OVER
- `frontend/src/hooks/useSounds.ts` — Web Audio API: `playBuzz` (square wave), `playCorrect` (ascending 3 ноты), `playWrong` (descending sawtooth)
- `DisplayPage` + `PlayerPage`: слушают переходы состояний → воспроизводят звуки без файлов
- `frontend/src/animations.css` — `@keyframes winnerGlow` и `fadeInUp`; на GAME_OVER экране имя победителя пульсирует золотым светом
- Звуки: buzz (BUZZER_OPEN→PLAYER_ANSWERING), correct (счёт вырос), wrong (счёт упал)
- AudioContext создаётся лениво; resume() вызывается на первый click/touchstart (обход autoplay policy)

### Этап 10+11 — таймер (уже был), закрытие вопроса, перерыв, финал ✅
- Этап 10 (таймер) был реализован в 6+7: `questionTimers`, `burnQuestion`, `buzzerDeadline`, отображение на всех экранах
- `closeQuestion(game, hostToken)` — сжигает вопрос вручную (BUZZER_OPEN или PLAYER_ANSWERING), без изменения очков
- `nextRound(game, hostToken)` — ROUND_BREAK → `currentRound += 1` → THEME_SELECTION
- `host:closeQuestion` и `host:nextRound` в `index.ts`
- `HostPage`: кнопка «Пропустить вопрос» при BUZZER_OPEN; экран ROUND_BREAK (итоги + «Раунд N — Выбор тем →»); экран GAME_OVER (победитель + «Новая игра»)
- `DisplayPage`: экран ROUND_BREAK (итоги раунда, sorted scoreboard); экран GAME_OVER (медали, winner highlight)
- `PlayerPage`: GAME_OVER — показывает место игрока + финальное табло со всеми командами
- Полный цикл 3 раундов работает: `roundsCount: 3`, `nextStatusAfterQuestion` проверяет `currentRound < roundsCount`

### Этап 8 — оценка ответа, очки, повторная попытка ✅
- `markCorrect(game, hostToken)` — добавляет `price` к счёту команды, вопрос → `ANSWERED`, статус → `ROUND_BOARD`/`ROUND_BREAK`/`GAME_OVER`
- `markWrong(game, hostToken)` — вычитает `price`, команда → `excludedTeamIds`, `answeringTeamId = undefined`
  - Если все команды в `excludedTeamIds` → вопрос → `BURNED`, статус → `ROUND_BOARD`
  - Иначе → статус → `BUZZER_OPEN` с новым дедлайном 30с (свежее время для оставшихся)
- `host:markCorrect` и `host:markWrong` обработчики в `index.ts`; `markWrong` перезапускает таймер если бузер снова открыт
- `scoreEvents` пополняются с причиной `CORRECT_ANSWER` / `WRONG_ANSWER`
- Поле `answer` добавлено в `PublicGameState.currentQuestion` — ведущий видит правильный ответ
- `HostPage`: кнопки «✓ Правильно» (зелёная) и «✗ Неправильно» (красная) активны, показывают правильный ответ под текстом вопроса

### Этап 6+7 — открытие вопроса, бузер, определение первого ✅
- **Изменение от спека:** `openQuestion` сразу переходит в `BUZZER_OPEN` (без отдельного шага `host:openBuzzers`)
- `openQuestion()` в `gameEngine.ts` — ставит статус `BUZZER_OPEN`, устанавливает `buzzerStartedAt` и `buzzerDeadline = now + 30000`
- `handleBuzz()` — 8 серверных проверок (статус, deadline, excludedTeamIds, answeringTeamId), ставит `PLAYER_ANSWERING`
- `burnQuestion()` — переводит вопрос в `BURNED`, вызывает `nextStatusAfterQuestion()`
- `isRoundComplete()` — проверяет все вопросы текущего раунда на `ANSWERED`/`BURNED`
- `nextStatusAfterQuestion()` — возвращает `ROUND_BOARD`, `ROUND_BREAK` или `GAME_OVER`
- `questionTimers` (Map в `index.ts`) — сервер-сайд таймер 30с; при срабатывании сжигает вопрос и рассылает `game:state`
- `startBuzzerTimer` / `clearBuzzerTimer` в `index.ts`
- `player:buzz` обработчик — вызывает `handleBuzz`, при успехе очищает таймер и рассылает состояние
- `host:openQuestion` обработчик — запускает `openQuestion` + таймер
- `frontend/src/hooks/useCountdown.ts` — хук для таймера (обновляет каждые 250мс)
- `DisplayPage`: `BUZZER_OPEN` → вопрос + кольцо-таймер (белый→жёлтый≤10с→красный≤5с); `PLAYER_ANSWERING` → бейдж «Отвечает»
- `HostPage`: `BUZZER_OPEN` → вопрос + таймер в углу; `PLAYER_ANSWERING` → имя команды + заглушки «✓ Правильно (Этап 8)» / «✗ Неправильно (Этап 8)»
- `PlayerPage`: кнопка «ОТВЕТИТЬ» подключена к `player:buzz`; зелёное свечение при `enabled`; таймер при `BUZZER_OPEN`; корректные надписи по всем состояниям

---

## Структура файлов

```
game1/
├── package.json            ← concurrently: запускает оба сервера
├── docs/ai-brief/          ← ТЗ и этот файл
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts        ← Express + Socket.IO + все обработчики + questionTimers
│       ├── types.ts        ← все типы игры
│       ├── store.ts        ← Map<string, Game>
│       ├── gameEngine.ts   ← вся игровая логика
│       └── data/
│           └── questions.json  ← 20 тем × 5 вопросов
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts      ← proxy /socket.io → 3001, --host включён
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx         ← BrowserRouter, три маршрута
        ├── socket.ts       ← singleton io("", { autoConnect: false })
        ├── types.ts        ← PublicGameState для клиента
        ├── hooks/
        │   └── useCountdown.ts  ← хук таймера обратного отсчёта
        ├── components/
        │   └── GameBoard.tsx    ← переиспользуемая доска 5×5
        └── pages/
            ├── DisplayPage.tsx  ← общий экран (LOBBY→GAME_OVER)
            ├── PlayerPage.tsx   ← телефон игрока
            └── HostPage.tsx     ← панель ведущего
```

---

## Команды запуска

**Из корня (рекомендуется):**
```bash
cd game1
npm run dev
```
Запускает backend (порт 3001) и frontend (порт 5173) одновременно через `concurrently`.

**Раздельно:**
```bash
# Терминал 1
cd game1/backend && npm run dev

# Терминал 2
cd game1/frontend && npm run dev
```

Backend: http://localhost:3001  
Frontend: http://localhost:5173 (localhost) / http://192.168.x.x:5173 (телефон)

---

## Ключевые архитектурные правила

- Сервер — единственный источник правды. Вся логика в `gameEngine.ts`.
- Очки считаются только на сервере.
- Первый нажавший = первый socket-сигнал, дошедший до сервера.
- Все изменения состояния → `io.to('game:{gameId}').emit('game:state', publicState)`.
- Клиенты отображают только то, что пришло в `game:state`.
- Ведущий аутентифицируется по `hostToken` (хранится в localStorage).
- Игроки аутентифицируются по `joinToken` (хранится в localStorage).
- `socket.ts` использует URL `""` → Vite proxy → backend; работает с телефона по LAN.

---

## Socket.IO события

| Событие | Кто шлёт | Статус |
|---|---|---|
| `host:createGame` | Ведущий | ✅ |
| `host:joinGame` | Ведущий | ✅ |
| `display:join` | Общий экран | ✅ |
| `game:state` | Сервер → все | ✅ |
| `player:join` | Игрок | ✅ |
| `player:buzz` | Игрок | ✅ |
| `host:startGame` | Ведущий | ✅ |
| `host:selectThemes` | Ведущий | ✅ |
| `host:startRound` | Ведущий | ✅ |
| `host:openQuestion` | Ведущий | ✅ |
| `host:openBuzzers` | — | ❌ убрано (объединено с openQuestion) |
| `host:markCorrect` | Ведущий | ✅ |
| `host:markWrong` | Ведущий | ✅ |
| `host:closeQuestion` | Ведущий | ✅ |
| `host:nextRound` | Ведущий | ✅ |

---

## Известные проблемы

- `npm audit` показывает 2 moderate warnings во фронтенде — не блокируют запуск.
- MVP полностью реализован. Дальнейшее — доработки по желанию.

---

## Статус: MVP завершён

Все этапы 1–14 реализованы. Полный игровой цикл:
`LOBBY → THEME_SELECTION → ROUND_BOARD → BUZZER_OPEN → PLAYER_ANSWERING → ROUND_BOARD → ... → ROUND_BREAK → THEME_SELECTION (×3) → GAME_OVER`

Возможные улучшения за пределами MVP:
- Медиа-вопросы (картинки, аудио)
- Вопросы типа «Кот в мешке» и «Аукцион»
- Постоянное хранилище (Redis / база данных)
- Анимации переходов между экранами
