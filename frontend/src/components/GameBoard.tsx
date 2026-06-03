import type { PublicGameState } from "../types";

type Team = PublicGameState["teams"][number];
type Theme = PublicGameState["currentRoundThemes"][number];

type Props = {
  themes: Theme[];
  teams: Team[];
  currentRound: number;
  /** Передай обработчик только на панели ведущего */
  onQuestionClick?: (questionId: string) => void;
};

export function GameBoard({ themes, teams, currentRound, onQuestionClick }: Props) {
  if (!themes.length) return null;

  return (
    <div style={s.wrapper}>
      {/* Очки команд */}
      <div style={s.scoreBar}>
        {teams.map((t) => (
          <div key={t.id} style={s.scoreItem}>
            <span style={s.scoreName}>{t.name}</span>
            <span style={{
              ...s.scoreValue,
              color: t.score < 0 ? "#f87171" : "#ffd700",
            }}>
              {t.score > 0 ? `+${t.score}` : t.score}
            </span>
          </div>
        ))}
      </div>

      {/* Номер раунда */}
      <p style={s.roundLabel}>Раунд {currentRound}</p>

      {/* Поле */}
      <div style={s.grid}>
        {themes.map((theme) => (
          <div key={theme.id} style={s.row}>
            {/* Название темы */}
            <div style={s.themeCell}>
              <span style={s.themeName}>{theme.title}</span>
            </div>

            {/* Ячейки вопросов (сортируем по цене) */}
            {[...theme.questions]
              .sort((a, b) => a.price - b.price)
              .map((q) => {
                const isAvailable = q.status === "AVAILABLE";
                const isOpened = q.status === "OPENED";
                const isUsed = q.status === "ANSWERED" || q.status === "BURNED";
                const clickable = isAvailable && !!onQuestionClick;

                return (
                  <div
                    key={q.id}
                    style={{
                      ...s.questionCell,
                      background: isOpened
                        ? "#1e3a8a"
                        : isAvailable
                          ? "#1a3560"
                          : "#0d1117",
                      cursor: clickable ? "pointer" : "default",
                      boxShadow: isOpened
                        ? "inset 0 0 0 2px #60a5fa"
                        : isAvailable
                          ? "inset 0 0 0 1px rgba(255,255,255,0.08)"
                          : "none",
                    }}
                    onClick={() => clickable && onQuestionClick(q.id)}
                    onMouseEnter={(e) => {
                      if (clickable) {
                        (e.currentTarget as HTMLDivElement).style.background = "#1e4080";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (clickable) {
                        (e.currentTarget as HTMLDivElement).style.background = "#1a3560";
                      }
                    }}
                  >
                    {!isUsed && (
                      <span style={{
                        ...s.priceText,
                        color: isOpened ? "#93c5fd" : "#ffd700",
                        opacity: isOpened ? 0.7 : 1,
                      }}>
                        {q.price}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

const CELL_HEIGHT = "clamp(52px, 8vh, 90px)";
const THEME_WIDTH = "clamp(120px, 14vw, 200px)";

const s: Record<string, React.CSSProperties> = {
  wrapper: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "clamp(0.5rem, 1.5vh, 1.2rem)",
    width: "100%",
    maxWidth: "1200px",
  },
  scoreBar: {
    display: "flex",
    gap: "clamp(1.5rem, 4vw, 4rem)",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  scoreItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2px",
  },
  scoreName: {
    fontSize: "clamp(0.85rem, 1.5vw, 1.2rem)",
    color: "#93c5fd",
    fontWeight: "bold",
    textTransform: "uppercase" as const,
    letterSpacing: "0.05em",
  },
  scoreValue: {
    fontSize: "clamp(1.4rem, 3vw, 2.4rem)",
    fontWeight: "900",
    fontFamily: "'Arial Black', sans-serif",
  },
  roundLabel: {
    fontSize: "clamp(0.75rem, 1.2vw, 1rem)",
    color: "#4b5563",
    margin: 0,
    textTransform: "uppercase" as const,
    letterSpacing: "0.1em",
  },
  grid: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
  },
  row: {
    display: "flex",
    gap: "4px",
  },
  themeCell: {
    width: THEME_WIDTH,
    minWidth: THEME_WIDTH,
    height: CELL_HEIGHT,
    background: "#0f2040",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 10px",
    boxSizing: "border-box" as const,
  },
  themeName: {
    fontSize: "clamp(0.7rem, 1.2vw, 1rem)",
    fontWeight: "bold",
    color: "#fff",
    textAlign: "center" as const,
    textTransform: "uppercase" as const,
    letterSpacing: "0.04em",
    lineHeight: 1.2,
    wordBreak: "break-word" as const,
  },
  questionCell: {
    flex: 1,
    height: CELL_HEIGHT,
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "background 0.12s ease",
    userSelect: "none" as const,
  },
  priceText: {
    fontSize: "clamp(1rem, 2.5vw, 2rem)",
    fontWeight: "900",
    fontFamily: "'Arial Black', sans-serif",
  },
};
