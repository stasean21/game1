import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LibrarySetItem } from "../types";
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

export function LibraryPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [sets, setSets] = useState<LibrarySetItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forkingId, setForkingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/library")
      .then((res) => res.json())
      .then((data: LibrarySetItem[]) => setSets(data))
      .catch(() => setError("Не удалось загрузить публичную библиотеку"));
  }, []);

  async function handleFork(id: string) {
    if (!token) {
      navigate("/login");
      return;
    }
    setForkingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/library/${id}/fork`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Не удалось скопировать набор");
      navigate(`/sets/${data.questionSetId}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setForkingId(null);
    }
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.logo}>Публичная библиотека</h1>
        <button style={s.btnLink} onClick={() => navigate("/sets")}>
          ← К моим наборам
        </button>
      </div>

      {error && <p style={s.error}>{error}</p>}

      <div style={s.card}>
        {sets === null ? (
          <p style={s.dimmed}>Загрузка…</p>
        ) : sets.length === 0 ? (
          <p style={s.dimmed}>Пока нет опубликованных наборов</p>
        ) : (
          <ul style={s.setList}>
            {sets.map((set) => (
              <li key={set.id} style={s.setListRow}>
                <div style={s.setInfo}>
                  <p style={s.setTitle}>{set.title || "Без названия"}</p>
                  {set.description && <p style={s.setMeta}>{set.description}</p>}
                  <p style={s.setMeta}>
                    Автор: {set.ownerName} · {set.themesCount} тем · {set.questionsCount} вопросов ·{" "}
                    {set.forkCount} копий · {set.playCount} запусков · {formatDate(set.createdAt)}
                  </p>
                </div>
                <div style={s.setActions}>
                  <button
                    style={s.btnSmPrimary}
                    onClick={() => handleFork(set.id)}
                    disabled={forkingId === set.id}
                  >
                    {forkingId === set.id ? "Копирование…" : "Добавить себе"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
