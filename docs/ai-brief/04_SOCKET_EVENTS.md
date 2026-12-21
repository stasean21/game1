# Socket.IO события

Все ключевые действия идут через Socket.IO.

## Главный принцип

После каждого изменения сервер рассылает всем клиентам комнаты актуальное состояние:

```txt
game:state
```

Клиенты не должны сами рассчитывать очки или важные состояния.

## Комнаты Socket.IO

Для каждой игры использовать комнату:

```txt
game:{gameId}
```

Пример:

```ts
socket.join(`game:${gameId}`);
io.to(`game:${gameId}`).emit("game:state", publicState);
```

## События от ведущего

### host:createGame

Создать игру.

Payload:

```ts
type HostCreateGamePayload = {
  title?: string;
  allThemes?: Theme[];
};
```

Response/callback:

```ts
type HostCreateGameResponse = {
  gameId: string;
  hostToken: string;
};
```

### host:joinGame

Ведущий подключается к существующей игре.

```ts
type HostJoinGamePayload = {
  gameId: string;
  hostToken: string;
};
```

### host:startGame

Перевести игру из `LOBBY` в `THEME_SELECTION`. Проверяются хотя бы одна команда, редакция набора при её передаче и заполненность полей всех раундов.

```ts
type HostStartGamePayload = {
  revision?: string; // Из GET или PUT редактора
  gameId: string;
  hostToken: string;
};
```

### host:selectThemes

Выбрать 5 тем для раунда.

```ts
type HostSelectThemesPayload = {
  gameId: string;
  hostToken: string;
  themeIds: string[];
};
```

Правила:

- Только в статусе `THEME_SELECTION`.
- При промежуточном выборе допустимо от 0 до 5 разных ID. Для старта раунда требуются все 5.
- Темы не должны быть уже использованы в прошлых раундах.

### host:startRound

Начать раунд после выбора тем.

```ts
type HostStartRoundPayload = {
  gameId: string;
  hostToken: string;
};
```

### host:openQuestion

Открыть вопрос.

```ts
type HostOpenQuestionPayload = {
  gameId: string;
  hostToken: string;
  questionId: string;
};
```

Правила:

- Только в статусе `ROUND_BOARD`.
- Вопрос должен быть `AVAILABLE`.
- Вопрос должен принадлежать теме текущего раунда.

### host:openBuzzers

Разрешить игрокам нажимать кнопку.

```ts
type HostOpenBuzzersPayload = {
  gameId: string;
  hostToken: string;
};
```

Правила:

- Только в статусе `QUESTION_OPENED`.
- Сервер создаёт `buzzerDeadline`.
- Сервер переводит игру в `BUZZER_OPEN`.

В версии 0.4 только ведущему передаются `currentQuestion.answer` и ID активной попытки `currentQuestion.attemptId`. Оба решения требуют актуальный ID. При повторе сервер возвращает `MARK_FAILED` без изменения счёта.

### host:markCorrect

Отметить правильный ответ.

```ts
type HostMarkCorrectPayload = {
  gameId: string;
  hostToken: string;
  attemptId: string; // Из currentQuestion ведущего.
};
```

Правила:

- Только в статусе `PLAYER_ANSWERING`.
- Должен быть `answeringTeamId`.
- Игрок получает `question.price`.
- Вопрос становится `ANSWERED`.
- Игра возвращается в `ROUND_BOARD` или переходит в `ROUND_BREAK`, если раунд закончен.

### host:markWrong

Отметить неправильный ответ.

```ts
type HostMarkWrongPayload = {
  gameId: string;
  hostToken: string;
  attemptId: string; // Из currentQuestion ведущего.
};
```

Правила:

- Только в статусе `PLAYER_ANSWERING`.
- Должен быть `answeringTeamId`.
- У игрока списывается `question.price`.
- Игрок добавляется в `excludedTeamIds`.
- Если остались игроки, которые могут отвечать, статус снова становится `BUZZER_OPEN`.
- Если все исключены, вопрос становится `BURNED` или закрывается.

### host:burnQuestion

Сжечь вопрос вручную.

```ts
type HostBurnQuestionPayload = {
  gameId: string;
  hostToken: string;
};
```

### host:closeQuestion, host:showAnswer и host:finishQuestion

Все три команды требуют `{gameId, hostToken, questionId}`. Неверный этап, ключ или вопрос даёт `REVIEW_FAILED`.

- `closeQuestion` пропускает вопрос в BUZZER_OPEN. После пропуска, тайм-аута, всех ошибок или правильного ответа сервер переходит в ANSWER_RESULT. Поле outcome содержит skip, timeout, missed или correct.
- `showAnswer` переводит ANSWER_RESULT в ANSWER_REVEALED. Только теперь публичное состояние содержит currentQuestion.answer.
- `finishQuestion` после показа очищает активный вопрос и переводит игру в ROUND_BOARD, ROUND_BREAK или GAME_OVER.

### host:adjustScore

Ручная корректировка очков.

```ts
type HostAdjustScorePayload = {
  gameId: string;
  hostToken: string;
  teamId: string;
  delta: number;
  comment?: string;
};
```

### host:nextRound

Перейти к выбору тем следующего раунда.

```ts
type HostNextRoundPayload = {
  gameId: string;
  hostToken: string;
};
```

### host:endGame

Завершить игру.

```ts
type HostEndGamePayload = {
  gameId: string;
  hostToken: string;
};
```

## События от игрока

### player:join

Игрок входит в игру.

```ts
type PlayerJoinPayload = {
  gameId: string;
  teamName: string;
  existingTeamId?: string;
  joinToken?: string;
};
```

Response/callback:

```ts
type PlayerJoinResponse = {
  ok: boolean;
  teamId?: string;
  joinToken?: string;
  error?: string;
};
```

Правила:

- Максимум 3 команды.
- Если `existingTeamId` и `joinToken` валидны, это переподключение.
- Если игра заполнена, вернуть ошибку.

### player:buzz

Игрок нажал кнопку «Ответить».

```ts
type PlayerBuzzPayload = {
  gameId: string;
  teamId: string;
  joinToken: string;
};
```

Правила на сервере:

```txt
1. Игра существует.
2. Команда существует.
3. joinToken валиден.
4. Статус игры BUZZER_OPEN.
5. Есть текущий вопрос.
6. Время получения на сервере до постановки в очередь попадает в интервал [buzzerStartedAt, buzzerDeadline).
7. Игрок не находится в excludedTeamIds.
8. Нет уже зафиксированного answeringTeamId.
```

Если всё верно:

```txt
answeringTeamId = teamId
status = PLAYER_ANSWERING
```

## События от сервера

### game:state

Главное событие. Рассылается всем после любого изменения.

```ts
type GameStateEvent = PublicGameState;
```

### error

Сообщение об ошибке.

```ts
type ErrorEvent = {
  code: string;
  message: string;
};
```

## Псевдокод определения первого нажатия

```ts
function handleBuzz(gameId: string, teamId: string, joinToken: string) {
  const game = getGame(gameId);
  if (!game) return error("GAME_NOT_FOUND");

  const team = game.teams.find(t => t.id === teamId);
  if (!team || team.joinToken !== joinToken) return error("UNAUTHORIZED");

  if (game.status !== "BUZZER_OPEN") return error("BUZZER_CLOSED");
  if (!game.currentQuestionState) return error("NO_ACTIVE_QUESTION");

  const now = Date.now();
  if (game.currentQuestionState.buzzerDeadline && now > game.currentQuestionState.buzzerDeadline) {
    return burnQuestion(game);
  }

  if (game.currentQuestionState.answeringTeamId) return error("ALREADY_HAS_WINNER");

  if (game.currentQuestionState.excludedTeamIds.includes(teamId)) {
    return error("TEAM_EXCLUDED");
  }

  game.currentQuestionState.answeringTeamId = teamId;
  game.currentQuestionState.attempts.push({
    teamId,
    questionId: game.currentQuestionState.questionId,
    buzzedAt: now
  });
  game.status = "PLAYER_ANSWERING";

  broadcastGameState(game);
}
```
