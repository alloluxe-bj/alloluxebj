import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { ARTICLES, COLORS, getSupplierPrice, isoWeekNumber } from "./config";

async function isAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: any) => r.role === "admin");
}

async function logHistory(supabase: any, userId: string, entry: {
  entity_type: string; entity_id?: string; action: string; details?: any;
}) {
  await supabase.from("history").insert({ ...entry, user_id: userId });
}

// Activate scheduled sales whose date has arrived. Idempotent — safe to call on each load.
export const activateScheduled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const today = new Date().toISOString().slice(0, 10);
    const { data: due } = await supabase
      .from("sales")
      .select("id,article,dimension,client_phone")
      .eq("status", "programmee")
      .is("deleted_at", null)
      .lte("scheduled_delivery_date", today);
    if (!due?.length) return { activated: 0 };

    const ids = due.map((s: any) => s.id);
    await supabase.from("sales").update({ status: "en_cours" }).in("id", ids);
    for (const s of due) {
      await logHistory(supabase, userId, {
        entity_type: "sale",
        entity_id: s.id,
        action: "activated",
        details: { article: s.article, phone: s.client_phone },
      });
    }
    return { activated: ids.length };
  });

const saleInput = z.object({
  article: z.string().min(1).refine((v) => v in ARTICLES, "Article invalide"),
  dimension: z.string().min(1),
  color: z.enum(COLORS),
  amount: z.number().nonnegative(),
  client_phone: z.string().trim().min(4).max(40),
  scheduled_delivery_date: z.string().optional().nullable(),
});

export const createSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saleInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");

    const supplier_price = getSupplierPrice(data.article, data.dimension);
    if (!supplier_price) throw new Error("Dimension invalide pour cet article");

    const today = new Date().toISOString().slice(0, 10);
    const scheduled = data.scheduled_delivery_date && data.scheduled_delivery_date.length > 0
      ? data.scheduled_delivery_date
      : null;
    const status = scheduled && scheduled > today ? "programmee" : "en_cours";
    const week_number = isoWeekNumber(new Date());

    const { data: row, error } = await supabase.from("sales").insert({
      article: data.article,
      dimension: data.dimension,
      color: data.color,
      amount: data.amount,
      supplier_price,
      client_phone: data.client_phone,
      scheduled_delivery_date: scheduled,
      status,
      week_number,
      created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);

    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: row!.id, action: "created",
      details: { article: data.article, dimension: data.dimension, status },
    });
    return { id: row!.id };
  });

export const listSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { data, error } = await supabase
      .from("sales")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const cancelSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { error } = await supabase.from("sales").update({ status: "annule" }).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "cancelled",
    });
    return { ok: true };
  });

export const listDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    // RLS handles visibility for delivery agents (only en_cours / livre, non-deleted).
    const { data, error } = await supabase
      .from("sales")
      .select("id,article,dimension,color,amount,client_phone,status,delivered_at,created_at")
      .in("status", ["en_cours", "livre"])
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const confirmDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("sales")
      .update({ status: "livre", delivered_at: new Date().toISOString(), delivered_by: userId })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "delivered",
    });
    return { ok: true };
  });

export const softDeleteSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { error } = await supabase
      .from("sales")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "deleted" });
    return { ok: true };
  });

export const restoreSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { error } = await supabase
      .from("sales")
      .update({ deleted_at: null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "restored" });
    return { ok: true };
  });

export const listTrashSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { data, error } = await supabase
      .from("sales")
      .select("*")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const permanentDeleteSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { error } = await supabase.from("sales").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "permanently_deleted",
    });
    return { ok: true };
  });
