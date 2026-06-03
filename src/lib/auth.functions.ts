import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getMe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: profile }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("id,email,full_name,status,deleted_at").eq("id", userId).maybeSingle(),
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
      .select("id,email,full_name,status,created_at,deleted_at")
      .is("deleted_at", null)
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

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
}

export const softDeleteAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    if (data.userId === userId) throw new Error("Vous ne pouvez pas vous supprimer");
    const { error } = await supabase.from("profiles")
      .update({ deleted_at: new Date().toISOString() }).eq("id", data.userId);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "agent", entity_id: data.userId, action: "deleted", user_id: userId,
    });
    return { ok: true };
  });

export const restoreAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { error } = await supabase.from("profiles")
      .update({ deleted_at: null }).eq("id", data.userId);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "agent", entity_id: data.userId, action: "restored", user_id: userId,
    });
    return { ok: true };
  });

export const listTrashAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabase
      .from("profiles")
      .select("id,email,full_name,status,created_at,deleted_at")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const permanentDeleteAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    if (data.userId === userId) throw new Error("Vous ne pouvez pas vous supprimer");

    // Remove roles first, then profile, then auth user so they cannot log in anymore
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error: profileErr } = await supabaseAdmin.from("profiles").delete().eq("id", data.userId);
    if (profileErr) throw new Error(profileErr.message);
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (authErr) throw new Error(authErr.message);

    await supabase.from("history").insert({
      entity_type: "agent", entity_id: data.userId, action: "permanently_deleted", user_id: userId,
    });
    return { ok: true };
  });
