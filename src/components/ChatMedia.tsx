import { useEffect, useRef, useState } from "react";
import { Play, Pause, X, Download, ZoomIn, ZoomOut } from "lucide-react";

/** Global single-active-audio coordinator: starting one player pauses others. */
const audioBus = new Set<HTMLAudioElement>();
function registerAudio(el: HTMLAudioElement) {
  audioBus.add(el);
  return () => { audioBus.delete(el); };
}
function pauseOthers(except: HTMLAudioElement) {
  audioBus.forEach((a) => { if (a !== except && !a.paused) a.pause(); });
}

/** Voice note player — stable across signed-URL refreshes.
 *  - Captures the FIRST non-null src and ignores subsequent changes
 *    (signed URLs rotate on every messages query refetch — otherwise the
 *    <audio> element rebinds mid-playback and the sound cuts).
 *  - Lazy: nothing loads until the user clicks play.
 *  - Single-instance global: playing one voice note pauses any other.
 *  - WhatsApp-style waveform with click-to-seek.
 */
/** Smart auto-play coordination for consecutive same-sender voice notes.
 *  When a voice ends naturally, it dispatches a 'voice-autoplay' event to the
 *  next message id. Any pause/seek triggered manually breaks the chain. */
const VOICE_AUTOPLAY_EVENT = "voice-autoplay";

export function VoicePlayer({
  src, mine, id, nextId, autoChain,
}: {
  src: string | null; mine?: boolean;
  /** Stable message id, used to receive auto-play events. */
  id?: string;
  /** Next consecutive voice message id from the same sender, if any. */
  nextId?: string | null;
  /** Whether to participate in the auto-chain (default true). */
  autoChain?: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const stableSrcRef = useRef<string | null>(null);
  if (src && !stableSrcRef.current) stableSrcRef.current = src;

  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<1 | 1.25 | 1.5 | 2>(1);
  const SPEEDS: (1 | 1.25 | 1.5 | 2)[] = [1, 1.25, 1.5, 2];

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    return registerAudio(el);
  }, []);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) { try { el.pause(); } catch { /* noop */ } }
    };
  }, []);

  // Listen for auto-play trigger targeted at this id
  useEffect(() => {
    if (!id || autoChain === false) return;
    const handler = (e: Event) => {
      const detail: any = (e as CustomEvent).detail;
      if (!detail || detail.id !== id) return;
      const el = audioRef.current;
      if (!el) return;
      pauseOthers(el);
      setError(null);
      el.playbackRate = speed;
      el.play().catch(() => { /* autoplay blocked */ });
    };
    window.addEventListener(VOICE_AUTOPLAY_EVENT, handler as EventListener);
    return () => window.removeEventListener(VOICE_AUTOPLAY_EVENT, handler as EventListener);
  }, [id, autoChain, speed]);

  async function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) { el.pause(); return; }
    setError(null);
    pauseOthers(el);
    try {
      if (el.readyState < 2) setLoading(true);
      el.playbackRate = speed;
      await el.play();
    } catch {
      setError("Lecture refusée");
    } finally {
      setLoading(false);
    }
  }

  function handleEnded() {
    setPlaying(false); setPos(0);
    // Auto-chain: fire next id only when ended naturally
    if (nextId && autoChain !== false) {
      window.dispatchEvent(new CustomEvent(VOICE_AUTOPLAY_EVENT, { detail: { id: nextId } }));
    }
  }

  function onSeek(e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) {
    const el = audioRef.current;
    if (!el || !isFinite(dur) || dur <= 0) return;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    el.currentTime = ratio * dur;
    setPos(el.currentTime);
  }

  function cycleSpeed() {
    const idx = SPEEDS.indexOf(speed);
    setSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  }

  const fmt = (s: number) => {
    if (!isFinite(s) || s < 0) return "0:00";
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  const audioSrc = stableSrcRef.current ?? undefined;
  const progress = dur > 0 ? (pos / dur) * 100 : 0;
  const bars = 32;

  return (
    <div className={`flex items-center gap-2 min-w-[240px] max-w-[300px] ${mine ? "text-primary-foreground" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={!audioSrc}
        className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${
          mine ? "bg-primary-foreground/20 hover:bg-primary-foreground/30"
               : "bg-primary/15 hover:bg-primary/25 text-primary"
        } disabled:opacity-50`}
        title={playing ? "Pause" : "Lire"}
      >
        {loading ? (
          <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
        ) : playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div
          className="relative h-6 cursor-pointer flex items-center gap-[2px] touch-none"
          onClick={onSeek}
          onTouchStart={onSeek}
          onTouchMove={onSeek}
          role="slider"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {Array.from({ length: bars }).map((_, i) => {
            const h = 30 + ((i * 53) % 70);
            const active = (i / bars) * 100 <= progress;
            return (
              <span
                key={i}
                style={{ height: `${h}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  active
                    ? (mine ? "bg-primary-foreground" : "bg-primary")
                    : (mine ? "bg-primary-foreground/35" : "bg-muted-foreground/35")
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-1 text-[10px] opacity-80">
          <span>{error ? error : fmt(playing || pos > 0 ? pos : dur)}</span>
          <span>{dur > 0 ? fmt(dur) : "--:--"}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={cycleSpeed}
        className={`shrink-0 text-[10px] font-semibold rounded-full px-2 py-1 transition ${
          mine ? "bg-primary-foreground/20 hover:bg-primary-foreground/30"
               : "bg-primary/10 hover:bg-primary/20 text-primary"
        }`}
        title="Vitesse de lecture"
      >
        {speed}×
      </button>
      <audio
        ref={audioRef}
        src={audioSrc}
        preload="none"
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) setDur(d); }}
        onDurationChange={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) setDur(d); }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onEnded={handleEnded}
        onError={() => { setError("Erreur de lecture"); setPlaying(false); setLoading(false); }}
      />
    </div>
  );
}

/** Inline image bubble + full-screen lightbox with pinch/zoom (mouse wheel + buttons). */
export function ImageBubble({ src, thumb, alt }: { src: string | null; thumb?: string | null; alt?: string }) {
  const [open, setOpen] = useState(false);
  const display = thumb ?? src ?? "";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block rounded-lg overflow-hidden max-w-[240px]">
        <img
          loading="lazy"
          src={display}
          alt={alt ?? "Image"}
          className="max-w-full max-h-[260px] object-cover rounded-lg hover:opacity-95"
        />
      </button>
      {open && <Lightbox src={src ?? display} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Sticker bubble — no background, just the image, smaller. */
export function StickerBubble({ src, alt }: { src: string | null; alt?: string }) {
  if (!src) return null;
  return <img loading="lazy" src={src} alt={alt ?? "Sticker"} className="w-32 h-32 object-contain" />;
}

function Lightbox({ src, alt, onClose }: { src: string; alt?: string; onClose: () => void }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center" onClick={onClose}>
      <div className="absolute top-3 right-3 flex gap-2 z-10">
        <button className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setScale((s) => Math.max(0.5, s - 0.25)); }}>
          <ZoomOut className="w-5 h-5" />
        </button>
        <button className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); setScale((s) => Math.min(5, s + 0.25)); }}>
          <ZoomIn className="w-5 h-5" />
        </button>
        <a href={src} target="_blank" rel="noreferrer" download
           onClick={(e) => e.stopPropagation()}
           className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center">
          <Download className="w-5 h-5" />
        </a>
        <button className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center" onClick={onClose}>
          <X className="w-5 h-5" />
        </button>
      </div>
      <img
        src={src}
        alt={alt}
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => { setScale((s) => Math.min(5, Math.max(0.5, s - e.deltaY * 0.002))); }}
        style={{ transform: `scale(${scale})`, transition: "transform 0.1s" }}
        className="max-w-[95vw] max-h-[95vh] object-contain select-none cursor-zoom-in"
      />
    </div>
  );
}

/** Built-in sticker pack (emoji-as-sticker). Free, instant, no licensing. */
export const STICKERS: { id: string; emoji: string; label: string }[] = [
  "😀","😂","😍","🥰","😎","🤔","😴","😭","🤣","😘",
  "👍","👏","🙌","🙏","💪","🤝","✌️","👊","🤞","🤗",
  "❤️","🧡","💛","💚","💙","💜","🤍","💖","💔","💯",
  "🔥","✨","🎉","🎊","🥳","🎂","🎁","💐","🌹","🌸",
  "✅","❌","⚠️","💡","📌","📞","💬","🤙","🚀","⭐",
].map((e, i) => ({ id: `s${i}`, emoji: e, label: e }));

export function StickerPicker({ onPick, onClose }: { onPick: (s: { id: string; emoji: string }) => void; onClose: () => void }) {
  return (
    <div className="absolute bottom-full mb-2 right-0 z-30 bg-popover border rounded-xl shadow-xl p-2 w-72 max-h-72 overflow-auto">
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="text-xs font-medium text-muted-foreground">Stickers</span>
        <button onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-6 gap-1">
        {STICKERS.map((s) => (
          <button key={s.id} type="button" onClick={() => onPick(s)}
            className="aspect-square text-2xl hover:bg-accent rounded-lg flex items-center justify-center">
            {s.emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
