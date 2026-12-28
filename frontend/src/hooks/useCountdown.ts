import { useEffect, useState } from "react";

/** Возвращает оставшиеся секунды до deadline (0 когда истёк). */
export function useCountdown(deadline: number | undefined, offset = 0): number {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!deadline) { setSeconds(0); return; }

    const tick = () => {
      setSeconds(Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline,offset]);

  return seconds;
}
