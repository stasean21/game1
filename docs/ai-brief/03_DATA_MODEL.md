# Модель данных

Состояние игры хранится в SQLite. Полные типы описаны в [backend/src/types.ts](../../backend/src/types.ts).

## GameStatus

```ts
export type GameStatus =
  | "LOBBY"
  | "THEME_SELECTION"
  | "ROUND_BOARD"
  | "QUESTION_OPENED"
  | "BUZZER_OPEN"
  | "PLAYER_ANSWERING"
  | "ANSWER_RESULT"
  | "ANSWER_REVEALED"
  | "ROUND_BREAK"
  | "GAME_OVER";
```

## QuestionStatus

```ts
export type QuestionStatus =
  | "AVAILABLE"
  | "OPENED"
  | "ANSWERED"
  | "BURNED";
```

## QuestionType

```ts
export type QuestionType =
  | "NORMAL"
  | "BAG"
  | "AUCTION";
```

Для MVP использовать только `NORMAL`.

## Game

```ts
export type Game = {
  id: string;
  hostToken: string;
  status: GameStatus;
  currentRound: number;
  teams: Team[];
  allThemes: Theme[];
  selectedThemeIdsByRound: Record<number, string[]>;
  usedThemeIds: string[];
  currentQuestionState?: CurrentQuestionState;
  settings: GameSettings;
  scoreEvents: ScoreEvent[];
  createdAt: number;
  updatedAt: number;
};
```

## Team

```ts
export type Team = {
  id: string;
  gameId: string;
  name: string;
  score: number;
  color?: string;
  connected: boolean;
  joinToken: string;
  socketId?: string;
  joinedAt: number;
};
```

## Theme

```ts
export type Theme = {
  id: string;
  title: string;
  questions: Question[];
};
```

## Question

```ts
export type Question = {
  id: string;
  themeId: string;
  price: number;
  text: string;
  answer: string;
  type: QuestionType;
  media?: QuestionMedia;
  status: QuestionStatus;
};
```

## QuestionMedia

```ts
export type QuestionMedia = {
  type: "image" | "audio" | "video";
  url: string;
};
```

## CurrentQuestionState

```ts
export type CurrentQuestionState = {
  questionId: string;
  themeId: string;
  openedAt: number;
  buzzerStartedAt?: number;
  buzzerDeadline?: number;
  answeringTeamId?: string;
  excludedTeamIds: string[];
  attempts: AnswerAttempt[];
};
```

## AnswerAttempt

```ts
export type AnswerAttempt = {
  teamId: string;
  questionId: string;
  buzzedAt: number;
  result?: "CORRECT" | "WRONG";
  scoreChange?: number;
};
```

## ScoreEvent

```ts
export type ScoreEvent = {
  id: string;
  gameId: string;
  teamId: string;
  delta: number;
  reason:
    | "CORRECT_ANSWER"
    | "WRONG_ANSWER"
    | "MANUAL_ADJUSTMENT";
  questionId?: string;
  createdAt: number;
};
```

## GameSettings

```ts
export type GameSettings = {
  maxTeams: number;
  roundsCount: number;
  themesPerRound: number;
  questionsPerTheme: number;
  questionTimeLimitSeconds: number;
  allowNegativeScores: boolean;
  roundPrices: Record<number, number[]>;
};
```

Пример настроек:

```ts
export const defaultSettings: GameSettings = {
  maxTeams: 3,
  roundsCount: 3,
  themesPerRound: 5,
  questionsPerTheme: 5,
  questionTimeLimitSeconds: 30,
  allowNegativeScores: true,
  roundPrices: {
    1: [100, 200, 300, 400, 500],
    2: [100, 200, 300, 400, 500],
    3: [100, 200, 300, 400, 500]
  }
};
```

## PublicGameState

Это состояние сервер отправляет клиентам.

```ts
export type PublicGameState = {
  gameId: string;
  status: GameStatus;
  currentRound: number;

  teams: {
    id: string;
    name: string;
    score: number;
    connected: boolean;
  }[];

  availableThemes: {
    id: string;
    title: string;
  }[];

  currentRoundThemes: {
    id: string;
    title: string;
    questions: {
      id: string;
      price: number;
      status: QuestionStatus;
    }[];
  }[];

  currentQuestion?: {
    id: string;
    themeId: string;
    themeTitle: string;
    price: number;
    text: string;
    media?: QuestionMedia;
    answeringTeamId?: string;
    excludedTeamIds: string[];
    deadline?: number;
  };
};
```

## Пример пакета вопросов

```json
{
  "themes": [
    {
      "id": "history",
      "title": "История",
      "questions": [
        {
          "id": "history-100",
          "price": 100,
          "text": "Кто был первым президентом США?",
          "answer": "Джордж Вашингтон",
          "type": "NORMAL",
          "status": "AVAILABLE"
        },
        {
          "id": "history-200",
          "price": 200,
          "text": "В каком году началась Вторая мировая война?",
          "answer": "1939",
          "type": "NORMAL",
          "status": "AVAILABLE"
        }
      ]
    }
  ]
}
```
