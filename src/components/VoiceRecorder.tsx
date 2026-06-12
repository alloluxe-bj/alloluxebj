import { useEffect, useRef, useState, useCallback } from "react";
import { Mic, Trash2, Send, Lock, ChevronUp } from "lucide-react";

/**
 * WhatsApp-style voice recorder.
 *
 *  Gestures (pointer events — works on touch + mouse):
 *   - Press & hold mic            → push-to-talk, release to finalize
 *   - Quick tap (<280ms, no drag) → lock recording (hands-free)
 *   - Slide LEFT while holding    → cancel
 *   - Slide UP while holding      → lock (hands-free)
 *
 *  Emits the recorded blob + duration via onComplete. Parent shows the
 *  preview / send UI it already has (unchanged), so audio playback stack
 *  stays untouched.
 */
type Props = {
  onComplete: (blob: Blob, durationMs: number) => void;
  onError?: (msg: string) => void;
  disabled?: boolean;
};

const CANCEL_THRESHOLD = 90;   // px to the left → cancel
const LOCK_THRESHOLD = 70;     // px upward     → lock
const TAP_MAX_MS = 280;        // shorter press → tap-to-lock
const TAP_MAX_DRAG = 8;        // px

export function VoiceRecorder({ onComplete, onError, disabled }: Props) {
  const [state, setState] = useState<"idle" | "recording" | "locked" | "canceling">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(28).fill(0.05));
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const acRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const pointerStart = useRef<{ x: number; y: number; t: number } | null>(null);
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
    setDragX(0); setDragY(0); setElapsed(0);
    setLevels(Array(28).fill(0.05));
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
        // RMS level for current frame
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
      /* meter is best-effort */
    }
  };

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
        const duration = Date.now() - startRef.current;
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
      setState("recording");
      tickRef.current = window.setInterval(() => {
        setElapsed(Date.now() - startRef.current);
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
    try { recRef.current?.stop(); } catch { /* noop */ }
  };

  // ----- Pointer gesture handling -----
  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || state !== "idle") return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointerStart.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    void startRecording();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointerStart.current || lockedRef.current) return;
    if (stateRef.current !== "recording" && stateRef.current !== "canceling") return;
    const dx = e.clientX - pointerStart.current.x;
    const dy = e.clientY - pointerStart.current.y;
    setDragX(Math.min(0, dx));
    setDragY(Math.min(0, dy));
    if (dx < -CANCEL_THRESHOLD) {
      // commit cancel on release
      setState("canceling");
    } else if (stateRef.current === "canceling" && dx > -CANCEL_THRESHOLD) {
      setState("recording");
    }
    if (dy < -LOCK_THRESHOLD) {
      lockedRef.current = true;
      setState("locked");
      setDragX(0); setDragY(0);
    }
  };

  const onPointerUp = () => {
    if (lockedRef.current) return; // locked: only buttons stop it
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start) return;
    const dt = Date.now() - start.t;
    const moved = Math.abs(dragX) + Math.abs(dragY);
    if (stateRef.current === "canceling") {
      stopRecording(true);
      return;
    }
    // Quick tap with almost no movement → switch to locked
    if (dt < TAP_MAX_MS && moved < TAP_MAX_DRAG) {
      lockedRef.current = true;
      setState("locked");
      setDragX(0); setDragY(0);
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
        title="Maintenir pour enregistrer · Glisser ⬆ pour bloquer · ⬅ pour annuler"
        className="w-10 h-10 inline-flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent active:scale-95 transition disabled:opacity-50 touch-none select-none"
      >
        <Mic className="w-5 h-5" />
      </button>
    );
  }

  // Recording / canceling / locked — full-width overlay replaces the input row
  const isCancel = state === "canceling";
  const isLocked = state === "locked";

  return (
    <div
      className="absolute inset-0 z-20 flex items-center gap-3 px-3 bg-card border-t animate-fade-in select-none"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { if (!lockedRef.current) stopRecording(true); }}
    >
      {/* Left: cancel (trash icon) */}
      <button
        type="button"
        onClick={() => stopRecording(true)}
        className={`w-10 h-10 rounded-full inline-flex items-center justify-center ${
          isCancel ? "bg-destructive text-destructive-foreground scale-110" : "text-muted-foreground hover:bg-accent"
        } transition`}
        title="Annuler"
      >
        <Trash2 className="w-5 h-5" />
      </button>

      {/* Middle: pulsing red dot, timer, live waveform */}
      <div className="flex-1 flex items-center gap-2 min-w-0">
        <span className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulse shrink-0" />
        <span className="text-sm tabular-nums w-12 shrink-0">{fmt(elapsed)}</span>
        <div className="flex-1 flex items-center justify-center gap-[2px] h-8 min-w-0 overflow-hidden">
          {levels.map((v, i) => (
            <span
              key={i}
              style={{ height: `${Math.max(8, v * 100)}%` }}
              className="w-[3px] rounded-full bg-primary transition-[height] duration-75"
            />
          ))}
        </div>
      </div>

      {/* Right: state-dependent control */}
      {isLocked ? (
        <>
          <div className="flex items-center gap-1 text-xs text-muted-foreground px-2">
            <Lock className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Bloqué</span>
          </div>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="w-11 h-11 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center shadow-md active:scale-95 transition"
            title="Envoyer"
          >
            <Send className="w-5 h-5" />
          </button>
        </>
      ) : (
        <div
          className="flex flex-col items-center gap-1 text-[10px] text-muted-foreground"
          style={{ transform: `translate(${dragX * 0.4}px, ${dragY * 0.4}px)` }}
        >
          <ChevronUp className="w-4 h-4 animate-bounce" />
          <span className="whitespace-nowrap">
            {isCancel ? "Relâcher pour annuler" : "↑ bloquer  ·  ← annuler"}
          </span>
        </div>
      )}
    </div>
  );
}
