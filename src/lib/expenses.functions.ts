import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    // Liste publique — exclut les dépenses sensibles (coffre-fort)
    const { data, error } = await (supabase as any)
      .from("expenses").select("*").is("deleted_at", null)
      .or("is_sensitive.is.null,is_sensitive.eq.false")
      .order("date", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

// Coffre-fort : nécessite le code PIN côté client + rôle admin côté serveur.
// Aucune session persistante — le PIN est demandé à chaque accès UI.
const VAULT_PIN = "87126534";
export const listVaultExpenses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => (i as any))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const pin = String((data as any)?.pin ?? "");
    if (pin !== VAULT_PIN) throw new Error("Code incorrect");
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { data: rows, error } = await (supabase as any)
      .from("expenses").select("*").is("deleted_at", null).eq("is_sensitive", true)
      .order("date", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });


export const softDeleteExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("expenses")
      .update({ deleted_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: data.id, action: "deleted", user_id: userId,
    });
    return { ok: true };
  });

export const restoreExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("expenses")
      .update({ deleted_at: null }).eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: data.id, action: "restored", user_id: userId,
    });
    return { ok: true };
  });

export const listTrashExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("expenses").select("*").not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const permanentDeleteExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("expenses").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: data.id, action: "permanently_deleted", user_id: userId,
    });
    return { ok: true };
  });

export const createExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      title: z.string().trim().min(1).max(120),
      amount: z.number().nonnegative(),
      date: z.string().optional(),
      note: z.string().max(500).optional(),
      is_sensitive: z.boolean().optional(),
      pin: z.string().optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const sensitive = !!data.is_sensitive;
    if (sensitive && String(data.pin ?? "") !== VAULT_PIN) {
      throw new Error("Code coffre-fort requis");
    }
    const { data: row, error } = await supabase.from("expenses").insert({
      title: data.title,
      amount: data.amount,
      date: data.date || new Date().toISOString().slice(0, 10),
      note: data.note || null,
      is_sensitive: sensitive,
      created_by: userId,
    } as any).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: row!.id, action: "created",
      details: { title: data.title, amount: data.amount, sensitive }, user_id: userId,
    });
    return { id: row!.id };
  });

export const updateExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      id: z.string().uuid(),
      title: z.string().trim().min(1).max(120),
      amount: z.number().nonnegative(),
      date: z.string().optional(),
      note: z.string().max(500).optional().nullable(),
      is_sensitive: z.boolean().optional(),
      pin: z.string().optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const patch: any = { title: data.title, amount: data.amount, note: data.note ?? null };
    if (data.date) patch.date = data.date;
    if (data.is_sensitive !== undefined) {
      if (data.is_sensitive && String(data.pin ?? "") !== VAULT_PIN) {
        throw new Error("Code coffre-fort requis");
      }
      patch.is_sensitive = data.is_sensitive;
    }
    const { error } = await (supabase as any).from("expenses").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: data.id, action: "edited", details: patch, user_id: userId,
    });
    return { ok: true };
  });

