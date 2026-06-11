import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { CallOverlay, useIncomingCallWatcher, type ActiveCall } from "./CallOverlay";
import { setParticipantStatus } from "@/lib/calls.functions";

/** Mount once globally so incoming calls trigger from any page. */
export function GlobalCallProvider({ userId }: { userId: string | undefined }) {
  const [active, setActive] = useState<ActiveCall | null>(null);
  const partFn = useServerFn(setParticipantStatus);

  useIncomingCallWatcher(userId, (c) => { setActive((prev) => prev ?? c); });

  // Expose helpers globally
  (globalThis as any).__startCall = (c: ActiveCall) => setActive(c);

  // Handle notification-click deep links: /messages?callId=X&callAction=accept|decline|open
  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const callId = url.searchParams.get("callId");
    const action = url.searchParams.get("callAction");
    if (!callId) return;
    // clear params from URL
    url.searchParams.delete("callId");
    url.searchParams.delete("callAction");
    window.history.replaceState({}, "", url.toString());
    (async () => {
      const { data: call } = await (supabase as any).from("calls")
        .select("id,conversation_id,caller_id,kind,is_group,status").eq("id", callId).maybeSingle();
      if (!call) return;
      const { data: prof } = await supabase.from("profiles").select("full_name,email").eq("id", call.caller_id).maybeSingle();
      if (action === "decline") {
        await partFn({ data: { callId, status: "declined" } });
        return;
      }
      // accept or open → show overlay; accept auto-joins via overlay button or we pre-join.
      if (action === "accept") {
        await partFn({ data: { callId, status: "joined" } });
      }
      setActive({
        role: "callee",
        conversationId: call.conversation_id,
        peerUserId: call.caller_id,
        peerName: (call.is_group ? "Appel de groupe – " : "") + (prof?.full_name ?? prof?.email ?? "Appelant"),
        kind: call.kind,
        callId: call.id,
      });
    })();
  }, [userId]);

  if (!active) return null;
  return <CallOverlay call={active} me={{ userId }} onClose={() => setActive(null)} />;
}

/** Helper used by messages.tsx to trigger an outgoing call. */
export function startOutgoingCall(c: ActiveCall) {
  const fn = (globalThis as any).__startCall;
  if (typeof fn === "function") fn(c);
}
