import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LobbyMember } from "../types";
import { socket } from "../socket";
import s from "./PlayerPage.module.css";

export type Identity = {
  gameId: string;
  teamId: string;
  id: string;
  code?: string;
  captain: boolean;
  members?: LobbyMember[];
};
export type Signup = {
  teamName: string;
  name: string;
  avatar: string;
  color: string;
  size?: number;
  teamId?: string;
  code?: string;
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
  const [select, setSelect] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [name, setName] = useState("");
  const [size, setSize] = useState("");
  const [avatar, setAvatar] = useState(avatars[0]);
  const [color, setColor] = useState(colors[0]);
  const [code, setCode] = useState("");
  const [teamId, setTeamId] = useState("");
  const [choices, setChoices] = useState<{ id: string; name: string }[]>([]);
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    if (!select || !online) return;
    let live = true;
    const refresh = () =>
      socket
        .timeout(4000)
        .emit(
          "phone:list",
          { gameId },
          (
            err: Error | null,
            data: { teams?: typeof choices; error?: string },
          ) => {
            if (!live) return;
            setNotice(
              err
                ? "Нет ответа от сервера"
                : (data.error ??
                    (data.teams?.length ? "" : "Пока нет доступных команд")),
            );
            setChoices(data?.teams ?? []);
          },
        );
    refresh();
    const id = setInterval(refresh, 6000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [select, gameId, online]);
  return (
    <form
      className={s.join}
      onSubmit={(e) => {
        e.preventDefault();
        if (online && !joining)
          enter({
            teamName,
            name: name.trim() || teamName.trim(),
            avatar,
            color,
            size: !select && size ? Number(size) : undefined,
            teamId: select ? teamId : undefined,
            code: select ? code : undefined,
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
      <div className={s.segment}>
        {["Создать", "Выбрать"].map((label, i) => (
          <button
            type="button"
            key={label}
            aria-pressed={select === !!i}
            onClick={() => setSelect(!!i)}
          >
            {label}
          </button>
        ))}
      </div>
      {select ? (
        <>
          <label>
            Команда
            <select
              required
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            >
              <option value="">Выберите команду</option>
              {choices.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {notice && <small>{notice}</small>}
          <label>
            Код команды от капитана
            <input
              required
              inputMode="numeric"
              placeholder="6 цифр"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        </>
      ) : (
        <label>
          Название команды
          <input
            required
            maxLength={24}
            placeholder="Знатоки"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
          />
        </label>
      )}
      <label>
        Ваше имя
        <input
          required={select}
          maxLength={24}
          value={name}
          placeholder={
            select ? "Имя" : teamName || "По умолчанию название команды"
          }
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {!select && (
        <label>
          Сколько вас в команде?
          <input
            type="number"
            min={1}
            step={1}
            max={2147483647}
            placeholder="Необязательно"
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
      )}
      <b>Аватар и цвет</b>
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
      {error && <p role="alert">{error}</p>}
      <button
        disabled={
          joining ||
          !online ||
          (select
            ? !teamId || !name.trim() || code.length !== 6
            : !teamName.trim())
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
  function act(action: string, target?: string) {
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
          target,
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
      <h1>{team}</h1>
      {me.code && (
        <div className={s.invite}>
          <small>Код команды</small>
          <strong>
            {me.code.slice(0, 3)} {me.code.slice(3)}
          </strong>
          <small>Сообщите его только своей команде</small>
        </div>
      )}
      {me.members?.map((m) => (
        <div key={m.id} className={s.member}>
          <i style={{ background: m.color }}>{m.avatar}</i>
          <span>
            <b>
              {m.name}
              {m.id === me.id ? " · вы" : ""}
            </b>
            <small>
              {m.captain ? "Капитан · " : ""}
              {!m.online ? "Нет связи" : m.ready ? "Готов" : "Ожидание"}
            </small>
          </span>
          {me.captain && !m.captain && m.online && (
            <button
              className={s.link}
              disabled={!online || pending}
              onClick={() => {
                if (confirm("Назначить капитаном " + m.name + "?"))
                  act("captain", m.id);
              }}
            >
              Назначить
            </button>
          )}
        </div>
      ))}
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
        {ready ? "Готов ✓ · Отменить" : "Я готов"}
      </button>
    </section>
  );
}
