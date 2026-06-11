import { useState } from "react";
import { CallOverlay, useIncomingCallWatcher, type ActiveCall } from "./CallOverlay";

/** Mount once globally so incoming calls trigger from any page. */
export function GlobalCallProvider({ userId }: { userId: string | undefined }) {
  const [active, setActive] = useState<ActiveCall | null>(null);
  useIncomingCallWatcher(userId, (c) => {
    // Ignore if a call is already in progress
    setActive((prev) => prev ?? c);
  });
  // Expose a way to start outgoing calls from anywhere
  (globalThis as any).__startCall = (c: ActiveCall) => setActive(c);
  if (!active) return null;
  return <CallOverlay call={active} me={{ userId }} onClose={() => setActive(null)} />;
}

/** Helper used by messages.tsx to trigger an outgoing call. */
export function startOutgoingCall(c: ActiveCall) {
  const fn = (globalThis as any).__startCall;
  if (typeof fn === "function") fn(c);
}
