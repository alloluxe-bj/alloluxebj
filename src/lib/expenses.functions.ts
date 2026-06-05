import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("expenses").select("*").is("deleted_at", null)
      .order("date", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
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
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase.from("expenses").insert({
      title: data.title,
      amount: data.amount,
      date: data.date || new Date().toISOString().slice(0, 10),
      note: data.note || null,
      created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: row!.id, action: "created",
      details: { title: data.title, amount: data.amount }, user_id: userId,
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
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const patch: any = { title: data.title, amount: data.amount, note: data.note ?? null };
    if (data.date) patch.date = data.date;
    const { error } = await supabase.from("expenses").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: data.id, action: "edited", details: patch, user_id: userId,
    });
    return { ok: true };
  });
