import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { setPresence } from "@/lib/presence.functions";

const HEARTBEAT_MS = 20_000;
/** Consider a user "online" if their last_seen is within this window. */
export const PRESENCE_ONLINE_WINDOW_MS = 60_000;

/**
 * Heartbeat presence: sets the user online on mount, refreshes every 20s,
 * and marks offline on visibility change / unload.
 */
export function PresenceHeartbeat({ userId }: { userId?: string }) {
  const setFn = useServerFn(setPresence);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const beat = (online: boolean) => {
      console.log("[presence] heartbeat", { userId, online });
      setFn({ data: { online } }).catch((e) => {
        console.warn("[presence] heartbeat failed", e?.message ?? e);
      });
    };
    beat(true);
    const t = setInterval(() => {
      if (!alive) return;
      if (document.visibilityState === "visible") beat(true);
    }, HEARTBEAT_MS);
    const onVis = () => beat(document.visibilityState === "visible");
    const onBye = () => beat(false);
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

/** True if a profile is effectively online: flagged online AND recent heartbeat. */
export function isEffectivelyOnline(is_online?: boolean | null, last_seen_at?: string | null): boolean {
  if (!is_online) return false;
  if (!last_seen_at) return false;
  const age = Date.now() - new Date(last_seen_at).getTime();
  return age < PRESENCE_ONLINE_WINDOW_MS;
}

/** Format an absolute "last seen" timestamp into a friendly relative string. */
export function formatLastSeen(iso?: string | null): string {
  if (!iso) return "Hors ligne";
  const d = new Date(iso);
  const now = Date.now();
  const diffMin = Math.floor((now - d.getTime()) / 60000);
  if (diffMin < 1) return "Vu à l'instant";
  if (diffMin < 60) return `Vu il y a ${diffMin} min`;
  const sameDay = d.toDateString() === new Date().toDateString();
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  if (sameDay) return `Vu à ${hh}:${mm}`;
  return `Vu le ${d.toLocaleDateString()} ${hh}:${mm}`;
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
