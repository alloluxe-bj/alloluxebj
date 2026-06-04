import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  ARTICLES, COLORS, getSupplierPrice, isoWeekNumber,
  detectCompletPack, computeAssistantGain,
} from "./config";

async function getRoles(supabase: any, userId: string): Promise<string[]> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: any) => r.role);
}
async function isAdmin(supabase: any, userId: string) {
  return (await getRoles(supabase, userId)).includes("admin");
}
async function isAssistant(supabase: any, userId: string) {
  return (await getRoles(supabase, userId)).includes("assistant");
}

async function logHistory(supabase: any, userId: string, entry: {
  entity_type: string; entity_id?: string; action: string; details?: any;
}) {
  await supabase.from("history").insert({ ...entry, user_id: userId });
}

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
        entity_type: "sale", entity_id: s.id, action: "activated",
        details: { article: s.article, phone: s.client_phone },
      });
    }
    return { activated: ids.length };
  });

const saleInput = z.object({
  article: z.string().min(1),
  dimension: z.string().min(1).optional().default(""),
  color: z.string().min(1),
  amount: z.number().nonnegative(),
  client_phone: z.string().trim().min(4).max(40),
  scheduled_delivery_date: z.string().optional().nullable(),
  // For "autre": custom article fields
  custom_name: z.string().optional().nullable(),
  custom_supplier_price: z.number().optional().nullable(),
  // Smart assignment
  assigned_to: z.string().uuid().optional().nullable(),
});

export const createSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saleInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const admin = await isAdmin(supabase, userId);
    const assistant = await isAssistant(supabase, userId);
    if (!admin && !assistant) throw new Error("Vous n'êtes pas autorisé à créer des ventes.");

    let article = data.article;
    let dimension = data.dimension || "";
    let amount = data.amount;
    let supplier_price = 0;
    let items: any = null;

    if (article === "complet") {
      const pack = detectCompletPack(amount);
      dimension = pack.dimension;
      supplier_price = pack.supplierPrice;
      amount = pack.amount;
      items = { pack: dimension };
    } else if (article === "autre") {
      // Use the supplied custom article (already persisted in custom_articles)
      const name = (data.custom_name || "").trim();
      if (!name) throw new Error("Article personnalisé requis.");
      dimension = dimension || name;
      supplier_price = Number(data.custom_supplier_price ?? 0);
    } else if (article in ARTICLES) {
      supplier_price = getSupplierPrice(article, dimension);
      if (!supplier_price) throw new Error("Dimension invalide pour cet article.");
    } else {
      throw new Error("Article invalide.");
    }

    if (!COLORS.includes(data.color as any)) throw new Error("Couleur invalide.");

    const today = new Date().toISOString().slice(0, 10);
    const scheduled = data.scheduled_delivery_date && data.scheduled_delivery_date.length > 0
      ? data.scheduled_delivery_date : null;
    const status = scheduled && scheduled > today ? "programmee" : "en_cours";
    const week_number = isoWeekNumber(new Date());

    const assistant_gain = assistant ? computeAssistantGain(article, dimension, amount) : 0;

    // Smart assignment: if admin/assistant chose a livreur OR fallback to all (is_unassigned)
    let assigned_to: string | null = data.assigned_to ?? null;
    let is_unassigned = false;
    if (!assigned_to) is_unassigned = true; // fallback to "Je gère"

    const insert: any = {
      article, dimension, color: data.color, amount, supplier_price,
      client_phone: data.client_phone, scheduled_delivery_date: scheduled,
      status, week_number, created_by: userId,
      items,
      assigned_to, is_unassigned,
      assistant_id: assistant ? userId : null,
      assistant_gain,
    };

    const { data: row, error } = await supabase.from("sales").insert(insert).select("id").single();
    if (error) throw new Error(error.message);

    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: row!.id, action: "created",
      details: { article, dimension, status, assistant_gain, assigned_to, is_unassigned },
    });
    return { id: row!.id };
  });

export const listSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const admin = await isAdmin(supabase, userId);
    const assistant = await isAssistant(supabase, userId);
    if (!admin && !assistant) throw new Error("Non autorisé");
    const base = supabase.from("sales").select("*").is("deleted_at", null);
    const filtered = !admin && assistant ? base.eq("assistant_id", userId) : base;
    const { data, error } = await filtered.order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const cancelSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    id: z.string().uuid(),
    reason: z.string().trim().max(500).optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const admin = await isAdmin(supabase, userId);
    const assistant = await isAssistant(supabase, userId);
    if (!admin && !assistant) throw new Error("Non autorisé");
    if (assistant && !(data.reason && data.reason.length > 0)) {
      throw new Error("Une raison d'annulation est requise.");
    }
    const update: any = { status: "annule" };
    if (data.reason) update.cancellation_reason = data.reason;
    const { error } = await supabase.from("sales").update(update).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "cancelled",
      details: data.reason ? { reason: data.reason } : {},
    });
    return { ok: true };
  });

export const listDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("sales")
      .select("id,article,dimension,color,amount,client_phone,status,delivered_at,created_at,assigned_to,is_unassigned")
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

// Livreur claims a fallback (unassigned) sale.
export const claimDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    // Conditional update: only succeed if still unassigned (avoids race).
    const { data: row, error } = await supabase
      .from("sales")
      .update({ assigned_to: userId, is_unassigned: false })
      .eq("id", data.id)
      .eq("is_unassigned", true)
      .select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Déjà pris en charge par un autre livreur.");
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "claimed",
    });
    return { ok: true };
  });

// List livreurs available for assignment (approved, not deleted, no current
// "en_cours" sale assigned to them).
export const listAvailableLivreurs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId)) && !(await isAssistant(supabase, userId))) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "delivery" as any);
    const ids = (roles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [];
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,status,deleted_at").in("id", ids);
    const approved = (profiles ?? []).filter((p: any) =>
      p.status === "approved" && !p.deleted_at);
    const { data: busy } = await supabaseAdmin
      .from("sales").select("assigned_to")
      .eq("status", "en_cours").is("deleted_at", null).not("assigned_to", "is", null);
    const busyIds = new Set((busy ?? []).map((b: any) => b.assigned_to));
    return approved
      .filter((p: any) => !busyIds.has(p.id))
      .map((p: any) => ({ id: p.id, full_name: p.full_name, email: p.email }));
  });

export const softDeleteSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { error } = await supabase.from("sales")
      .update({ deleted_at: new Date().toISOString() }).eq("id", data.id);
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
    const { error } = await supabase.from("sales")
      .update({ deleted_at: null }).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "restored" });
    return { ok: true };
  });

export const listTrashSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const { data, error } = await supabase.from("sales").select("*")
      .not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(500);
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

// Assistant personal dashboard data.
export const getAssistantDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ range: z.enum(["7", "30", "90", "180", "365"]).default("30") }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAssistant(supabase, userId))) throw new Error("Assistant only");
    const days = Number(data.range);
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const { data: sales } = await supabase
      .from("sales").select("status,amount,assistant_gain,delivered_at,created_at")
      .eq("assistant_id", userId).is("deleted_at", null).gte("created_at", since);
    const s = sales ?? [];
    const livre = s.filter((x: any) => x.status === "livre");
    const annule = s.filter((x: any) => x.status === "annule").length;
    const gains = livre.reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);

    // Weekly total: sum of gains over last 7 days - 8000
    const weekSince = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data: weekSales } = await supabase
      .from("sales").select("status,assistant_gain")
      .eq("assistant_id", userId).is("deleted_at", null).gte("delivered_at", weekSince)
      .eq("status", "livre");
    const weekGains = (weekSales ?? []).reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);

    return {
      total: s.length,
      delivered: livre.length,
      cancelled: annule,
      gains_total: gains,
      weekly_total: weekGains - 8000,
    };
  });
