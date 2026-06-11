import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Mark the current user online (heartbeat) or offline (on unmount/unload). */
export const setPresence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ online: z.boolean() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await supabase
      .from("profiles")
      .update({ is_online: data.online, last_seen_at: new Date().toISOString() } as any)
      .eq("id", userId);
    return { ok: true };
  });
