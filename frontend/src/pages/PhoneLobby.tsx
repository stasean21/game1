import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LobbyMember } from "../types";
import { socket } from "../socket";
import s from "./PlayerPage.module.css";

export type Identity = {
  gameId: string;
  teamId: string;
  id: string;
  captain: boolean;
  members?: LobbyMember[];
};
export type Signup = {
  teamName: string;
  avatar: string;
  color: string;
  size?: number;
};
const colors = ["#076bef", "#854fea", "#009c77", "#f78430", "#eb467e"];
const avatars = ["★", "◆", "▲", "●", "✦"];
function Install() {
  const [prompt, setPrompt] = useState<
    Event & { prompt: () => Promise<void> }
  >();
  const [installed, setInstalled] = useState(
    window.matchMedia("(display-mode: standalone)").matches,
  );
  useEffect(() => {
    const receive = (e: Event) => {
      e.preventDefault();
      setPrompt(e as NonNullable<typeof prompt>);
    };
    const done = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", receive);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", receive);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (installed) return null;
  if (prompt)
    return (
      <button
        type="button"
        className={s.light}
        onClick={() => {
          void prompt.prompt().catch(() => {});
          setPrompt(undefined);
        }}
      >
        Установить пульт
      </button>
    );
  return (
    <small>
      {window.isSecureContext
        ? "Для быстрого входа откройте меню браузера и выберите «На экран Домой» или «Установить приложение»."
        : "Для установки пульта откройте игру по HTTPS."}
    </small>
  );
}
export function PhoneCode() {
  const [value, setValue] = useState("");
  const navigate = useNavigate();
  const previous = localStorage.getItem("phoneLast");
  return (
    <main className={s.page}>
      <form
        className={s.join}
        onSubmit={(e) => {
          e.preventDefault();
          navigate("/player/" + value);
        }}
      >
        <b className={s.blue}>Своя игра</b>
        <h1>Вход в игру</h1>
        <label>
          Введите код с общего экрана
          <input
            aria-label="Код игры"
            autoComplete="off"
            autoCapitalize="characters"
            className={s.code}
            placeholder="ABC123"
            maxLength={6}
            value={value}
            onChange={(e) =>
              setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
            }
          />
        </label>
        <button disabled={value.length !== 6}>Продолжить</button>
        {previous && /^[A-Z0-9]{6}$/.test(previous) && (
          <button
            type="button"
            className={s.light}
            onClick={() => navigate("/player/" + previous)}
          >
            Вернуться в {previous}
          </button>
        )}
        <Install />
      </form>
    </main>
  );
}

export function PhoneJoin({
  gameId,
  online,
  joining,
  error,
  enter,
}: {
  gameId: string;
  online: boolean;
  joining: boolean;
  error: string | null;
  enter: (data: Signup) => void;
}) {
  const [teamName, setTeamName] = useState("");
  const [size, setSize] = useState<number>();
  const [avatar, setAvatar] = useState(avatars[0]);
  const [color, setColor] = useState(colors[0]);
  const navigate = useNavigate();
  return (
    <form
      className={s.join}
      onSubmit={(e) => {
        e.preventDefault();
        if (online && !joining)
          enter({
            teamName,
            avatar,
            color,
            size,
          });
      }}
    >
      <button
        type="button"
        className={s.link}
        onClick={() => navigate("/player")}
      >
        ‹ Игра {gameId}
      </button>
      <h1>Ваша команда</h1>
      <label>
        <span className={s.split}>Название команды <small>{Array.from(teamName).length} / 25</small></span>
        <input required placeholder="Знатоки" value={teamName}
          onChange={e => setTeamName(Array.from(e.target.value.normalize("NFC")).slice(0, 25).join(""))} />
      </label>
      <div>
        <b>Сколько вас в команде?</b>
        <div className={s.count}>
          <button type="button" aria-label="Уменьшить" disabled={!size} onClick={() => setSize(size && size > 1 ? size - 1 : undefined)}>−</button>
          <input type="number" aria-label="Число участников" placeholder="Необязательно"
            min={1} max={2147483647} value={size ?? ""} onChange={e => setSize(e.target.value ? Number(e.target.value) : undefined)} />
          <button type="button" aria-label="Увеличить" disabled={size === 2147483647} onClick={() => setSize((size ?? 0) + 1)}>+</button>
        </div>
      </div>
      <b>Значок и цвет команды</b>
      <div className={s.picks}>
        {avatars.map((a) => (
          <button
            type="button"
            key={a}
            style={{ color }}
            aria-label={"Аватар " + a}
            aria-pressed={a === avatar}
            onClick={() => setAvatar(a)}
          >
            {a}
          </button>
        ))}
      </div>
      <div className={s.picks}>
        {colors.map((c, i) => (
          <button
            type="button"
            key={c}
            style={{ background: c }}
            aria-label={
              ["Синий", "Фиолетовый", "Зелёный", "Оранжевый", "Розовый"][i]
            }
            aria-pressed={color === c}
            onClick={() => setColor(c)}
          >
            {color === c ? "✓" : ""}
          </button>
        ))}
      </div>
      <small>Один телефон на всю команду</small>
      {error && <p role="alert">{error}</p>}
      <button
        disabled={
          joining ||
          !online ||
          !teamName.trim()
        }
      >
        {joining ? "Подключаемся…" : online ? "Войти в игру" : "Нет связи"}
      </button>
    </form>
  );
}

export function PhoneLobby({
  me,
  team,
  online,
  lag,
  vibration,
  toggle,
  token,
}: {
  me: Identity;
  team: string;
  online: boolean;
  lag: boolean;
  vibration: boolean;
  toggle: () => void;
  token: string;
}) {
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const ready = me.members?.find((m) => m.id === me.id)?.ready;
  function act(action: string) {
    if (!online || pending || !socket.connected) return;
    setPending(true);
    const start = Date.now();
    socket
      .timeout(4000)
      .emit(
        "phone:lobby",
        {
          gameId: me.gameId,
          teamId: me.teamId,
          token,
          action,
          ready: !ready,
        },
        (err: Error | null, ok: boolean) => {
          setPending(false);
          if (err || !ok)
            return setNote("Нет подтверждения. Повторите попытку.");
          if (action === "test" && vibration) navigator.vibrate?.(40);
          setNote(
            action === "test"
              ? "Сигнал принят · " + (Date.now() - start) + " мс"
              : "",
          );
        },
      );
  }
  return (
    <section className={s.join}>
      <div className={s.split}>
        <b className={s.blue}>Игра {me.gameId}</b>
        <small role="status">
          {online ? (lag ? "Слабая связь" : "На связи") : "Нет связи"}
        </small>
      </div>
      <h1 className={s.teamTitle}>{team}</h1>
      <small>Этот телефон — пульт всей команды</small>
      {"vibrate" in navigator && (
        <label className={s.split}>
          Вибрация
          <input type="checkbox" checked={vibration} onChange={toggle} />
        </label>
      )}
      <button
        className={s.light}
        disabled={!online || pending}
        onClick={() => act("test")}
      >
        Проверить кнопку
      </button>
      {note && <small role="status">{note}</small>}
      <button disabled={!online || pending} onClick={() => act("ready")}>
        {ready ? "Готовы ✓ · Отменить" : "Мы готовы"}
      </button>
    </section>
  );
}
