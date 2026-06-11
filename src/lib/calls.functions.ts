import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const startCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    calleeId: z.string().uuid(),
    kind: z.enum(["audio", "video"]).default("audio"),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: call, error } = await supabase.from("calls").insert({
      conversation_id: data.conversationId,
      caller_id: userId,
      callee_id: data.calleeId,
      kind: data.kind as any,
      status: "ringing" as any,
    }).select("id,created_at").single();
    if (error) throw new Error(error.message);

    // Push notify the callee (works even when app is closed)
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { sendWebPushToUser } = await import("./push.server");
      const { data: caller } = await supabaseAdmin.from("profiles").select("full_name,email").eq("id", userId).maybeSingle();
      const name = caller?.full_name ?? caller?.email ?? "Appel entrant";
      await sendWebPushToUser(data.calleeId, {
        title: `📞 ${name}`,
        body: data.kind === "video" ? "Appel vidéo entrant" : "Appel entrant",
        url: "/messages",
        tag: `call-${call.id}`,
      });
    } catch { /* push failure must not break call */ }

    return call;
  });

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
    if (data.status === "ended" || data.status === "missed" || data.status === "declined") {
      patch.ended_at = new Date().toISOString();
    }
    const { error } = await supabase.from("calls").update(patch).eq("id", data.callId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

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
