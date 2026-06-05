// Client-side notification helpers: sound + vibration + browser notification.
import { toast } from "sonner";

let audioCtx: AudioContext | null = null;

function ensureCtx() {
  if (typeof window === "undefined") return null;
  audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
  return audioCtx;
}

function playTone(frequency: number, duration: number, delay = 0) {
  const ctx = ensureCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = frequency;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t0 = ctx.currentTime + delay / 1000;
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration / 1000);
    osc.start(t0);
    osc.stop(t0 + duration / 1000);
  } catch { /* noop */ }
}

function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* noop */ }
}

export type NotifyKind = "assigned" | "available" | "completed" | "info";

function profile(kind: NotifyKind) {
  switch (kind) {
    case "assigned":
      return { tones: [[900, 180, 0], [900, 180, 280]], vibration: [200, 100, 200] };
    case "available":
      return { tones: [[700, 400, 0]], vibration: [400] };
    case "completed":
      return { tones: [[1100, 100, 0], [1100, 100, 180], [1300, 120, 360]], vibration: [100, 80, 100, 80, 100] };
    case "info":
    default:
      return { tones: [[880, 250, 0]], vibration: [200, 80, 200] };
  }
}

export function notify(opts: { title: string; body?: string; kind?: NotifyKind }) {
  const p = profile(opts.kind ?? "info");
  for (const [f, d, delay] of p.tones) playTone(f, d, delay);
  vibrate(p.vibration);
  toast.success(opts.title, { description: opts.body });
  try {
    if (typeof window !== "undefined" && "Notification" in window
      && Notification.permission === "granted") {
      new Notification(opts.title, { body: opts.body });
    }
  } catch { /* noop */ }
}

export function requestNotificationPermission() {
  try {
    if (typeof window !== "undefined" && "Notification" in window
      && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  } catch { /* noop */ }
}
