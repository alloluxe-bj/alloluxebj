// Client-side notification helpers: sound + vibration + browser notification.
import { toast } from "sonner";

let audioCtx: AudioContext | null = null;

function playBeep(frequency = 880, duration = 250) {
  try {
    if (typeof window === "undefined") return;
    audioCtx = audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = frequency;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration / 1000);
    osc.start();
    osc.stop(audioCtx.currentTime + duration / 1000);
  } catch { /* noop */ }
}

function vibrate(pattern: number | number[] = [200, 80, 200]) {
  try { navigator.vibrate?.(pattern); } catch { /* noop */ }
}

export function notify(opts: { title: string; body?: string; type?: "info" | "success" }) {
  playBeep(opts.type === "success" ? 1100 : 880, 280);
  vibrate([200, 80, 200]);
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
