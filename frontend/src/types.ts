export type GameStatus =
  | "LOBBY"
  | "THEME_SELECTION"
  | "ROUND_BOARD"
  | "QUESTION_OPENED"
  | "BUZZER_OPEN"
  | "PLAYER_ANSWERING"
  | "ANSWER_RESULT"
  | "QUESTION_CLOSED"
  | "ROUND_BREAK"
  | "GAME_OVER";

export type QuestionStatus = "AVAILABLE" | "OPENED" | "ANSWERED" | "BURNED";

export type QuestionMedia = {
  type: "image" | "audio" | "video";
  url: string;
};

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
  availableThemes: { id: string; title: string }[];
  currentRoundThemes: {
    id: string;
    title: string;
    questions: { id: string; price: number; status: QuestionStatus }[];
  }[];
  currentQuestion?: {
    id: string;
    themeId: string;
    themeTitle: string;
    price: number;
    text: string;
    media?: QuestionMedia;
    answer?: string;
    attemptId?: string;
    answeringTeamId?: string;
    excludedTeamIds: string[];
    deadline?: number;
    buzzerStartedAt?: number;
    buzzedAt?: number;
  };
};
