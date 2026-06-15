import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { s } from "./setsStyles";

export function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, displayName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Не удалось зарегистрироваться");
      login(data.token, data.user);
      navigate("/sets");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={s.container}>
      <h1 style={s.logo}>СВОЯ ИГРА</h1>
      <p style={s.subtitle}>Регистрация</p>

      {error && <p style={s.error}>{error}</p>}

      <form style={s.card} onSubmit={handleSubmit}>
        <p style={s.label}>Имя</p>
        <input
          style={{ ...s.editorInput, width: "100%", marginBottom: "12px", boxSizing: "border-box" }}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
        />
        <p style={s.label}>Email</p>
        <input
          style={{ ...s.editorInput, width: "100%", marginBottom: "12px", boxSizing: "border-box" }}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <p style={s.label}>Пароль</p>
        <input
          style={{ ...s.editorInput, width: "100%", marginBottom: "16px", boxSizing: "border-box" }}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />
        <button style={{ ...s.btnPrimary, opacity: submitting ? 0.6 : 1 }} disabled={submitting} type="submit">
          {submitting ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </button>
      </form>

      <p style={s.dimmed}>
        Уже есть аккаунт?{" "}
        <Link to="/login" style={{ color: "#6366F1" }}>
          Войти
        </Link>
      </p>
    </div>
  );
}
