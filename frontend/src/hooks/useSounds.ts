import { useRef, useCallback, useEffect, useMemo } from "react";

export function useSounds() {
  const ctxRef = useRef<AudioContext | null>(null);

  function getCtx(): AudioContext {
    if (!ctxRef.current || ctxRef.current.state === "closed") {
      ctxRef.current = new AudioContext();
    }
    if (ctxRef.current.state === "suspended") {
      ctxRef.current.resume();
    }
    return ctxRef.current;
  }

  // Resume audio context on first user interaction (browser autoplay policy)
  useEffect(() => {
    const resume = () => { ctxRef.current?.resume(); };
    document.addEventListener("click", resume, { once: true });
    document.addEventListener("touchstart", resume, { once: true });
    return () => {
      document.removeEventListener("click", resume);
      document.removeEventListener("touchstart", resume);
    };
  }, []);

  // Short sharp buzzer hit — someone rang in
  const playBuzz = useCallback(() => {
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "square";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch { /* autoplay blocked — silent fail */ }
  }, []);

  // Ascending three-note ding — correct answer
  const playCorrect = useCallback(() => {
    try {
      const ctx = getCtx();
      [784, 988, 1319].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.11;
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.start(t);
        osc.stop(t + 0.22);
      });
    } catch { /* silent fail */ }
  }, []);

  // Descending sawtooth — wrong answer
  const playWrong = useCallback(() => {
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.45);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    } catch { /* silent fail */ }
  }, []);

  // Восходящая золотая фанфара — открытие вопроса
  const playOpenQuestion = useCallback(() => {
    try {
      const ctx = getCtx();
      [523, 659, 784].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "triangle";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.07;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.start(t);
        osc.stop(t + 0.35);
      });
    } catch { /* silent fail */ }
  }, []);

  // Короткий торжественный аккорд — смена лидера
  const playLeaderChange = useCallback(() => {
    try {
      const ctx = getCtx();
      [659, 830, 988, 1318].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = ctx.currentTime + i * 0.05;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    } catch { /* silent fail */ }
  }, []);

  // Барабанная дробь-наезд — начало раунда
  const playRoundStart = useCallback(() => {
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      for (let i = 0; i < 6; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "square";
        osc.frequency.value = 110;
        const t = now + i * 0.09;
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.start(t);
        osc.stop(t + 0.08);
      }
      const horn = ctx.createOscillator();
      const hornGain = ctx.createGain();
      horn.connect(hornGain);
      hornGain.connect(ctx.destination);
      horn.type = "sawtooth";
      horn.frequency.setValueAtTime(220, now + 0.6);
      horn.frequency.exponentialRampToValueAtTime(440, now + 0.95);
      hornGain.gain.setValueAtTime(0.001, now + 0.6);
      hornGain.gain.exponentialRampToValueAtTime(0.18, now + 0.7);
      hornGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      horn.start(now + 0.6);
      horn.stop(now + 1.0);
    } catch { /* silent fail */ }
  }, []);

  // Финальная победная мелодия — конец игры
  const playGameOver = useCallback(() => {
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      [523, 659, 784, 1046, 1318].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "triangle";
        osc.frequency.value = freq;
        const t = now + i * 0.18;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.22, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    } catch { /* silent fail */ }
  }, []);

  // Тиканье таймера — громче с уменьшением оставшихся секунд (5..1)
  const playTick = useCallback((secondsLeft: number) => {
    try {
      const ctx = getCtx();
      const now = ctx.currentTime;
      const volume = Math.min(0.5, 0.12 + (5 - secondsLeft) * 0.08);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "square";
      osc.frequency.value = 1000;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch { /* silent fail */ }
  }, []);

  return useMemo(
    () => ({ playBuzz, playCorrect, playWrong, playOpenQuestion, playLeaderChange, playRoundStart, playGameOver, playTick }),
    [playBuzz, playCorrect, playWrong, playOpenQuestion, playLeaderChange, playRoundStart, playGameOver, playTick]
  );
}
