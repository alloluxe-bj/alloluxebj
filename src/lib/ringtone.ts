// Looping ringtone using Web Audio API. No external assets.
let ctx: AudioContext | null = null;
let stopFn: (() => void) | null = null;

function ensureCtx() {
  if (typeof window === "undefined") return null;
  ctx = ctx || new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

export function startRingtone(kind: "incoming" | "outgoing" = "incoming") {
  stopRingtone();
  const c = ensureCtx();
  if (!c) return;

  let timer: any = null;
  let cancelled = false;

  const playOnce = () => {
    if (cancelled) return;
    try {
      const now = c.currentTime;
      // Two-tone ring: classic phone pattern
      const freqs = kind === "incoming" ? [880, 660] : [520, 420];
      const beepDur = 0.35;
      const gap = 0.15;
      freqs.forEach((f, i) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = "sine";
        osc.frequency.value = f;
        osc.connect(g); g.connect(c.destination);
        const t0 = now + i * (beepDur + gap);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + beepDur);
        osc.start(t0); osc.stop(t0 + beepDur + 0.02);
      });
    } catch { /* noop */ }
  };

  playOnce();
  timer = setInterval(playOnce, 2200);

  // Vibration loop for incoming
  let vibTimer: any = null;
  if (kind === "incoming") {
    try {
      navigator.vibrate?.([400, 200, 400, 200, 400]);
      vibTimer = setInterval(() => { try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch {} }, 2200);
    } catch {}
  }

  stopFn = () => {
    cancelled = true;
    if (timer) clearInterval(timer);
    if (vibTimer) clearInterval(vibTimer);
    try { navigator.vibrate?.(0); } catch {}
  };
}

export function stopRingtone() {
  if (stopFn) { stopFn(); stopFn = null; }
}
