import { useEffect, useRef, useState, useCallback } from "react";
import { Mic, Trash2, Send, Pause, Play, Lock } from "lucide-react";

/**
 * Voice recorder — inline, no overlays.
 *
 * Gestures (pointer events):
 *  - Press & hold mic            → push-to-talk, release to finalize
 *  - Quick tap (<280ms, no drag) → lock recording (hands-free)
 *  - Slide LEFT  (>90px)         → cancel on release
 *  - Slide UP    (>70px)         → lock (hands-free)
 *
 * While recording, the component renders a compact inline bar with:
 *   [cancel] [● timer] [mini waveform] [pause/resume] [send]
 * It never paints an overlay above sibling controls.
 */
type Props = {
  onComplete: (blob: Blob, durationMs: number) => void;
  onError?: (msg: string) => void;
  disabled?: boolean;
};

const CANCEL_THRESHOLD = 90;
const LOCK_THRESHOLD = 70;
const TAP_MAX_MS = 280;
const TAP_MAX_DRAG = 8;
const BARS = 22;

export function VoiceRecorder({ onComplete, onError, disabled }: Props) {
  const [state, setState] = useState<"idle" | "recording" | "locked" | "paused">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.05));

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startRef = useRef(0);
  const accumRef = useRef(0); // ms accumulated before current run (for pause)
  const runStartRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const acRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const pointerStart = useRef<{ x: number; y: number; t: number; dx: number; dy: number } | null>(null);
  const lockedRef = useRef(false);
  const cancelRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const cleanup = useCallback(() => {
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    try { analyserRef.current?.disconnect(); } catch { /* noop */ }
    analyserRef.current = null;
    try { acRef.current?.close(); } catch { /* noop */ }
    acRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recRef.current = null;
    chunksRef.current = [];
    lockedRef.current = false;
    cancelRef.current = false;
    pointerStart.current = null;
    accumRef.current = 0;
    setElapsed(0);
    setLevels(Array(BARS).fill(0.05));
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const startMeter = (stream: MediaStream) => {
    try {
      const AC: typeof AudioContext =
        (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
      const ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      src.connect(analyser);
      acRef.current = ac;
      analyserRef.current = analyser;
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        const a = analyserRef.current;
        if (!a) return;
        a.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        const lvl = Math.max(0.05, Math.min(1, rms * 3.5));
        setLevels((prev) => {
          const next = prev.slice(1);
          next.push(lvl);
          return next;
        });
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      /* best-effort */
    }
  };

  const totalElapsed = () => accumRef.current + (runStartRef.current ? Date.now() - runStartRef.current : 0);

  const startRecording = async () => {
    if (disabled) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : (MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "");
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const duration = totalElapsed();
        const wasCancel = cancelRef.current;
        const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
        cleanup();
        setState("idle");
        if (!wasCancel && duration > 250 && blob.size > 0) {
          onComplete(blob, duration);
        }
      };
      mr.start(100);
      recRef.current = mr;
      startRef.current = Date.now();
      runStartRef.current = Date.now();
      accumRef.current = 0;
      setState("recording");
      tickRef.current = window.setInterval(() => {
        setElapsed(totalElapsed());
      }, 100);
      startMeter(stream);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Micro inaccessible";
      onError?.(msg);
      cleanup();
      setState("idle");
    }
  };

  const stopRecording = (cancel = false) => {
    cancelRef.current = cancel;
    try {
      // Resume if paused so onstop fires reliably with final chunk
      if (recRef.current && recRef.current.state === "paused") recRef.current.resume();
      recRef.current?.stop();
    } catch { /* noop */ }
  };

  const togglePause = () => {
    const mr = recRef.current;
    if (!mr) return;
    if (mr.state === "recording") {
      try { mr.pause(); } catch { return; }
      accumRef.current += Date.now() - runStartRef.current;
      runStartRef.current = 0;
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      setState("paused");
    } else if (mr.state === "paused") {
      try { mr.resume(); } catch { return; }
      runStartRef.current = Date.now();
      if (streamRef.current && !rafRef.current) startMeter(streamRef.current);
      setState(lockedRef.current ? "locked" : "recording");
    }
  };

  // ----- Pointer gesture handling on the mic button (idle only) -----
  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || state !== "idle") return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointerStart.current = { x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, dy: 0 };
    void startRecording();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointerStart.current || lockedRef.current) return;
    if (stateRef.current !== "recording") return;
    const dx = e.clientX - pointerStart.current.x;
    const dy = e.clientY - pointerStart.current.y;
    pointerStart.current.dx = dx;
    pointerStart.current.dy = dy;
    if (dy < -LOCK_THRESHOLD) {
      lockedRef.current = true;
      setState("locked");
    }
  };

  const onPointerUp = () => {
    if (lockedRef.current) return;
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start) return;
    const dt = Date.now() - start.t;
    const moved = Math.abs(start.dx) + Math.abs(start.dy);
    if (start.dx < -CANCEL_THRESHOLD) {
      stopRecording(true);
      return;
    }
    if (dt < TAP_MAX_MS && moved < TAP_MAX_DRAG) {
      lockedRef.current = true;
      setState("locked");
      return;
    }
    stopRecording(false);
  };

  const fmt = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  if (state === "idle") {
    return (
      <button
        type="button"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { if (!lockedRef.current) stopRecording(true); }}
        disabled={disabled}
        title="Tap pour bloquer · Maintenir pour parler"
        className="w-10 h-10 inline-flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent active:scale-95 transition disabled:opacity-50 touch-none select-none"
      >
        <Mic className="w-5 h-5" />
      </button>
    );
  }

  const isPaused = state === "paused";
  const isLocked = state === "locked" || isPaused;

  // Inline compact bar — replaces only the mic slot, never overlays other controls
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-muted/70 px-2 py-1 border">
      <button
        type="button"
        onClick={() => stopRecording(true)}
        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition"
        title="Annuler"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <span
        className={`w-2 h-2 rounded-full bg-destructive shrink-0 ${isPaused ? "" : "animate-pulse"}`}
        aria-hidden
      />
      <span className="text-xs tabular-nums w-10 shrink-0 text-foreground/80">{fmt(elapsed)}</span>

      <div className="flex items-center gap-[2px] h-6 w-20 sm:w-28 overflow-hidden">
        {levels.map((v, i) => (
          <span
            key={i}
            style={{ height: `${Math.max(10, v * 100)}%` }}
            className={`w-[2px] rounded-full ${isPaused ? "bg-muted-foreground/50" : "bg-primary"} transition-[height] duration-75`}
          />
        ))}
      </div>

      {isLocked && (
        <Lock className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden />
      )}

      <button
        type="button"
        onClick={togglePause}
        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-accent transition"
        title={isPaused ? "Reprendre" : "Pause"}
      >
        {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={() => stopRecording(false)}
        className="w-9 h-9 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center shadow active:scale-95 transition"
        title="Envoyer"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
}
