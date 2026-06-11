import { useEffect, useRef, useState } from "react";
import { Play, Pause, X, Download, ZoomIn, ZoomOut } from "lucide-react";

/** Voice note player — downloads the full file before playback so it cannot
 *  cut mid-way on flaky networks. Shows progress + duration + retry on error.
 */
export function VoicePlayer({ src, mine }: { src: string | null; mine?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    let url: string | null = null;
    setLoading(true); setError(null);
    (async () => {
      try {
        const r = await fetch(src);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const blob = await r.blob();
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
        setLoading(false);
      } catch (e: any) {
        if (!cancelled) { setError(e.message || "Erreur"); setLoading(false); }
      }
    })();
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [src, retry]);

  function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) { el.pause(); }
    else {
      const p = el.play();
      if (p?.catch) p.catch(() => { setError("Lecture refusée"); });
    }
  }

  const fmt = (s: number) => {
    if (!isFinite(s)) return "0:00";
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  return (
    <div className={`flex items-center gap-2 min-w-[200px] max-w-[260px] ${mine ? "text-primary-foreground" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={loading || !!error}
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
        <div className={`h-1.5 rounded-full overflow-hidden ${mine ? "bg-primary-foreground/20" : "bg-muted-foreground/20"}`}>
          <div
            className={`h-full ${mine ? "bg-primary-foreground" : "bg-primary"} transition-[width] duration-100`}
            style={{ width: `${dur > 0 ? (pos / dur) * 100 : 0}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-1 text-[10px] opacity-80">
          <span>{error ? "Erreur" : (loading ? "Chargement…" : fmt(pos))}</span>
          <span>{fmt(dur)}</span>
        </div>
        {error && (
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-[10px] underline mt-0.5">
            Réessayer
          </button>
        )}
      </div>
      <audio
        ref={audioRef}
        src={blobUrl ?? undefined}
        preload="auto"
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPos(0); }}
        onError={() => setError("Erreur de lecture")}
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
