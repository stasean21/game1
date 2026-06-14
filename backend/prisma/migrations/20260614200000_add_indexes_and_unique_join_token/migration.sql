-- AddIndex: Team.gameId — для TeamRepository.findByGameId()
CREATE INDEX "Team_gameId_idx" ON "Team"("gameId");

-- CreateIndex: Team.joinToken — уникальный токен безопасности игрока
-- Покрывает TeamRepository.findByJoinToken() (buzz, reconnect)
CREATE UNIQUE INDEX "Team_joinToken_key" ON "Team"("joinToken");

-- AddIndex: ScoreEvent.gameId — для ScoreEventRepository.findByGameId()
CREATE INDEX "ScoreEvent_gameId_idx" ON "ScoreEvent"("gameId");

-- AddIndex: ScoreEvent.teamId — для ScoreEventRepository.findByTeamId()
CREATE INDEX "ScoreEvent_teamId_idx" ON "ScoreEvent"("teamId");
