import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
}

export const listForecasts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ type: z.enum(["expense", "income"]).optional() })
      .partial().parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    let q = (supabase as any).from("forecasts").select("*").is("deleted_at", null);
    if (data?.type) q = q.eq("type", data.type);
    const { data: rows, error } = await q.order("date", { ascending: true }).limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      type: z.enum(["expense", "income"]),
      label: z.string().trim().min(1).max(120),
      amount: z.number().nonnegative(),
      date: z.string(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data: row, error } = await (supabase as any).from("forecasts").insert({
      type: data.type, label: data.label, amount: data.amount, date: data.date,
      created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "forecast", entity_id: row!.id, action: "created",
      details: { type: data.type, label: data.label, amount: data.amount },
      user_id: userId,
    });
    return { id: row!.id };
  });

export const updateForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      id: z.string().uuid(),
      label: z.string().trim().min(1).max(120).optional(),
      amount: z.number().nonnegative().optional(),
      date: z.string().optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const patch: any = {};
    if (data.label !== undefined) patch.label = data.label;
    if (data.amount !== undefined) patch.amount = data.amount;
    if (data.date !== undefined) patch.date = data.date;
    const { error } = await (supabase as any).from("forecasts").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const confirmForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { data: f, error: e1 } = await (supabase as any).from("forecasts")
      .select("*").eq("id", data.id).maybeSingle();
    if (e1 || !f) throw new Error("Prévision introuvable");
    if (f.status === "confirmed") throw new Error("Déjà confirmée");
    // Promote to real expense or income
    const targetTable = f.type === "expense" ? "expenses" : "other_income";
    const { error: e2 } = await (supabase as any).from(targetTable).insert({
      title: f.label, amount: f.amount, date: f.date,
      note: "Issue d'une prévision", created_by: userId,
    });
    if (e2) throw new Error(e2.message);
    const { error: e3 } = await (supabase as any).from("forecasts")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", data.id);
    if (e3) throw new Error(e3.message);
    await supabase.from("history").insert({
      entity_type: "forecast", entity_id: data.id, action: "confirmed", user_id: userId,
    });
    return { ok: true };
  });

export const deleteForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { error } = await (supabase as any).from("forecasts")
      .update({ deleted_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
