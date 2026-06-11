import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Start a 1:1 OR group call. `calleeIds` may contain one or many users.
 * Inserts a `calls` row + one `call_participants` row per invitee (status=invited)
 * + the caller (status=joined). Pushes a notification to every invitee.
 */
export const startCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    calleeIds: z.array(z.string().uuid()).min(1).max(20).optional(),
    calleeId: z.string().uuid().optional(),
    kind: z.enum(["audio", "video"]).default("audio"),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const invitees = (data.calleeIds && data.calleeIds.length ? data.calleeIds : (data.calleeId ? [data.calleeId] : []));
    if (invitees.length === 0) throw new Error("Aucun destinataire");
    const isGroup = invitees.length > 1;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const insertRow: any = {
      conversation_id: data.conversationId,
      caller_id: userId,
      callee_id: isGroup ? null : invitees[0],
      kind: data.kind,
      status: "ringing",
      is_group: isGroup,
    };
    const { data: call, error } = await (supabaseAdmin as any).from("calls")
      .insert(insertRow).select("id,created_at").single();
    if (error) throw new Error(error.message);

    // Participants: caller joined, others invited
    const rows = [
      { call_id: call.id, user_id: userId, status: "joined", joined_at: new Date().toISOString() },
      ...invitees.map((u) => ({ call_id: call.id, user_id: u, status: "invited" })),
    ];
    await (supabaseAdmin as any).from("call_participants").insert(rows);

    // Push notify all invitees
    try {
      const { sendWebPushToUser } = await import("./push.server");
      const { data: caller } = await supabaseAdmin.from("profiles").select("full_name,email").eq("id", userId).maybeSingle();
      const name = caller?.full_name ?? caller?.email ?? "Appel entrant";
      const title = isGroup ? `📞 Appel de groupe – ${name}` : `📞 ${name}`;
      const body = data.kind === "video" ? "Appel vidéo entrant" : "Appel entrant";
      await Promise.all(invitees.map((u) => sendWebPushToUser(u, {
        title, body, url: "/messages",
        tag: `call-${call.id}`,
        data: { kind: "call", callId: call.id, callKind: data.kind } as any,
        requireInteraction: true,
        actions: [
          { action: "accept", title: "Accepter" },
          { action: "decline", title: "Refuser" },
        ],
      } as any)));
    } catch { /* push must not block */ }

    return { id: call.id, isGroup };
  });

/** Add a new participant during an ongoing call. Caller must already be in the call. */
export const addCallParticipant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    callId: z.string().uuid(),
    userId: z.string().uuid(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    // verify caller is in the call
    const { data: mine } = await (supabase as any).from("call_participants")
      .select("status").eq("call_id", data.callId).eq("user_id", userId).maybeSingle();
    if (!mine) throw new Error("Vous n'êtes pas dans cet appel");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any).from("call_participants")
      .upsert({ call_id: data.callId, user_id: data.userId, status: "invited" }, { onConflict: "call_id,user_id" });
    // Mark call as group if not already
    await (supabaseAdmin as any).from("calls").update({ is_group: true }).eq("id", data.callId);

    try {
      const { sendWebPushToUser } = await import("./push.server");
      const { data: caller } = await supabaseAdmin.from("profiles").select("full_name,email").eq("id", userId).maybeSingle();
      const name = caller?.full_name ?? caller?.email ?? "Appel";
      await sendWebPushToUser(data.userId, {
        title: `📞 ${name} vous invite à l'appel`,
        body: "Appel de groupe en cours",
        url: "/messages",
        tag: `call-${data.callId}`,
        data: { kind: "call", callId: data.callId } as any,
        requireInteraction: true,
        actions: [
          { action: "accept", title: "Rejoindre" },
          { action: "decline", title: "Refuser" },
        ],
      } as any);
    } catch {}
    return { ok: true };
  });

/** Update *my* participation status (joined / declined / left). */
export const setParticipantStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    callId: z.string().uuid(),
    status: z.enum(["joined", "declined", "left", "missed"]),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const patch: any = { status: data.status };
    if (data.status === "joined") patch.joined_at = new Date().toISOString();
    if (data.status === "left" || data.status === "declined" || data.status === "missed") patch.left_at = new Date().toISOString();
    await (supabase as any).from("call_participants")
      .update(patch).eq("call_id", data.callId).eq("user_id", userId);

    // Promote call status if first acceptance
    if (data.status === "joined") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: c } = await (supabaseAdmin as any).from("calls").select("status,started_at").eq("id", data.callId).maybeSingle();
      if (c && c.status === "ringing") {
        await (supabaseAdmin as any).from("calls").update({ status: "active", started_at: new Date().toISOString() }).eq("id", data.callId);
      }
    }

    // Auto-end when ≤1 active participant left
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: parts } = await (supabaseAdmin as any).from("call_participants")
      .select("status").eq("call_id", data.callId);
    const active = (parts ?? []).filter((p: any) => p.status === "joined").length;
    if (active <= 1) {
      const { data: c2 } = await (supabaseAdmin as any).from("calls").select("status,started_at,conversation_id,is_group,kind").eq("id", data.callId).maybeSingle();
      if (c2 && (c2.status === "active" || c2.status === "ringing")) {
        const endStatus = c2.started_at ? "ended" : "missed";
        await (supabaseAdmin as any).from("calls").update({ status: endStatus, ended_at: new Date().toISOString() }).eq("id", data.callId);
        // Insert call-history message
        const duration = c2.started_at ? Math.max(0, Date.now() - new Date(c2.started_at).getTime()) : 0;
        const label = c2.is_group
          ? (endStatus === "missed" ? "Appel de groupe manqué" : `Appel de groupe terminé · ${Math.round(duration / 1000)}s`)
          : (endStatus === "missed" ? "Appel manqué" : `Appel ${c2.kind === "video" ? "vidéo" : "audio"} · ${Math.round(duration / 1000)}s`);
        await (supabaseAdmin as any).from("messages").insert({
          conversation_id: c2.conversation_id,
          sender_id: userId,
          kind: "call",
          content: label,
          call_id: data.callId,
        });
      }
    }
    return { ok: true };
  });

/** Hard-end the call (last participant pressing hangup). */
export const endCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ callId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    await (supabase as any).from("calls").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", data.callId);
    return { ok: true };
  });

/** Send a WebRTC signal (offer / answer / ice). */
export const sendSignal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    callId: z.string().uuid(),
    toUser: z.string().uuid(),
    payload: z.any(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("call_signals").insert({
      call_id: data.callId,
      from_user: userId,
      to_user: data.toUser,
      payload: data.payload,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Get current participants + call meta. */
export const getCallState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ callId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { data: call } = await (supabase as any).from("calls")
      .select("id,conversation_id,caller_id,callee_id,kind,status,started_at,ended_at,is_group")
      .eq("id", data.callId).maybeSingle();
    const { data: parts } = await (supabase as any).from("call_participants")
      .select("user_id,status,joined_at,left_at").eq("call_id", data.callId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ids = (parts ?? []).map((p: any) => p.user_id);
    const { data: profs } = ids.length
      ? await supabaseAdmin.from("profiles").select("id,full_name,email").in("id", ids)
      : { data: [] as any[] };
    const profMap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    return {
      call,
      participants: (parts ?? []).map((p: any) => ({
        ...p,
        name: profMap.get(p.user_id)?.full_name ?? profMap.get(p.user_id)?.email ?? "Utilisateur",
      })),
    };
  });

/** Backward-compat alias used by the previous CallOverlay code path. */
export const updateCallStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    callId: z.string().uuid(),
    status: z.enum(["active", "ended", "missed", "declined"]),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const patch: any = { status: data.status };
    if (data.status === "active") patch.started_at = new Date().toISOString();
    if (["ended","missed","declined"].includes(data.status)) patch.ended_at = new Date().toISOString();
    await (supabase as any).from("calls").update(patch).eq("id", data.callId);
    return { ok: true };
  });
