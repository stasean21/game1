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
  | "FINAL"
  | "GAME_OVER";

export type QuestionStatus = "AVAILABLE" | "OPENED" | "ANSWERED" | "BURNED";

export type QuestionType = "NORMAL" | "BAG" | "AUCTION" | "BANK" | "BLITZ";
export type Extras = {
  difficulty?: string;
  aliases?: string;
  hint?: string;
  explanation?: string;
  text2?: string;
  answer2?: string;
  text3?: string;
  answer3?: string;
};

export type QuestionMedia = {
  type: "image" | "audio" | "video";
  url: string;
};

export type Question = Extras & {
  id: string;
  themeId: string;
  price: number;
  text: string;
  answer: string;
  type: QuestionType;
  media?: QuestionMedia;                         // для PublicGameState (buildCurrentQuestion)
  mediaType?: "image" | "audio" | "video";      // первичное плоское поле хранения
  mediaUrl?: string;                             // первичное плоское поле хранения
  status: QuestionStatus;
};

export type Theme = {
  id: string;
  title: string;
  questions: Question[];
};

export type Team = {
  roster?:import("./phone").Roster;
  id: string;
  gameId: string;
  name: string;
  score: number;
  color?: string;
  connected: boolean;
  joinToken: string;
  size?: number;
  socketId?: string;
  joinedAt: number;
};

export type AnswerAttempt = {
  id?: string; // Старые сохранения не содержат ID попытки.
  teamId: string;
  questionId: string;
  buzzedAt: number;
  reactionMs?: number;
  result?: "CORRECT" | "WRONG";
  scoreChange?: number;
};

export type CurrentQuestionState = {
  stake?: number;
  leader?: string;
  passed?: string[];
  turn?: number;
  stage?: number;
  hintVisible?: boolean;
  questionId: string;
  themeId: string;
  openedAt: number;
  outcome?: "correct" | "missed" | "timeout" | "skip";
  buzzerStartedAt?: number;
  buzzerDeadline?: number;
  answeringTeamId?: string;
  excludedTeamIds: string[];
  attempts: AnswerAttempt[];
};

export type ScoreEvent = {
  id: string;
  gameId: string;
  teamId: string;
  round?: number;
  delta: number;
  reason: "CORRECT_ANSWER" | "WRONG_ANSWER" | "STAKE_TIMEOUT" | "MANUAL_ADJUSTMENT";
  questionId?: string;
  createdAt: number;
};

export type GameSettings = {
  maxTeams: number;
  roundsCount: number;
  themesPerRound: number;
  questionsPerTheme: number;
  questionTimeLimitSeconds: number;
  allowNegativeScores: boolean;
  roundPrices: Record<number, number[]>;
};

export type QuestionLog = Pick<CurrentQuestionState, "questionId" | "openedAt" | "outcome" | "attempts"> & {
  round: number;
  theme: string;
  text: string;
  price?: number;
  closedAt: number;
};

export type Game = {
  roundStarterId?: string;
  final?: import("./final").FinalState;
  packId?: string;
  ownerId?: string;
  startedAt?: number;
  finishedAt?: number;
  history?: QuestionLog[];
  title: string;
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

export type PublicGameState = {
  lobbyMembers?:Record<string,LobbyMember[]>;
  maxTeams: number;
  final?: FinalView;
  turnTeamId?: string;
  nextTeamId?: string;
  standings?: { teamId: string; rank: number; delta: number }[];
  title: string;
  gameId: string;
  status: GameStatus;
  currentRound: number;
  teams: {
    id: string;
    name: string;
    size?: number;
    badge?: { avatar: string; color: string };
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
  roundsCount: number;
  recentAnswers?: { teamId: string; delta: number }[];
  currentQuestion?: {
    mode?: string;
    difficulty?: string;
    aliases?: string;
    hint?: string;
    explanation?: string;
    hintVisible?: boolean;
    stage?: number;
    totals?: {name:string; delta:number}[];
    leader?: string;
    passed?: string[];
    turn?: number;
    outcome?: "correct" | "missed" | "timeout" | "skip";
    id: string;
    themeId: string;
    themeTitle: string;
    price: number;
    text: string;
    answer?: string;
    attemptId?: string;
    media?: QuestionMedia;
    answeringTeamId?: string;
    excludedTeamIds: string[];
    deadline?: number;
    questionTimeLimitSeconds?: number;
    buzzerStartedAt?: number;
    buzzedAt?: number;
  };
};

export type FinalView = {
 phase: "ready"|"ban"|"stake"|"writing"|"closed"|"key"|"reveal"|"rated"|"done";
 version:number;
 themes:{id:string;title:string}[];
 teams:{id:string;staked:boolean;answered:boolean}[];
 turn?:string;
 deadline?:number;
 question?:string;
 media?:QuestionMedia;
 solution?:string;
 shown?:{id:string;stake:number;answer?:string;correct?:boolean};
 winner?:string;
};

export type LobbyMember = {
  id:string; name:string; avatar:string; color:string;
  ready:boolean; online:boolean; captain:boolean;
};
