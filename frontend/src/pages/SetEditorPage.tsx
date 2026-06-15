import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import type { QuestionSet, ThemeTemplate, QuestionTemplate } from "../types";
import { useAuth } from "../context/AuthContext";
import { s } from "./setsStyles";

function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyQuestion(sortOrder: number): QuestionTemplate {
  return { id: genId(), price: 100, text: "", answer: "", type: "NORMAL", sortOrder };
}

function emptyTheme(sortOrder: number): ThemeTemplate {
  return { id: genId(), title: "", sortOrder, questions: [emptyQuestion(0)] };
}

export function SetEditorPage() {
  const { setId } = useParams<{ setId: string }>();
  const navigate = useNavigate();
  const { token, loading: authLoading } = useAuth();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [themes, setThemes] = useState<ThemeTemplate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [mediaErrors, setMediaErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!authLoading && !token) navigate("/login");
  }, [authLoading, token, navigate]);

  useEffect(() => {
    if (!setId || !token) return;
    fetch(`/api/question-sets/${setId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        if (!res.ok) throw new Error("Не удалось загрузить набор");
        return res.json();
      })
      .then((data: QuestionSet) => {
        setTitle(data.title);
        setDescription(data.description);
        setIsPublic(data.isPublic);
        setThemes(data.themes);
        setLoaded(true);
      })
      .catch((e) => setError((e as Error).message));
  }, [setId, token]);

  function handleAddTheme() {
    setThemes((prev) => [...prev, emptyTheme(prev.length)]);
  }

  function handleRemoveTheme(themeIdx: number) {
    setThemes((prev) => prev.filter((_, i) => i !== themeIdx));
  }

  function handleThemeTitle(themeIdx: number, value: string) {
    setThemes((prev) => prev.map((t, i) => (i === themeIdx ? { ...t, title: value } : t)));
  }

  function handleAddQuestion(themeIdx: number) {
    setThemes((prev) =>
      prev.map((t, i) => (i === themeIdx ? { ...t, questions: [...t.questions, emptyQuestion(t.questions.length)] } : t))
    );
  }

  function handleRemoveQuestion(themeIdx: number, qIdx: number) {
    setThemes((prev) =>
      prev.map((t, i) => (i === themeIdx ? { ...t, questions: t.questions.filter((_, j) => j !== qIdx) } : t))
    );
  }

  function handleQuestionField(
    themeIdx: number,
    qIdx: number,
    field: "price" | "text" | "answer",
    value: string | number
  ) {
    setThemes((prev) =>
      prev.map((t, i) =>
        i === themeIdx
          ? { ...t, questions: t.questions.map((q, j) => (j === qIdx ? { ...q, [field]: value } : q)) }
          : t
      )
    );
  }

  function setQuestionMedia(themeIdx: number, qIdx: number, media: { mediaType?: "image" | "audio" | "video"; mediaUrl?: string }) {
    setThemes((prev) =>
      prev.map((t, i) =>
        i === themeIdx
          ? {
              ...t,
              questions: t.questions.map((q, j) =>
                j === qIdx ? { ...q, mediaType: media.mediaType, mediaUrl: media.mediaUrl } : q
              ),
            }
          : t
      )
    );
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>, themeIdx: number, qIdx: number, questionId: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingId(questionId);
    setMediaErrors((prev) => ({ ...prev, [questionId]: "" }));
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Не удалось загрузить файл");
      setQuestionMedia(themeIdx, qIdx, { mediaType: data.mediaType, mediaUrl: data.mediaUrl });
    } catch (err) {
      setMediaErrors((prev) => ({ ...prev, [questionId]: (err as Error).message }));
    } finally {
      setUploadingId(null);
      e.target.value = "";
    }
  }

  function handleMediaRemove(themeIdx: number, qIdx: number) {
    setQuestionMedia(themeIdx, qIdx, { mediaType: undefined, mediaUrl: undefined });
  }

  async function handleSave() {
    if (!setId || !token) return;
    setSaving(true);
    setError(null);
    setSavedOk(false);
    try {
      const res = await fetch(`/api/question-sets/${setId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title,
          description,
          isPublic,
          themes: themes.map((t, themeIdx) => ({
            title: t.title,
            sortOrder: themeIdx,
            questions: t.questions.map((q, qIdx) => ({
              price: q.price,
              text: q.text,
              answer: q.answer,
              type: q.type,
              mediaType: q.mediaType,
              mediaUrl: q.mediaUrl,
              sortOrder: qIdx,
            })),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Не удалось сохранить набор");
      setSavedOk(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) {
    return (
      <div style={s.container}>
        {error ? <p style={s.error}>{error}</p> : <p style={s.dimmed}>Загрузка…</p>}
      </div>
    );
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.logo}>Редактор набора</h1>
        <button style={s.btnLink} onClick={() => navigate("/sets")}>
          ← К наборам
        </button>
      </div>

      {error && <p style={s.error}>{error}</p>}

      <div style={s.card}>
        <p style={s.label}>Название</p>
        <input style={{ ...s.editorInput, marginBottom: "12px" }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название набора" />
        <p style={s.label}>Описание</p>
        <input style={{ ...s.editorInput, marginBottom: "12px" }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Описание (необязательно)" />

        <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", color: "#E4E4E7", fontSize: "0.9rem" }}>
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
          Публичный набор
        </label>
      </div>

      <div style={s.card}>
        <p style={s.label}>Темы ({themes.length})</p>

        {themes.map((theme, themeIdx) => (
          <div key={theme.id} style={s.editorTheme}>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
              <input
                style={s.editorInput}
                placeholder="Название темы"
                value={theme.title}
                onChange={(e) => handleThemeTitle(themeIdx, e.target.value)}
              />
              <button style={s.btnRemove} onClick={() => handleRemoveTheme(themeIdx)} title="Удалить тему">
                ×
              </button>
            </div>

            {theme.questions.map((q, qIdx) => (
              <div key={q.id}>
                <div style={s.editorQRow}>
                  <input
                    type="number"
                    style={{ ...s.editorInput, width: "64px", flex: "none", textAlign: "center" }}
                    value={q.price}
                    onChange={(e) => handleQuestionField(themeIdx, qIdx, "price", Number(e.target.value))}
                    min={0}
                  />
                  <input
                    style={{ ...s.editorInput, flex: 2 }}
                    placeholder="Вопрос"
                    value={q.text}
                    onChange={(e) => handleQuestionField(themeIdx, qIdx, "text", e.target.value)}
                  />
                  <input
                    style={{ ...s.editorInput, flex: 1 }}
                    placeholder="Ответ"
                    value={q.answer}
                    onChange={(e) => handleQuestionField(themeIdx, qIdx, "answer", e.target.value)}
                  />
                  <button style={s.btnRemove} onClick={() => handleRemoveQuestion(themeIdx, qIdx)} title="Удалить вопрос">
                    ×
                  </button>
                </div>

                <div style={s.editorMediaRow}>
                  <span style={{ ...s.dimmed, fontSize: "0.72rem" }}>Медиа:</span>

                  {q.mediaType === "image" && q.mediaUrl && (
                    <img src={q.mediaUrl} alt="" style={{ width: "40px", height: "28px", borderRadius: "4px", objectFit: "cover", border: "1px solid rgba(255,255,255,0.1)" }} />
                  )}
                  {q.mediaType === "audio" && q.mediaUrl && <span title={q.mediaUrl}>🎵</span>}
                  {q.mediaType === "video" && q.mediaUrl && <span title={q.mediaUrl}>🎬</span>}

                  <label
                    style={{
                      ...s.btnEditorAdd,
                      cursor: uploadingId === q.id ? "wait" : "pointer",
                      opacity: uploadingId === q.id ? 0.6 : 1,
                      marginTop: 0,
                    }}
                  >
                    {uploadingId === q.id ? "Загрузка…" : q.mediaUrl ? "Заменить файл" : "Выбрать файл"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,video/mp4"
                      onChange={(e) => handleMediaUpload(e, themeIdx, qIdx, q.id)}
                      disabled={uploadingId === q.id}
                      style={{ display: "none" }}
                    />
                  </label>

                  {q.mediaUrl && (
                    <button style={s.btnRemove} onClick={() => handleMediaRemove(themeIdx, qIdx)} title="Убрать медиа">
                      ×
                    </button>
                  )}

                  {mediaErrors[q.id] && <span style={{ color: "#f87171", fontSize: "0.72rem" }}>{mediaErrors[q.id]}</span>}
                </div>
              </div>
            ))}

            <button style={s.btnEditorAdd} onClick={() => handleAddQuestion(themeIdx)}>
              + Вопрос
            </button>
          </div>
        ))}

        <button style={s.btnEditorAddTheme} onClick={handleAddTheme}>
          + Добавить тему
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <button style={{ ...s.btnSmPrimary, opacity: saving ? 0.6 : 1 }} disabled={saving} onClick={handleSave}>
          {saving ? "Сохранение…" : "Сохранить"}
        </button>
        {savedOk && <span style={{ color: "#10B981", fontSize: "0.8rem" }}>✓ Сохранено</span>}
      </div>
    </div>
  );
}
