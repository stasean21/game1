-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hostToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LOBBY',
    "currentRound" INTEGER NOT NULL DEFAULT 1,
    "createdAt" BIGINT NOT NULL,
    "updatedAt" BIGINT NOT NULL,
    "maxTeams" INTEGER NOT NULL DEFAULT 3,
    "roundsCount" INTEGER NOT NULL DEFAULT 3,
    "themesPerRound" INTEGER NOT NULL DEFAULT 5,
    "questionsPerTheme" INTEGER NOT NULL DEFAULT 5,
    "questionTimeLimitSeconds" INTEGER NOT NULL DEFAULT 30,
    "allowNegativeScores" BOOLEAN NOT NULL DEFAULT true,
    "roundPricesJson" TEXT NOT NULL DEFAULT '{}',
    "allThemesJson" TEXT NOT NULL DEFAULT '[]',
    "usedThemeIdsJson" TEXT NOT NULL DEFAULT '[]',
    "selectedThemesByRoundJson" TEXT NOT NULL DEFAULT '{}',
    "currentQuestionStateJson" TEXT
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "color" TEXT,
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "joinToken" TEXT NOT NULL,
    "socketId" TEXT,
    "joinedAt" BIGINT NOT NULL,
    CONSTRAINT "Team_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ScoreEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "questionId" TEXT,
    "createdAt" BIGINT NOT NULL,
    CONSTRAINT "ScoreEvent_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScoreEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
