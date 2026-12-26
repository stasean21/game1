import { useLayoutEffect, useRef, useState } from "react";
import { socket } from "../socket";
import type { QuestionMedia } from "../types";

type Target = { gameId: string; questionId: string; url: string };
const messages = {
  playing: "Воспроизводится",
  paused: "На паузе",
  ended: "Воспроизведение завершено",
  blocked: "На табло нажмите «Запустить на этом экране»",
  failed: "Табло не может открыть файл. Проверьте формат или замените файл.",
};
type Status = keyof typeof messages;
type Props = { gameId: string; questionId: string; media: QuestionMedia };

export function ScreenMedia({ gameId, questionId, media }: Props) {
  const element = useRef<HTMLMediaElement | null>(null);
  const [status, setStatus] = useState<Status>();
  const { url } = media;
  const start = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const node = element.current;
    if (!node) return;
    let active = true;
    let request = 0;
    const matches = (target: Target) =>
      target.gameId === gameId &&
      target.questionId === questionId &&
      target.url === url;
    function report(status: Status) {
      if (!active) return;
      setStatus(status);
      if (socket.connected)
        socket.emit("media:status", { gameId, questionId, url, status });
    }
    function play() {
      const id = ++request;
      node!.play().catch((err: DOMException) => {
        if (request !== id || err.name === "AbortError") return;
        report(err.name === "NotAllowedError" ? "blocked" : "failed");
      });
    }
    start.current = play;
    const onPlay = (target: Target) => {
      if (matches(target)) play();
    };
    const onPause = (target: Target) => {
      if (!matches(target)) return;
      ++request;
      node.pause();
      report(node.error ? "failed" : "paused");
    };
    const playing = () => report("playing");
    const paused = () => report(node.ended ? "ended" : "paused");
    const failed = () => report("failed");
    const disconnect = () => {
      ++request;
      node.pause();
    };
    node.addEventListener("playing", playing);
    node.addEventListener("pause", paused);
    node.addEventListener("ended", paused);
    node.addEventListener("error", failed);
    socket.on("media:play", onPlay);
    socket.on("media:pause", onPause);
    socket.on("disconnect", disconnect);
    if (node.error) failed();
    return () => {
      active = false;
      socket.off("media:play", onPlay);
      socket.off("media:pause", onPause);
      socket.off("disconnect", disconnect);
      node.removeEventListener("playing", playing);
      node.removeEventListener("pause", paused);
      node.removeEventListener("ended", paused);
      node.removeEventListener("error", failed);
      node.pause();
    };
  }, [gameId, questionId, url, media.type]);

  if (media.type === "image")
    return status === "failed" ? (
      <small>Изображение недоступно</small>
    ) : (
      <img
        src={url}
        alt="Иллюстрация к вопросу"
        onError={() => setStatus("failed")}
      />
    );
  return (
    <>
      {media.type === "audio" ? (
        <audio
          controls
          ref={(n) => {
            element.current = n;
          }}
          src={url}
        />
      ) : (
        <video
          playsInline
          controls
          ref={(n) => {
            element.current = n;
          }}
          src={url}
        />
      )}
      {status === "blocked" && (
        <button className="screenStart" onClick={() => start.current()}>
          Запустить на этом экране
        </button>
      )}
      {status === "failed" && <small role="alert">Медиафайл недоступен</small>}
    </>
  );
}

export function ScreenControls({
  gameId,
  questionId,
  media,
  control,
  connected,
}: Props & {
  control: (action: "play" | "pause") => void;
  connected: boolean;
}) {
  const [screens, set] = useState<Map<string, Status>>(new Map());
  useLayoutEffect(() => {
    function status(data: Target & { screen: string; status: Status }) {
      if (
        data.gameId === gameId &&
        data.questionId === questionId &&
        data.url === media.url
      )
        set((old) => new Map(old).set(data.screen, data.status));
    }
    function left(id: string) {
      set((old) => {
        const next = new Map(old);
        next.delete(id);
        return next;
      });
    }
    const clear = () => set(new Map());
    socket.on("media:status", status);
    socket.on("media:left", left);
    socket.on("disconnect", clear);
    return () => {
      socket.off("media:status", status);
      socket.off("media:left", left);
      socket.off("disconnect", clear);
    };
  }, [gameId, questionId, media.url]);
  return (
    <section className="screenControls">
      <strong>{media.type === "audio" ? "Аудио" : "Видео"} на табло</strong>
      <div className="row">
        <button
          className="blue"
          disabled={!connected}
          onClick={() => control("play")}
        >
          Воспроизвести
        </button>
        <button disabled={!connected} onClick={() => control("pause")}>
          Пауза
        </button>
      </div>
      <div role="status">
        {[...screens].map(([id, status], index) => (
          <small key={id}>
            {screens.size > 1 ? "Табло " + (index + 1) + " · " : ""}
            {messages[status]}
          </small>
        ))}
      </div>
    </section>
  );
}
