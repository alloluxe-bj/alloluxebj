import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { setPresence } from "@/lib/presence.functions";

/**
 * Heartbeat presence: sets the user online on mount, refreshes every 30s,
 * and marks offline on visibility change / unload.
 */
export function PresenceHeartbeat({ userId }: { userId?: string }) {
  const setFn = useServerFn(setPresence);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const beat = (online: boolean) => { setFn({ data: { online } }).catch(() => {}); };
    beat(true);
    const t = setInterval(() => { if (alive && document.visibilityState === "visible") beat(true); }, 30_000);
    const onVis = () => beat(document.visibilityState === "visible");
    const onBye = () => {
      // Best effort — fetch keepalive so it lands even on unload.
      try {
        navigator.sendBeacon?.("/api/_noop");
      } catch {}
      beat(false);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onBye);
    window.addEventListener("beforeunload", onBye);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onBye);
      window.removeEventListener("beforeunload", onBye);
      beat(false);
    };
  }, [userId, setFn]);
  return null;
}

/** Format an absolute "last seen" timestamp into a friendly relative string. */
export function formatLastSeen(iso?: string | null): string {
  if (!iso) return "Hors ligne";
  const d = new Date(iso);
  const now = Date.now();
  const diffMin = Math.floor((now - d.getTime()) / 60000);
  if (diffMin < 1) return "En ligne à l'instant";
  if (diffMin < 60) return `En ligne il y a ${diffMin} min`;
  const sameDay = d.toDateString() === new Date().toDateString();
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  if (sameDay) return `En ligne à ${hh}:${mm}`;
  return `En ligne le ${d.toLocaleDateString()} ${hh}:${mm}`;
}

export function PresenceDot({ online, className = "" }: { online?: boolean; className?: string }) {
  const color = online ? "bg-green-500" : "bg-gray-400";
  return (
    <span
      className={`inline-block w-2.5 h-2.5 rounded-full ring-2 ring-white ${color} ${className}`}
      aria-label={online ? "En ligne" : "Hors ligne"}
    />
  );
}
