import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getMe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: profile }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("id,email,full_name,status").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    const roleList = (roles ?? []).map((r) => r.role);
    return {
      userId,
      profile,
      isAdmin: roleList.includes("admin"),
      isDelivery: roleList.includes("delivery"),
    };
  });

export const listPendingAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("profiles")
      .select("id,email,full_name,status,created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const decideAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      userId: z.string().uuid(),
      decision: z.enum(["approve", "reject"]),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: meRoles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!meRoles?.some((r) => r.role === "admin")) throw new Error("Admin only");

    const newStatus = data.decision === "approve" ? "approved" : "rejected";
    const { error } = await supabase.from("profiles").update({ status: newStatus }).eq("id", data.userId);
    if (error) throw new Error(error.message);

    if (data.decision === "approve") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("user_roles").upsert(
        { user_id: data.userId, role: "delivery" },
        { onConflict: "user_id,role" },
      );
    }
    return { ok: true };
  });
