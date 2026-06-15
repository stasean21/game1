import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { QuestionSetListItem } from "../types";
import { useAuth } from "../context/AuthContext";
import { s } from "./setsStyles";

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SetsListPage() {
  const navigate = useNavigate();
  const { token, loading } = useAuth();
  const [sets, setSets] = useState<QuestionSetListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !token) navigate("/login");
  }, [loading, token, navigate]);

  useEffect(() => {
    if (!token) return;
    fetch("/api/question-sets", { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data: QuestionSetListItem[]) => setSets(data))
      .catch(() => setError("Не удалось загрузить наборы вопросов"));
  }, [token]);

  async function handleCreate() {
    if (!token) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/question-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: "Новый набор", description: "", themes: [] }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Не удалось создать набор");
      }
      const created = await res.json();
      navigate(`/sets/${created.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function handlePlay(id: string) {
    if (!token) return;
    setStartingId(id);
    setError(null);
    try {
      const res = await fetch("/api/games/create-from-set", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ questionSetId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Не удалось создать игру");
      localStorage.setItem(`hostToken_${data.gameId}`, data.hostToken);
      navigate(`/host/${data.gameId}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStartingId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!token) return;
    setError(null);
    try {
      const res = await fetch(`/api/question-sets/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Не удалось удалить набор");
      }
      setSets((prev) => (prev ? prev.filter((set) => set.id !== id) : prev));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (loading || !token) {
    return (
      <div style={s.container}>
        <p style={s.dimmed}>Загрузка…</p>
      </div>
    );
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.logo}>Мои наборы вопросов</h1>
        <div style={{ display: "flex", gap: "16px" }}>
          <button style={s.btnLink} onClick={() => navigate("/library")}>
            Публичная библиотека
          </button>
          <button style={s.btnLink} onClick={() => navigate("/host")}>
            ← К играм
          </button>
        </div>
      </div>

      {error && <p style={s.error}>{error}</p>}

      <div style={s.card}>
        {sets === null ? (
          <p style={s.dimmed}>Загрузка…</p>
        ) : sets.length === 0 ? (
          <p style={s.dimmed}>Наборов пока нет</p>
        ) : (
          <ul style={s.setList}>
            {sets.map((set) => (
              <li key={set.id} style={s.setListRow}>
                <div style={s.setInfo}>
                  <p style={s.setTitle}>{set.title || "Без названия"}</p>
                  <p style={s.setMeta}>
                    {set.themesCount} тем · {set.questionsCount} вопросов · обновлён {formatDate(set.updatedAt)}
                  </p>
                </div>
                <div style={s.setActions}>
                  <button
                    style={s.btnSmPrimary}
                    onClick={() => handlePlay(set.id)}
                    disabled={startingId === set.id}
                  >
                    {startingId === set.id ? "Создание игры…" : "Играть"}
                  </button>
                  <button style={s.btnSmPrimary} onClick={() => navigate(`/sets/${set.id}`)}>
                    Редактировать
                  </button>
                  <button style={s.btnSmDanger} onClick={() => handleDelete(set.id)}>
                    Удалить
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button style={s.btnPrimary} onClick={handleCreate} disabled={creating}>
        {creating ? "Создание…" : "+ Создать набор"}
      </button>
    </div>
  );
}
