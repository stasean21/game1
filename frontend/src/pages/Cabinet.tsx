import { Library } from "./Library";
import { useEffect, useState, type FormEvent } from "react";
import { HostPage } from "./HostPage";
import { Organizer, Tabs, Icon, CabinetHeader } from "./Organizer";
import { hostKeys } from "../hostKeys";
import "./organizer.css";
type User = { name: string; email: string };
function changedSession() {
  localStorage.setItem("organizer-session", String(Date.now()));
  location.reload();
}
export function Cabinet({
  host = false,
  library = false,
}: {
  host?: boolean;
  library?: boolean;
}) {
  const [user, set] = useState<User | null>();
  const [error, warn] = useState("");
  const [mode, choose] = useState(0);
  const [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    async function init() {
      const response = await fetch("/api/account");
      if (response.status === 401) {
        if (active) set(null);
        return;
      }
      if (!response.ok) throw Error();
      const owner = await response.json();
      if (host) {
        const list = await fetch("/api/games");
        if (!list.ok) throw Error();
        const games = await list.json();
        if (!active) return;
        hostKeys.clear();
        for (const game of games) hostKeys.set(game.id, game.hostToken);
      }
      if (active) set(owner);
    }
    init().catch(() => {
      if (active) warn("Не удалось загрузить кабинет. Обновите страницу.");
    });
    const sync = (e: StorageEvent) => {
      if (e.key === "organizer-session") location.reload();
    };
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      window.removeEventListener("storage", sync);
    };
  }, [host]);
  async function send(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    wait(true);
    warn("");
    try {
      const response = await fetch(
        "/api/account/" + (!e ? "logout" : mode ? "register" : "login"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: e
            ? JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))
            : undefined,
        },
      );
      if (response.ok) changedSession();
      else warn((await response.json()).error);
    } catch {
      warn("Проверьте соединение и попробуйте ещё раз");
    } finally {
      wait(false);
    }
  }
  if (user && host) return <HostPage />;
  return (
    <div className="organizer">
      {error && (
        <p role="alert" style={{ padding: 14, textAlign: "center" }}>
          {error}
        </p>
      )}
      {user === undefined ? (
        !error && "Загрузка…"
      ) : user ? (
        library ? (
          <>
            <CabinetHeader
              user={user}
              logout={() => send()}
              page={2}
              navigate={(i) => {
                if (i !== 2)
                  location.assign(
                    [
                      "/dashboard",
                      "/dashboard?history",
                      "/library",
                      "/dashboard?analytics",
                    ][i],
                  );
              }}
            />
            <Library />
          </>
        ) : (
          <Organizer user={user} logout={() => send()} />
        )
      ) : (
        <div className="auth">
          <div className="row">
            <span className="mark">
              <Icon i={0} />
            </span>
            <strong>Своя игра</strong>
          </div>
          <section>
            <form onSubmit={send}>
              <h1>Кабинет организатора</h1>
              <Tabs
                names={["Вход", "Регистрация"]}
                value={mode}
                change={(i) => {
                  choose(i);
                  warn("");
                }}
              />
              {mode === 1 && (
                <label>
                  Имя
                  <input
                    name="name"
                    autoComplete="name"
                    maxLength={60}
                    required
                  />
                </label>
              )}
              <label>
                Электронная почта
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Пароль
                <input
                  type="password"
                  autoComplete={mode ? "new-password" : "current-password"}
                  name="password"
                  minLength={10}
                  maxLength={256}
                  placeholder="От 10 символов"
                  required
                />
              </label>
              <button className="primary" disabled={busy}>
                {mode ? "Создать аккаунт" : "Войти"}
              </button>
              <small>Команды входят по QR-коду без регистрации.</small>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
