-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Game" (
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
    "currentQuestionStateJson" TEXT,
    "questionSetId" TEXT,
    CONSTRAINT "Game_questionSetId_fkey" FOREIGN KEY ("questionSetId") REFERENCES "QuestionSet" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Game" ("allThemesJson", "allowNegativeScores", "createdAt", "currentQuestionStateJson", "currentRound", "hostToken", "id", "maxTeams", "questionTimeLimitSeconds", "questionsPerTheme", "roundPricesJson", "roundsCount", "selectedThemesByRoundJson", "status", "themesPerRound", "updatedAt", "usedThemeIdsJson") SELECT "allThemesJson", "allowNegativeScores", "createdAt", "currentQuestionStateJson", "currentRound", "hostToken", "id", "maxTeams", "questionTimeLimitSeconds", "questionsPerTheme", "roundPricesJson", "roundsCount", "selectedThemesByRoundJson", "status", "themesPerRound", "updatedAt", "usedThemeIdsJson" FROM "Game";
DROP TABLE "Game";
ALTER TABLE "new_Game" RENAME TO "Game";
CREATE INDEX "Game_questionSetId_idx" ON "Game"("questionSetId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
