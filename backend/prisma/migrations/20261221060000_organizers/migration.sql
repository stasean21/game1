CREATE TABLE "Organizer" (
 "id" TEXT NOT NULL PRIMARY KEY, "email" TEXT NOT NULL, "name" TEXT NOT NULL, "password" TEXT NOT NULL
);
CREATE UNIQUE INDEX "Organizer_email_key" ON "Organizer"("email");
CREATE TABLE "Session" (
 "id" TEXT NOT NULL PRIMARY KEY, "organizerId" TEXT NOT NULL, "expiresAt" BIGINT NOT NULL,
 FOREIGN KEY ("organizerId") REFERENCES "Organizer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Session_organizerId_idx" ON "Session"("organizerId");
ALTER TABLE "Game" ADD COLUMN "ownerId" TEXT REFERENCES "Organizer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Game_ownerId_idx" ON "Game"("ownerId");
ALTER TABLE "Game" ADD COLUMN "startedAt" BIGINT;
ALTER TABLE "Game" ADD COLUMN "finishedAt" BIGINT;
ALTER TABLE "Game" ADD COLUMN "historyJson" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Team" ADD COLUMN "size" INTEGER;
