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

export type QuestionMedia = {
  type: "image" | "audio" | "video";
  url: string;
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
  availableThemes: { id: string; title: string }[];
  currentRoundThemes: {
    id: string;
    title: string;
    questions: { id: string; price: number; status: QuestionStatus }[];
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
    media?: QuestionMedia;
    answer?: string;
    attemptId?: string;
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
