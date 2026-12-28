# Игровая логика подробно

## 1. Полный сценарий игры

```txt
1. Ведущий создаёт игру.
2. Сервер создаёт gameId и hostToken.
3. Общий экран открывает /display/:gameId.
4. На общем экране показывается QR-код на /player/:gameId.
5. Игроки сканируют QR-код.
6. Каждый игрок вводит название команды.
7. Сервер добавляет команду в игру.
8. Когда команды готовы, ведущий нажимает «Начать игру».
9. Игра переходит в выбор тем.
10. Ведущий выбирает 5 тем из 20.
11. Ведущий начинает раунд.
12. Показывается поле 5x5.
13. Ведущий открывает вопрос.
14. Общий экран показывает вопрос.
15. Приём ответов начинается сразу.
16. На телефонах активируется кнопка.
17. Игроки нажимают.
18. Сервер фиксирует первого.
19. Игрок отвечает вслух.
20. Ведущий отмечает правильность.
21. Сервер начисляет или списывает очки.
22. После ошибки шанс получают остальные. При завершении вопроса ведущий показывает ответ и подтверждает продолжение.
23. После всех вопросов раунда — перерыв.
24. Следующий раунд снова начинается с выбора тем из оставшихся.
25. После 3 раундов показывается победитель.
```

## 2. Логика выбора тем

Всего есть 20 тем.

Перед каждым раундом выбирается 5 тем.

```txt
Раунд 1: выбрать 5 из 20
Раунд 2: выбрать 5 из 15 оставшихся
Раунд 3: выбрать 5 из 10 оставшихся
```

После выбора темы добавляются в `usedThemeIds`.

Нельзя выбрать тему, которая уже использовалась.

## 3. Логика открытия вопроса

Условия:

```txt
status должен быть ROUND_BOARD
question.status должен быть AVAILABLE
question.themeId должен быть в темах текущего раунда
```

Действия:

```txt
question.status = OPENED
game.currentQuestionState = {...}
```

## 4. Автоматический запуск таймера при открытии

```txt
buzzerStartedAt = Date.now()
buzzerDeadline = Date.now() + questionTimeLimitSeconds * 1000
status = BUZZER_OPEN
start server timer
broadcast game:state
```

## 5. Логика нажатия игрока

Нельзя принимать нажатие, если:

```txt
игра не найдена
команда не найдена
joinToken неверный
status не BUZZER_OPEN
нет текущего вопроса
время истекло
игрок уже ошибся на этом вопросе
кто-то уже зафиксирован как отвечающий
```

Если нажатие принято:

```txt
answeringTeamId = teamId
status = PLAYER_ANSWERING
attempts.push(...)
broadcast game:state
```

## 6. Правильный ответ

Условия:

```txt
status должен быть PLAYER_ANSWERING
answeringTeamId существует
```

Действия:

```txt
team.score += question.price
scoreEvents.push(+price)
question.status = ANSWERED
status = ANSWER_RESULT
broadcast game:state
```

## 7. Неправильный ответ

Условия:

```txt
status должен быть PLAYER_ANSWERING
answeringTeamId существует
```

Действия:

```txt
team.score -= question.price
scoreEvents.push(-price)
excludedTeamIds.push(answeringTeamId)
answeringTeamId = undefined
```

Дальше проверить, есть ли игроки, которые ещё могут отвечать:

```txt
если есть доступные игроки:
  status = BUZZER_OPEN
  продолжить отсчёт с остатка на момент нажатия
если доступных игроков нет:
  question.status = BURNED
  status = ANSWER_RESULT
```

На весь вопрос даётся 30 секунд приёма нажатий. После ошибки новый срок равен времени возобновления плюс разница между предыдущим сроком и временем нажатия. Устный ответ и оценка ведущего не расходуют лимит.

## 8. Сгорание вопроса

Сгорание происходит, если:

```txt
никто не нажал до buzzerDeadline
или ведущий нажал «Пропустить вопрос»
или все игроки ошиблись
```

Действия:

```txt
question.status = BURNED
status = ANSWER_RESULT
broadcast game:state
```

## Обязательный показ ответа

В ANSWER_RESULT текст вопроса остаётся на табло. Команда host:showAnswer открывает ответ и переводит игру в ANSWER_REVEALED. Только host:finishQuestion из этого состояния очищает активный вопрос и возвращает поле либо завершает раунд.

## 9. Завершение раунда

Раунд завершён, если все вопросы текущих 5 тем имеют статус:

```txt
ANSWERED или BURNED
```

Тогда:

```txt
если currentRound < 3:
  status = ROUND_BREAK
иначе:
  status = GAME_OVER
```

## 10. Переход к следующему раунду

Условия:

```txt
status должен быть ROUND_BREAK
currentRound < 3
```

Действия:

```txt
currentRound += 1
status = THEME_SELECTION
```

Доступные темы:

```txt
allThemes - usedThemeIds
```

## 11. Завершение игры

После третьего раунда:

```txt
status = GAME_OVER
```

Победитель:

```txt
max team.score
```

Если несколько команд имеют одинаковый максимум, показать всех победителей.

## 12. Минимальные функции gameEngine

Рекомендуется сделать отдельный файл `gameEngine.ts`.

Функции:

```ts
createGame()
joinTeam()
reconnectTeam()
startGame()
selectThemes()
startRound()
openQuestion()
openBuzzers()
handleBuzz()
markAnswerCorrect()
markAnswerWrong()
burnQuestion()
closeQuestion()
startNextRound()
finishGame()
adjustScore()
getPublicGameState()
```

## 13. Серверные проверки

Сервер обязан запрещать:

```txt
открыть вопрос не из текущего раунда
открыть уже использованный вопрос
нажать кнопку вне BUZZER_OPEN
начислить очки, если никто не отвечает
выбрать больше 5 тем
выбрать уже использованную тему
подключить больше 3 команд
ответить повторно после ошибки
управлять игрой без hostToken
```
