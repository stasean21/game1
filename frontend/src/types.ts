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

// ── Библиотека наборов вопросов (QuestionSet) ────────────────────────────────

export type QuestionTemplate = {
  id: string;
  price: number;
  text: string;
  answer: string;
  type: string;
  mediaType?: "image" | "audio" | "video";
  mediaUrl?: string;
  sortOrder: number;
};

export type ThemeTemplate = {
  id: string;
  title: string;
  sortOrder: number;
  questions: QuestionTemplate[];
};

export type QuestionSet = {
  id: string;
  title: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  isPublic: boolean;
  forkCount: number;
  playCount: number;
  themes: ThemeTemplate[];
};

export type QuestionSetListItem = {
  id: string;
  title: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  themesCount: number;
  questionsCount: number;
};

// ── Этап 17: публичная библиотека наборов вопросов ────────────────────────────

export type LibrarySetItem = {
  id: string;
  title: string;
  description: string;
  ownerName: string;
  themesCount: number;
  questionsCount: number;
  forkCount: number;
  playCount: number;
  createdAt: number;
};

// ── Этап 16: создание игры из набора вопросов ────────────────────────────────

export type GameSourceSet = {
  id: string;
  title: string;
  themesCount: number;
  questionsCount: number;
};

export type ProfileStats = {
  setsCount: number;
  gamesCount: number;
  recentGames: {
    id: string;
    status: GameStatus;
    questionSetTitle: string | null;
    createdAt: number;
  }[];
  publishedCount: number;
  totalForks: number;
  totalPlays: number;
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
    answer: string;
    media?: QuestionMedia;
    answeringTeamId?: string;
    excludedTeamIds: string[];
    deadline?: number;
  };
};
