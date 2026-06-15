import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// List conversations for current user with last message preview + unread count.
// Hidden conversations (hidden_at IS NOT NULL) are excluded — they reappear
// automatically when a new message arrives (DB trigger clears hidden_at).
async function isAdminUser(supabase: any, userId: string): Promise<boolean> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin");
  return (data ?? []).length > 0;
}

// Admin-only: list every conversation across all users (read-only / silent observer mode).
export const listAllConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await isAdminUser(supabase, userId))) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: convs } = await supabaseAdmin
      .from("conversations")
      .select("id,type,title,last_message_at,created_at,created_by")
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(500);
    const convIds = (convs ?? []).map((c: any) => c.id);
    if (convIds.length === 0) return [];
    const { data: allParts } = await supabaseAdmin
      .from("conversation_participants").select("conversation_id,user_id").in("conversation_id", convIds);
    const userIds = Array.from(new Set((allParts ?? []).map((p: any) => p.user_id)));
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,status,deleted_at").in("id", userIds);
    const profMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    const { data: roles } = await supabaseAdmin
      .from("user_roles").select("user_id,role").in("user_id", userIds);
    const roleMap = new Map<string, string>();
    (roles ?? []).forEach((r: any) => { if (!roleMap.has(r.user_id)) roleMap.set(r.user_id, r.role); });
    const { data: lastMsgs } = await supabaseAdmin
      .from("messages").select("id,conversation_id,kind,content,sender_id,created_at,deleted_at")
      .in("conversation_id", convIds).order("created_at", { ascending: false }).limit(500);
    const lastByConv = new Map<string, any>();
    (lastMsgs ?? []).forEach((m: any) => { if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m); });
    return (convs ?? []).map((c: any) => {
      const members = (allParts ?? []).filter((p: any) => p.conversation_id === c.id).map((p: any) => {
        const prof: any = profMap.get(p.user_id);
        const active = !!prof && !prof.deleted_at && prof.status === "approved";
        return {
          id: p.user_id,
          name: prof?.full_name ?? prof?.email ?? "Inconnu",
          role: roleMap.get(p.user_id) ?? "delivery",
          active,
        };
      });
      const lm = lastByConv.get(c.id);
      const title = c.type === "group"
        ? (c.title ?? `Groupe (${members.length})`)
        : members.map((m: any) => m.name).join(" ↔ ");
      const allInactive = members.length > 0 && members.every((m: any) => !m.active);
      return {
        id: c.id, type: c.type, title,
        members, last_message_at: c.last_message_at,
        allInactive,
        lastMessage: lm ? {
          kind: lm.kind,
          content: lm.deleted_at ? "Message supprimé" : (lm.content ?? (lm.kind === "voice" ? "Note vocale" : "")),
          sender_id: lm.sender_id, created_at: lm.created_at,
        } : null,
      };
    });
  });

// Admin-only: hard-delete a conversation when all its participants are
// inactive (profile missing / not approved / soft-deleted). Cascades through
// message_status → messages → conversation_participants → conversations.
export const deleteOrphanConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ conversationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdminUser(supabase, userId))) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verify orphan status server-side (never trust client claim)
    const { data: parts } = await supabaseAdmin
      .from("conversation_participants").select("user_id").eq("conversation_id", data.conversationId);
    const memberIds = (parts ?? []).map((p: any) => p.user_id);
    if (memberIds.length === 0) {
      // Empty conversation — safe to delete
    } else {
      const { data: profiles } = await supabaseAdmin
        .from("profiles").select("id,status,deleted_at").in("id", memberIds);
      const profMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
      const allInactive = memberIds.every((id: string) => {
        const p: any = profMap.get(id);
        return !p || !!p.deleted_at || p.status !== "approved";
      });
      if (!allInactive) throw new Error("Au moins un participant est encore actif.");
    }

    // Fetch all message ids for cascade
    const { data: msgs } = await supabaseAdmin
      .from("messages").select("id").eq("conversation_id", data.conversationId);
    const msgIds = (msgs ?? []).map((m: any) => m.id);
    if (msgIds.length) {
      await supabaseAdmin.from("message_status").delete().in("message_id", msgIds);
    }
    await supabaseAdmin.from("messages").delete().eq("conversation_id", data.conversationId);
    await supabaseAdmin.from("conversation_participants").delete().eq("conversation_id", data.conversationId);
    const { error } = await supabaseAdmin.from("conversations").delete().eq("id", data.conversationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Admin-only: read any conversation's messages without joining as participant.
export const listMessagesAsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ conversationId: z.string().uuid(), limit: z.number().int().min(1).max(200).default(100) }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdminUser(supabase, userId))) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: msgs, error } = await supabaseAdmin
      .from("messages")
      .select("id,conversation_id,sender_id,kind,content,voice_url,voice_duration_ms,media_url,media_thumb_url,media_mime,edited_at,deleted_at,created_at,call_id")
      .eq("conversation_id", data.conversationId)
      .order("created_at", { ascending: true })
      .limit(data.limit);
    if (error) throw new Error(error.message);
    const out: any[] = [];
    for (const m of msgs ?? []) {
      let voiceSigned = null, mediaSigned = null, thumbSigned = null;
      if (m.kind === "voice" && m.voice_url) {
        const { data: s } = await supabaseAdmin.storage.from("voice-notes").createSignedUrl(m.voice_url, 3600);
        voiceSigned = s?.signedUrl ?? null;
      }
      if ((m.kind === "image" || m.kind === "sticker") && m.media_url) {
        const { data: s } = await supabaseAdmin.storage.from("chat-media").createSignedUrl(m.media_url, 3600);
        mediaSigned = s?.signedUrl ?? null;
        if (m.media_thumb_url) {
          const { data: t } = await supabaseAdmin.storage.from("chat-media").createSignedUrl(m.media_thumb_url, 3600);
          thumbSigned = t?.signedUrl ?? null;
        }
      }
      out.push({ ...m, voice_signed_url: voiceSigned, media_signed_url: mediaSigned, media_thumb_signed_url: thumbSigned, status: "read" });
    }
    return out;
  });

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: parts } = await (supabase as any)
      .from("conversation_participants")
      .select("conversation_id,last_read_at,hidden_at")
      .eq("user_id", userId)
      .is("hidden_at", null);
    const convIds = (parts ?? []).map((p: any) => p.conversation_id);
    if (convIds.length === 0) return [];
    const lastReadMap = new Map((parts ?? []).map((p: any) => [p.conversation_id, p.last_read_at]));

    const { data: convs } = await supabase
      .from("conversations")
      .select("id,type,title,last_message_at,created_at,created_by")
      .in("id", convIds)
      .order("last_message_at", { ascending: false });

    const { data: allParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id,user_id")
      .in("conversation_id", convIds);

    const userIds = Array.from(new Set((allParts ?? []).map((p: any) => p.user_id)));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,is_online,last_seen_at").in("id", userIds);
    const profMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    const { data: roles } = await supabaseAdmin
      .from("user_roles").select("user_id,role").in("user_id", userIds);
    const roleMap = new Map<string, string>();
    (roles ?? []).forEach((r: any) => { if (!roleMap.has(r.user_id)) roleMap.set(r.user_id, r.role); });

    // Last message per conv
    const { data: lastMsgs } = await supabase
      .from("messages").select("id,conversation_id,kind,content,sender_id,created_at,deleted_at")
      .in("conversation_id", convIds).order("created_at", { ascending: false }).limit(200);
    const lastByConv = new Map<string, any>();
    (lastMsgs ?? []).forEach((m: any) => { if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m); });

    // Unread counts
    const unreadByConv = new Map<string, number>();
    for (const cid of convIds) {
      const lastRead = lastReadMap.get(cid);
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", cid)
        .neq("sender_id", userId)
        .gt("created_at", lastRead ?? "1970-01-01");
      unreadByConv.set(cid, count ?? 0);
    }

    const ONLINE_WINDOW_MS = 60_000;
    const nowMs = Date.now();
    const effectivelyOnline = (p: any) => {
      if (!p?.is_online) return false;
      if (!p?.last_seen_at) return false;
      return nowMs - new Date(p.last_seen_at).getTime() < ONLINE_WINDOW_MS;
    };
    return (convs ?? []).map((c: any) => {
      const members = (allParts ?? []).filter((p: any) => p.conversation_id === c.id).map((p: any) => {
        const prof = profMap.get(p.user_id);
        return {
          id: p.user_id,
          name: prof?.full_name ?? prof?.email ?? "Inconnu",
          role: roleMap.get(p.user_id) ?? "delivery",
          is_online: effectivelyOnline(prof),
          last_seen_at: prof?.last_seen_at ?? null,
        };
      });
      const other = members.find((m: any) => m.id !== userId);
      const otherProf = other ? profMap.get(other.id) : null;
      const lm = lastByConv.get(c.id);
      return {
        id: c.id,
        type: c.type,
        title: c.title ?? other?.name ?? "Conversation",
        otherRole: other?.role,
        otherId: other?.id,
        otherOnline: effectivelyOnline(otherProf),
        otherLastSeen: otherProf?.last_seen_at ?? null,
        members,
        lastMessage: lm ? {
          kind: lm.kind,
          content: lm.deleted_at ? "Message supprimé" : (lm.content ?? (lm.kind === "voice" ? "Note vocale" : "")),
          sender_id: lm.sender_id,
          created_at: lm.created_at,
        } : null,
        unread: unreadByConv.get(c.id) ?? 0,
        last_message_at: c.last_message_at,
      };
    });
  });

// Open or create a direct conversation with another user.
export const openDirectConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ otherUserId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (data.otherUserId === userId) throw new Error("Conversation avec soi-même impossible");

    // Find an existing direct conversation containing both users
    const { data: mine } = await supabase
      .from("conversation_participants").select("conversation_id").eq("user_id", userId);
    const myConvs = (mine ?? []).map((r: any) => r.conversation_id);
    if (myConvs.length > 0) {
      const { data: shared } = await supabase
        .from("conversation_participants")
        .select("conversation_id")
        .eq("user_id", data.otherUserId)
        .in("conversation_id", myConvs);
      const sharedIds = (shared ?? []).map((s: any) => s.conversation_id);
      if (sharedIds.length > 0) {
        const { data: directs } = await supabase
          .from("conversations").select("id,type").in("id", sharedIds).eq("type", "direct" as any);
        if (directs && directs.length > 0) {
          // Re-opening: clear my hidden flag so the conversation reappears with full history.
          await (supabase as any).from("conversation_participants")
            .update({ hidden_at: null })
            .eq("conversation_id", directs[0].id).eq("user_id", userId);
          return { id: directs[0].id };
        }
      }
    }
    // Create new — use admin to bypass the "select-after-insert" RLS check
    // (SELECT policy needs a participant row that doesn't exist yet).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: conv, error } = await supabaseAdmin
      .from("conversations").insert({ type: "direct" as any, created_by: userId }).select("id").single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("conversation_participants").insert([
      { conversation_id: conv.id, user_id: userId },
      { conversation_id: conv.id, user_id: data.otherUserId },
    ]);
    return { id: conv.id };
  });

/**
 * Create a group conversation with N participants (creator included).
 * Optional title. Returns conversation id.
 */
export const openGroupConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    memberIds: z.array(z.string().uuid()).min(2).max(50),
    title: z.string().max(80).optional(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const members = Array.from(new Set([userId, ...data.memberIds]));
    const { data: conv, error } = await supabaseAdmin
      .from("conversations").insert({ type: "group" as any, title: data.title ?? null, created_by: userId })
      .select("id").single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("conversation_participants").insert(
      members.map((u) => ({ conversation_id: conv.id, user_id: u }))
    );
    return { id: conv.id };
  });

/** Add member to a group conversation. Only the creator or admin can add. */
export const addConversationMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    userId: z.string().uuid(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: conv } = await (supabase as any).from("conversations")
      .select("created_by,type").eq("id", data.conversationId).maybeSingle();
    if (!conv) throw new Error("Conversation introuvable");
    if (conv.type !== "group") throw new Error("Pas un groupe");
    const isAdmin = await (async () => {
      const { data } = await (supabase as any).rpc("has_role", { _user_id: userId, _role: "admin" });
      return !!data;
    })();
    if (conv.created_by !== userId && !isAdmin) throw new Error("Action réservée au créateur");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("conversation_participants")
      .upsert({ conversation_id: data.conversationId, user_id: data.userId }, { onConflict: "conversation_id,user_id" });
    return { ok: true };
  });

/** Remove a participant. Creator/admin can remove anyone; users can remove themselves. */
export const removeConversationMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    userId: z.string().uuid(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: conv } = await (supabase as any).from("conversations")
      .select("created_by,type").eq("id", data.conversationId).maybeSingle();
    if (!conv) throw new Error("Conversation introuvable");
    const isAdmin = await (async () => {
      const { data } = await (supabase as any).rpc("has_role", { _user_id: userId, _role: "admin" });
      return !!data;
    })();
    const isSelf = data.userId === userId;
    if (!isSelf && conv.created_by !== userId && !isAdmin) throw new Error("Action réservée au créateur");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("conversation_participants")
      .delete().eq("conversation_id", data.conversationId).eq("user_id", data.userId);
    return { ok: true };
  });

/** Rename a group conversation (creator/admin only). */
export const renameConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    title: z.string().max(80),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: conv } = await (supabase as any).from("conversations")
      .select("created_by,type").eq("id", data.conversationId).maybeSingle();
    if (!conv) throw new Error("Conversation introuvable");
    const isAdmin = await (async () => {
      const { data } = await (supabase as any).rpc("has_role", { _user_id: userId, _role: "admin" });
      return !!data;
    })();
    if (conv.created_by !== userId && !isAdmin) throw new Error("Action réservée au créateur");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("conversations").update({ title: data.title }).eq("id", data.conversationId);
    return { ok: true };
  });

/**
 * Soft-remove a conversation from MY list only. Other participants still see it.
 * Cleared automatically when a new message is inserted (DB trigger).
 */
export const hideConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ conversationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await (supabase as any).from("conversation_participants")
      .update({ hidden_at: new Date().toISOString() })
      .eq("conversation_id", data.conversationId)
      .eq("user_id", userId);
    return { ok: true };
  });

// List messages of a conversation (newest last for display) WITH per-message status aggregate.
export const listMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ conversationId: z.string().uuid(), limit: z.number().int().min(1).max(200).default(100) }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: msgs, error } = await (supabase as any)
      .from("messages")
      .select("id,conversation_id,sender_id,kind,content,voice_url,voice_duration_ms,media_url,media_thumb_url,media_mime,media_width,media_height,edited_at,deleted_at,created_at,call_id")
      .eq("conversation_id", data.conversationId)
      .order("created_at", { ascending: true })
      .limit(data.limit);
    if (error) throw new Error(error.message);

    // Recipient count (everyone except sender) — needed to compute ✓✓ vs ✓✓ read aggregates.
    const { data: parts } = await (supabase as any)
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", data.conversationId);
    const recipientCount = Math.max(1, ((parts ?? []).length) - 1);

    const myMsgIds = (msgs ?? []).filter((m: any) => m.sender_id === userId).map((m: any) => m.id);
    const statusByMsg = new Map<string, { delivered: number; read: number }>();
    if (myMsgIds.length) {
      const { data: statuses } = await (supabase as any)
        .from("message_status").select("message_id,delivered_at,read_at").in("message_id", myMsgIds);
      (statuses ?? []).forEach((s: any) => {
        const cur = statusByMsg.get(s.message_id) ?? { delivered: 0, read: 0 };
        if (s.delivered_at) cur.delivered++;
        if (s.read_at) cur.read++;
        statusByMsg.set(s.message_id, cur);
      });
    }

    // Sign URLs (private buckets)
    const out: any[] = [];
    for (const m of msgs ?? []) {
      let voiceSigned = null;
      let mediaSigned = null;
      let thumbSigned = null;
      if (m.kind === "voice" && m.voice_url) {
        const { data: s } = await supabase.storage.from("voice-notes").createSignedUrl(m.voice_url, 3600);
        voiceSigned = s?.signedUrl ?? null;
      }
      if ((m.kind === "image" || m.kind === "sticker") && m.media_url) {
        const { data: s } = await supabase.storage.from("chat-media").createSignedUrl(m.media_url, 3600);
        mediaSigned = s?.signedUrl ?? null;
        if (m.media_thumb_url) {
          const { data: t } = await supabase.storage.from("chat-media").createSignedUrl(m.media_thumb_url, 3600);
          thumbSigned = t?.signedUrl ?? null;
        }
      }
      let status: "sent" | "delivered" | "read" = "sent";
      if (m.sender_id === userId) {
        const st = statusByMsg.get(m.id);
        if (st) {
          if (st.read >= recipientCount) status = "read";
          else if (st.delivered > 0) status = "delivered";
        }
      }
      out.push({ ...m, voice_signed_url: voiceSigned, media_signed_url: mediaSigned, media_thumb_signed_url: thumbSigned, status });
    }
    return out;
  });

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    kind: z.enum(["text", "voice", "image", "sticker"]).default("text"),
    content: z.string().max(4000).optional(),
    voice_path: z.string().max(500).optional(),
    voice_duration_ms: z.number().int().min(0).max(10 * 60 * 1000).optional(),
    media_path: z.string().max(500).optional(),
    media_thumb_path: z.string().max(500).optional(),
    media_mime: z.string().max(80).optional(),
    media_width: z.number().int().min(1).max(10000).optional(),
    media_height: z.number().int().min(1).max(10000).optional(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (data.kind === "text" && !data.content?.trim()) throw new Error("Message vide");
    if (data.kind === "voice" && !data.voice_path) throw new Error("Note vocale manquante");
    if (data.kind === "image" && !data.media_path) throw new Error("Image manquante");
    if (data.kind === "sticker" && !data.content && !data.media_path) throw new Error("Sticker manquant");

    // Server-side dedup: ignore identical send from same user in last 3s.
    const since = new Date(Date.now() - 3000).toISOString();
    const { data: recent } = await (supabase as any)
      .from("messages")
      .select("id,kind,content,voice_url,media_url,created_at")
      .eq("conversation_id", data.conversationId)
      .eq("sender_id", userId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1);
    const last = recent?.[0];
    if (last && last.kind === data.kind) {
      const sameText = data.kind === "text" && last.content === data.content?.trim();
      const sameSticker = data.kind === "sticker" && last.content === (data.content ?? null);
      const sameVoice = data.kind === "voice" && last.voice_url === data.voice_path;
      const sameImage = data.kind === "image" && last.media_url === data.media_path;
      if (sameText || sameSticker || sameVoice || sameImage) {
        return { id: last.id, created_at: last.created_at };
      }
    }

    const { data: m, error } = await supabase.from("messages").insert({
      conversation_id: data.conversationId,
      sender_id: userId,
      kind: data.kind as any,
      content: data.kind === "text" ? data.content!.trim() : (data.kind === "sticker" ? (data.content ?? null) : null),
      voice_url: data.kind === "voice" ? data.voice_path : null,
      voice_duration_ms: data.voice_duration_ms ?? null,
      media_url: (data.kind === "image" || data.kind === "sticker") ? data.media_path : null,
      media_thumb_url: data.media_thumb_path ?? null,
      media_mime: data.media_mime ?? null,
      media_width: data.media_width ?? null,
      media_height: data.media_height ?? null,
    }).select("id,created_at").single();
    if (error) throw new Error(error.message);

    // Fire-and-forget Web Push to other participants
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { sendWebPushToUsers } = await import("./push.server");
      const [{ data: parts }, { data: sender }] = await Promise.all([
        supabaseAdmin.from("conversation_participants").select("user_id").eq("conversation_id", data.conversationId),
        supabaseAdmin.from("profiles").select("full_name,email").eq("id", userId).maybeSingle(),
      ]);
      const recipients = (parts ?? []).map((p: any) => p.user_id).filter((id: string) => id !== userId);
      const name = sender?.full_name ?? sender?.email ?? "Quelqu'un";
      const body =
        data.kind === "voice" ? "🎤 Note vocale" :
        data.kind === "image" ? "📷 Photo" :
        data.kind === "sticker" ? "💟 Sticker" :
        (data.content ?? "");
      await sendWebPushToUsers(recipients, {
        title: `💬 ${name}`,
        body,
        url: "/messages",
        tag: `msg-${data.conversationId}`,
      });
    } catch { /* push failure must not break send */ }

    return m;
  });

export const editMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid(), content: z.string().min(1).max(4000) }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { error } = await supabase.from("messages")
      .update({ content: data.content.trim(), edited_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { error } = await supabase.from("messages")
      .update({ deleted_at: new Date().toISOString(), content: null, voice_url: null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const markRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ conversationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await supabase.from("conversation_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", data.conversationId).eq("user_id", userId);
    // Mark all incoming messages of this conversation as delivered + read for me.
    const { data: msgs } = await (supabase as any)
      .from("messages")
      .select("id")
      .eq("conversation_id", data.conversationId)
      .neq("sender_id", userId);
    const ids = (msgs ?? []).map((m: any) => m.id);
    if (ids.length) {
      const now = new Date().toISOString();
      await (supabase as any).from("message_status").upsert(
        ids.map((id: string) => ({ message_id: id, user_id: userId, conversation_id: data.conversationId, delivered_at: now, read_at: now })),
        { onConflict: "message_id,user_id" }
      );
    }
    return { ok: true };
  });

/** Mark a list of incoming messages as delivered for me (called on realtime INSERT). */
export const markDelivered = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    conversationId: z.string().uuid(),
    messageIds: z.array(z.string().uuid()).min(1).max(200),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    await supabaseAdmin.from("message_status").upsert(
      data.messageIds.map((id) => ({ message_id: id, user_id: userId, conversation_id: data.conversationId, delivered_at: now })),
      { onConflict: "message_id,user_id", ignoreDuplicates: false }
    );
    return { ok: true };
  });

// List contacts the current user can talk to (everyone approved except self).
export const listContacts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id,full_name,email,status,deleted_at")
      .eq("status", "approved")
      .is("deleted_at", null);
    const ids = (profiles ?? []).filter((p: any) => p.id !== userId).map((p: any) => p.id);
    const { data: roles } = await supabaseAdmin
      .from("user_roles").select("user_id,role").in("user_id", ids);
    const roleMap = new Map<string, string>();
    (roles ?? []).forEach((r: any) => { if (!roleMap.has(r.user_id)) roleMap.set(r.user_id, r.role); });
    return (profiles ?? []).filter((p: any) => p.id !== userId).map((p: any) => ({
      id: p.id,
      name: p.full_name ?? p.email,
      role: roleMap.get(p.id) ?? "delivery",
    }));
  });

// Signed upload URL for voice note
export const getVoiceUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ filename: z.string().min(1).max(120) }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const path = `${userId}/${Date.now()}-${data.filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { data: signed, error } = await supabase.storage.from("voice-notes").createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

// Signed upload URL for chat images / stickers (chat-media bucket)
export const getChatMediaUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    filename: z.string().min(1).max(120),
    kind: z.enum(["image", "sticker"]).default("image"),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const safe = data.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${userId}/${data.kind}/${Date.now()}-${safe}`;
    const { data: signed, error } = await supabase.storage.from("chat-media").createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

