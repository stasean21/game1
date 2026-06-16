import { useEffect, useRef, useState } from "react";
import type { PublicGameState } from "../types";

type Team = PublicGameState["teams"][number];
type Theme = PublicGameState["currentRoundThemes"][number];

type Props = {
  themes: Theme[];
  teams: Team[];
  currentRound: number;
  onQuestionClick?: (questionId: string) => void;
};

export function GameBoard({ themes, teams, currentRound, onQuestionClick }: Props) {
  const prevScoresRef = useRef<Record<string, number>>({});
  const [jumping, setJumping] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const prev = prevScoresRef.current;
    const changed: string[] = [];
    for (const t of teams) {
      if (prev[t.id] !== undefined && prev[t.id] !== t.score) changed.push(t.id);
    }
    if (changed.length) {
      setJumping((cur) => {
        const next = { ...cur };
        for (const id of changed) next[id] = true;
        return next;
      });
      const timer = setTimeout(() => {
        setJumping((cur) => {
          const next = { ...cur };
          for (const id of changed) delete next[id];
          return next;
        });
      }, 700);
      prevScoresRef.current = Object.fromEntries(teams.map((t) => [t.id, t.score]));
      return () => clearTimeout(timer);
    }
    prevScoresRef.current = Object.fromEntries(teams.map((t) => [t.id, t.score]));
  }, [teams]);

  if (!themes.length) return null;

  const maxScore = Math.max(0, ...teams.map((t) => t.score));

  return (
    <div style={s.wrapper}>
      {/* Scores */}
      <div style={s.scoreBar}>
        {teams.map((t) => {
          const isLeader = maxScore > 0 && t.score === maxScore;
          return (
            <div key={t.id} className={isLeader ? "leader" : undefined} style={{ ...s.scoreItem, ...(isLeader ? s.scoreItemLeader : {}) }}>
              <span style={s.scoreName}>
                {isLeader && <span style={s.crown}>👑</span>}
                {t.name}
              </span>
              <span
                className={jumping[t.id] ? "score-jump" : undefined}
                style={{
                  ...s.scoreValue,
                  color: t.score < 0 ? "#f87171" : isLeader ? "#FBBF24" : "#6366F1",
                }}
              >
                {t.score > 0 ? `+${t.score}` : t.score}
              </span>
            </div>
          );
        })}
      </div>

      <p style={s.roundLabel}>Раунд {currentRound}</p>

      {/* Board */}
      <div style={s.grid}>
        {themes.map((theme) => (
          <div key={theme.id} style={s.row}>
            <div style={s.themeCell}>
              <span style={s.themeName}>{theme.title}</span>
            </div>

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
                        ? "rgba(99,102,241,0.25)"
                        : isAvailable
                          ? "rgba(99,102,241,0.08)"
                          : "rgba(255,255,255,0.02)",
                      border: isOpened
                        ? "1px solid rgba(99,102,241,0.6)"
                        : isAvailable
                          ? "1px solid rgba(99,102,241,0.2)"
                          : "1px solid rgba(255,255,255,0.03)",
                      boxShadow: isOpened
                        ? "rgba(99,102,241,0.2) 0px 0px 20px 0px"
                        : "none",
                      cursor: clickable ? "pointer" : "default",
                    }}
                    onClick={() => clickable && onQuestionClick(q.id)}
                    onMouseEnter={(e) => {
                      if (clickable) {
                        (e.currentTarget as HTMLDivElement).style.background =
                          "rgba(99,102,241,0.18)";
                        (e.currentTarget as HTMLDivElement).style.border =
                          "1px solid rgba(99,102,241,0.4)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (clickable) {
                        (e.currentTarget as HTMLDivElement).style.background =
                          "rgba(99,102,241,0.08)";
                        (e.currentTarget as HTMLDivElement).style.border =
                          "1px solid rgba(99,102,241,0.2)";
                      }
                    }}
                  >
                    {!isUsed && (
                      <span style={{
                        ...s.priceText,
                        color: isOpened ? "#818CF8" : "#6366F1",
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
    fontFamily: "'Inter', system-ui, sans-serif",
  },
  scoreBar: {
    display: "flex",
    gap: "clamp(1.5rem, 4vw, 4rem)",
    flexWrap: "wrap",
    justifyContent: "center",
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "12px",
    padding: "16px 32px",
    backdropFilter: "blur(12px)",
    boxShadow: "rgba(0,0,0,0.5) 0px 25px 50px -12px, rgba(255,255,255,0.1) 0px 1px 0px 0px inset",
  },
  scoreItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2px",
    padding: "4px 14px",
    borderRadius: "10px",
    border: "1px solid transparent",
    transition: "border-color 0.3s ease",
  },
  scoreItemLeader: {
    background: "rgba(251, 191, 36, 0.08)",
  },
  crown: {
    marginRight: "4px",
  },
  scoreName: {
    fontSize: "clamp(0.75rem, 1.2vw, 1rem)",
    color: "#A1A1AA",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
  },
  scoreValue: {
    fontSize: "clamp(1.4rem, 3vw, 2.4rem)",
    fontWeight: "900",
  },
  roundLabel: {
    fontSize: "clamp(0.7rem, 1vw, 0.9rem)",
    color: "#3F3F46",
    margin: 0,
    textTransform: "uppercase",
    letterSpacing: "0.12em",
    fontWeight: "600",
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
    background: "rgba(9,9,11,0.8)",
    border: "1px solid rgba(255,255,255,0.06)",
    borderRadius: "8px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 10px",
    boxSizing: "border-box",
    backdropFilter: "blur(12px)",
  },
  themeName: {
    fontSize: "clamp(0.65rem, 1.1vw, 0.9rem)",
    fontWeight: "600",
    color: "#A1A1AA",
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    lineHeight: 1.2,
    wordBreak: "break-word",
  },
  questionCell: {
    flex: 1,
    height: CELL_HEIGHT,
    borderRadius: "8px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "background 0.15s cubic-bezier(0.4,0,0.2,1), border 0.15s ease, box-shadow 0.15s ease",
    userSelect: "none",
  },
  priceText: {
    fontSize: "clamp(1rem, 2.5vw, 2rem)",
    fontWeight: "900",
    transition: "color 0.15s ease",
  },
};
