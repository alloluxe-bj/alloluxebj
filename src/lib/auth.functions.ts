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
      isAdmin: roleList.includes("admin" as any),
      isDelivery: roleList.includes("delivery" as any),
      isAssistant: roleList.includes("assistant" as any),
      isSupplier: roleList.includes("supplier" as any),
      isSupervisor: roleList.includes("supervisor" as any),
    };
  });

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
}

// Pending + approved livreurs (no assistants — they have their own page)
export const listPendingAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Profiles that are NOT assistants (we want livreur candidates only)
    const { data: assistantRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const assistantIds = new Set((assistantRoles ?? []).map((r: any) => r.user_id));
    const { data: adminRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "admin" as any);
    const adminIds = new Set((adminRoles ?? []).map((r: any) => r.user_id));

    const { data, error } = await supabase
      .from("profiles")
      .select("id,email,full_name,status,created_at,deleted_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).filter((p: any) => !assistantIds.has(p.id) && !adminIds.has(p.id));
  });

export const listAssistants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (roles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [];
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,email,full_name,status,created_at,deleted_at").in("id", ids);
    return (profiles ?? []).filter((p: any) => !p.deleted_at);
  });

export const decideAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      userId: z.string().uuid(),
      decision: z.enum(["approve", "reject"]),
      role: z.enum(["delivery", "supplier", "supervisor"]).optional().default("delivery"),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const newStatus = data.decision === "approve" ? "approved" : "rejected";
    const { error } = await supabase.from("profiles").update({ status: newStatus }).eq("id", data.userId);
    if (error) throw new Error(error.message);
    if (data.decision === "approve") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Only add the chosen role if the user doesn't already have a non-livreur role
      const { data: existing } = await supabaseAdmin
        .from("user_roles").select("role").eq("user_id", data.userId);
      const hasRole = (existing ?? []).length > 0;
      if (!hasRole) {
        await supabaseAdmin.from("user_roles").upsert(
          { user_id: data.userId, role: data.role as any },
          { onConflict: "user_id,role" },
        );
      }
    }
    await supabase.from("history").insert({
      entity_type: "agent", entity_id: data.userId, action: data.decision,
      user_id: userId,
    });
    return { ok: true };
  });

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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // FKs are CASCADE/SET NULL — deleting the auth user removes profile + roles
    // and nulls out user references on sales/expenses/etc.
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (authErr) throw new Error(authErr.message);
    await supabase.from("history").insert({
      entity_type: "agent", entity_id: data.userId, action: "permanently_deleted", user_id: userId,
    });
    return { ok: true };
  });
