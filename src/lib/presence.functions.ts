import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Mark the current user online (heartbeat) or offline (on unmount/unload).
 *
 * Uses the admin client to bypass RLS because the only existing UPDATE policy
 * on `profiles` is restricted to admins — without this, every non-admin
 * heartbeat was silently rejected and users appeared offline.
 */
export const setPresence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ online: z.boolean() }).parse(i))
  .handler(async ({ context, data }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const nowIso = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ is_online: data.online, last_seen_at: nowIso } as any)
      .eq("id", userId);
    if (error) {
      console.error("[presence] update failed", { userId, online: data.online, error: error.message });
      throw error;
    }
    console.log("[presence] updated", { userId, online: data.online, at: nowIso });
    return { ok: true, at: nowIso };
  });
