CREATE TABLE "QuestionPack" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "Organizer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "cover" INTEGER NOT NULL,
  "favorite" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "topicsJson" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "QuestionPack_ownerId_updatedAt_idx" ON "QuestionPack"("ownerId", "updatedAt");
ALTER TABLE "Game" ADD COLUMN "packId" TEXT REFERENCES "QuestionPack"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Game_packId_idx" ON "Game"("packId");
