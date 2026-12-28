import { useEffect, useState } from "react";
import { socket } from "../socket";

export function usePhone(active: boolean) {
  const [lag, setLag] = useState(false);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let alive = true;
    function ping() {
      if (!socket.connected) return;
      const start = Date.now();
      socket.volatile
        .timeout(3000)
        .emit("phone:ping", (err: Error | null, serverTime: number) => {
          if (!alive || !socket.connected) return;
          const rtt = Date.now() - start;
          setLag(!!err || rtt > 650);
          if (!err && rtt <= 650)
            setOffset(Math.round(serverTime - start - rtt / 2));
        });
    }
    socket.on("connect", ping);
    const id = setInterval(ping, 6000);
    const online = () => {
      if (!socket.connected) socket.connect();
      else ping();
    };
    window.addEventListener("online", online);
    return () => {
      alive = false;
      socket.off("connect", ping);
      clearInterval(id);
      window.removeEventListener("online", online);
    };
  }, []);
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined,
      disposed = false;
    async function acquire() {
      if (document.visibilityState !== "visible" || (lock && !lock.released))
        return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed) await next.release();
        else lock = next;
      } catch {
        /* В браузере сохраняется обычный режим питания. */
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
  return { lag, offset };
}
