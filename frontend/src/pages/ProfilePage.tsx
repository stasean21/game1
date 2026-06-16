import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { ProfileStats } from "../types";
import { s } from "./setsStyles";

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_LABELS: Record<string, string> = {
  LOBBY: "Лобби",
  THEME_SELECTION: "Выбор тем",
  ROUND_BOARD: "Раунд",
  QUESTION_OPENED: "Вопрос открыт",
  BUZZER_OPEN: "Бузер активен",
  PLAYER_ANSWERING: "Идёт ответ",
  ANSWER_RESULT: "Результат ответа",
  QUESTION_CLOSED: "Вопрос закрыт",
  ROUND_BREAK: "Перерыв",
  GAME_OVER: "Завершена",
};

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, token, loading, logout } = useAuth();
  const [stats, setStats] = useState<ProfileStats | null>(null);

  useEffect(() => {
    if (!loading && !user) navigate("/login");
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!token) return;
    fetch("/api/profile/stats", { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data: ProfileStats) => setStats(data))
      .catch(() => setStats(null));
  }, [token]);

  if (loading || !user) {
    return (
      <div style={s.container}>
        <p style={s.dimmed}>Загрузка…</p>
      </div>
    );
  }

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.logo}>Профиль</h1>
        <button style={s.btnLink} onClick={() => navigate("/host")}>
          ← К играм
        </button>
      </div>

      <div style={s.card}>
        <p style={s.label}>Имя</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{user.displayName}</p>

        <p style={s.label}>Email</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{user.email}</p>

        <p style={s.label}>Дата регистрации</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{formatDate(user.createdAt)}</p>

        <p style={s.label}>Наборов вопросов</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{stats?.setsCount ?? "…"}</p>

        <p style={s.label}>Сыграно игр</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{stats?.gamesCount ?? "…"}</p>

        <p style={s.label}>Опубликовано наборов</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{stats?.publishedCount ?? "…"}</p>

        <p style={s.label}>Скопировано другими</p>
        <p style={{ ...s.setTitle, marginBottom: "12px" }}>{stats?.totalForks ?? "…"}</p>

        <p style={s.label}>Запусков игр по моим наборам</p>
        <p style={s.setTitle}>{stats?.totalPlays ?? "…"}</p>
      </div>

      <div style={s.card}>
        <p style={s.label}>Последние игры</p>
        {!stats ? (
          <p style={s.dimmed}>Загрузка…</p>
        ) : stats.recentGames.length === 0 ? (
          <p style={s.dimmed}>Игр пока нет</p>
        ) : (
          <ul style={s.setList}>
            {stats.recentGames.map((g) => (
              <li key={g.id} style={s.setListRow}>
                <div style={s.setInfo}>
                  <p style={s.setTitle}>{g.questionSetTitle ?? "Без набора"}</p>
                  <p style={s.setMeta}>
                    {STATUS_LABELS[g.status] ?? g.status} · {formatDateTime(g.createdAt)}
                  </p>
                </div>
                <div style={s.setActions}>
                  <button style={s.btnSmPrimary} onClick={() => navigate(`/host/${g.id}`)}>
                    Открыть
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ display: "flex", gap: "12px" }}>
        <button style={s.btnSmPrimary} onClick={() => navigate("/sets")}>
          Мои наборы
        </button>
        <button style={s.btnSmDanger} onClick={handleLogout}>
          Выйти
        </button>
      </div>
    </div>
  );
}
