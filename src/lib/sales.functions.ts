import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isValidSaleDate } from "./sale-date";
import {
  ARTICLES, getSupplierPrice, isoWeekNumber,
  getPriceLimits, getPromoGiftPricing, getPromoGiftOutcome, formatAmount, getArticleLabel, getUnitConfig, isArticleAmountAllowed, isPromoOnly, type PromoMode,
} from "./config";


import { getTvSupplierPriceServer } from "./config.server";


type Role = "admin" | "assistant" | "delivery" | "supervisor" | "supplier";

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
async function isSupervisor(supabase: any, userId: string) {
  return (await getRoles(supabase, userId)).includes("supervisor");
}
async function resolveRole(supabase: any, userId: string): Promise<Role | null> {
  const r = await getRoles(supabase, userId);
  if (r.includes("admin")) return "admin";
  if (r.includes("assistant")) return "assistant";
  if (r.includes("supervisor")) return "supervisor";
  if (r.includes("supplier")) return "supplier";
  if (r.includes("delivery")) return "delivery";
  return null;
}

async function logHistory(supabase: any, userId: string, entry: {
  entity_type: string; entity_id?: string; action: string; details?: any;
}) {
  await supabase.from("history").insert({ ...entry, user_id: userId });
}

// Strip sensitive financial fields from sales rows for non-admin roles.
// Livreur / Superviseur / Fournisseur ne voient JAMAIS les gains internes.
// L'assistant bénéficiaire voit uniquement SON gain (pas le prix d'achat ni le bénéfice).
function stripItem(it: any, keepGain = false): any {
  if (!it || typeof it !== "object") return it;
  const { supplier_price, assistant_gain, profit, ...rest } = it;
  if (!keepGain && rest.promo_gift) {
    const { purchase_price, ...gift } = rest.promo_gift;
    rest.promo_gift = gift;
  }
  return keepGain ? { ...rest, assistant_gain } : rest;
}

function sanitizeSaleForRole(row: any, role: Role | null, userId?: string): any {
  if (!row || role === "admin") return row;
  // Confidentialité : seul l'assistant BÉNÉFICIAIRE de la vente voit son gain.
  const keepGain = role === "assistant" && (!userId || row.assistant_id === userId);
  const { supplier_price, assistant_gain, total_profit, ...rest } = row;
  return {
    ...rest,
    supplier_price: null,
    assistant_gain: keepGain ? (assistant_gain ?? 0) : null,
    total_profit: null,
    items: rest.items ? stripItem(rest.items, keepGain) : rest.items,
    second_item: rest.second_item ? stripItem(rest.second_item, keepGain) : null,
    third_item: rest.third_item ? stripItem(rest.third_item, keepGain) : null,
    extra_items: Array.isArray(rest.extra_items) ? rest.extra_items.map((i: any) => stripItem(i, keepGain)) : null,
  };
}



const itemSchema = z.object({
  article: z.string().min(1),
  dimension: z.string().min(1).optional().default(""),
  color: z.string().trim().max(80).optional().nullable(),
  color_image: z.string().trim().max(600).optional().nullable(),
  amount: z.number().nonnegative(),
  gift_offered: z.boolean().optional(),
  tv_model: z.string().optional().nullable(),
  quantity: z.number().int().positive().optional().nullable(),
  custom_name: z.string().optional().nullable(),
  custom_supplier_price: z.number().optional().nullable(),
  custom_article_id: z.string().uuid().optional().nullable(),
});

const saleInput = itemSchema.extend({
  client_phone: z.string().trim().min(4).max(40),
  scheduled_delivery_date: z.string().optional().nullable(),
  delivery_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),
  walk_in: z.boolean().optional().default(false),
  is_pickup: z.boolean().optional().default(false),
  second_item: itemSchema.optional().nullable(),
  third_item: itemSchema.optional().nullable(),
  // Articles illimités (4e, 5e, …)
  extra_items: z.array(itemSchema).max(20).optional().nullable(),
  // Date métier (antidatage). Si absente, par défaut = aujourd'hui (côté DB).
  sale_date: z.string().refine(isValidSaleDate, "Date de vente invalide.").optional().nullable(),
  // V6 — agent bénéficiaire (points/gains attribués à cet assistant)
  beneficiary_id: z.string().uuid().optional().nullable(),
  // V7 — commentaire / précisions libres sur la commande
  comment: z.string().trim().max(1000).optional().nullable(),
});


const supplierPickupInput = z.object({
  main: itemSchema,
  second_item: itemSchema.optional().nullable(),
  third_item: itemSchema.optional().nullable(),
  extra_items: z.array(itemSchema).max(20).optional().nullable(),
  comment: z.string().trim().max(1000).optional().nullable(),
});



async function readPromoMode(supabase: any): Promise<PromoMode> {
  const { data, error } = await supabase.from("app_settings").select("value").eq("key", "holiday_promo").maybeSingle();
  if (error) throw new Error("Impossible de vérifier les prix promo.");
  return data?.value?.active === true ? "on" : "off";
}

// Resolve item: validates article + dimension + color and computes prices.
function resolveItem(input: z.infer<typeof itemSchema>, assistant: boolean, promo: PromoMode = "off") {
  const { article } = input;
  let dimension = input.dimension || "";
  let supplier_price = 0;
  let custom_name: string | null = null;
  let tv_model: string | null = null;
  const unit = getUnitConfig(article);
  const quantity = Math.max(1, Number(input.quantity ?? 1));

  if (article === "television") {
    tv_model = (input.tv_model || "").trim();
    if (!tv_model) throw new Error("Modèle TV requis.");
    if (!["LED", "SMART"].includes(tv_model)) throw new Error("Modèle TV invalide.");
    if (!['32"', '45"', '50"', '70"'].includes(dimension)) throw new Error("Dimension TV invalide.");
    if (['50"', '70"'].includes(dimension) && tv_model === "LED") throw new Error("La 50\" est uniquement disponible en SMART.");
    supplier_price = getTvSupplierPriceServer(dimension, tv_model);
    if (!supplier_price) throw new Error(dimension === '70"' ? "Prix d’achat TV 70\" à confirmer avant la vente." : "Combinaison TV invalide.");
  } else if (article === "autre") {
    const name = (input.custom_name || "").trim();
    if (!name) throw new Error("Article personnalisé requis.");
    custom_name = name;
    dimension = dimension || name;
    supplier_price = Number(input.custom_supplier_price ?? 0) * quantity;
  } else if (unit) {
    // Article vendu à l'unité : quantité obligatoire, prix d'achat = achat unitaire × quantité
    if (!input.quantity || input.quantity < 1) {
      throw new Error(`Quantité requise pour ${getArticleLabel(article)} (${unit.label}).`);
    }
    dimension = `${quantity} ${unit.label}${quantity > 1 ? "s" : ""}`;
    supplier_price = unit.buyPrice * quantity;
  } else if (article in ARTICLES) {
    supplier_price = getSupplierPrice(article, dimension);
    if (!supplier_price) {
      const knownDimension = ARTICLES[article]?.dimensions.some((d) => d.label === dimension);
      throw new Error(knownDimension ? "Prix d’achat de cet article à confirmer avant la vente." : "Dimension invalide pour cet article.");
    }
  } else {
    throw new Error("Article invalide.");
  }

  // Couleur : obligatoire (texte OU image) pour tous les articles sauf TV.
  let color: string | null = null;
  const color_image = (input.color_image || "").trim() || null;
  if (!ARTICLES[article]?.noColor) {
    color = (input.color || "").trim() || null;
    if (!color && !color_image) {
      throw new Error("Couleur obligatoire : indiquez un nom de couleur ou ajoutez une photo.");
    }
  }

  if (promo === "off" && isPromoOnly(article, dimension)) {
    throw new Error("Cette offre pack est disponible uniquement pendant la promotion des fêtes.");
  }

  // V5 — price limits validation (skip for "autre" / catalogue libre)
  if (article !== "autre") {
    const limits = getPriceLimits(article, dimension, tv_model, quantity, promo);
    const giftPricing = promo === "off" ? null : getPromoGiftPricing(article, dimension, tv_model, quantity);
    if (limits && !isArticleAmountAllowed(input.amount, article, dimension, tv_model, quantity, promo)) {
      if (unit) {
        if (input.amount < limits.min) {
          throw new Error(
            `Montant trop bas pour ${getArticleLabel(article)} (${quantity} ${unit.label}) — ` +
            `minimum ${formatAmount(limits.min)} FCFA.`,
          );
        }
      } else if (giftPricing) {
        throw new Error(
          `Montant invalide pour ${getArticleLabel(article)} ${dimension} — ` +
          `minimum ${formatAmount(limits.min)} FCFA ; cadeau dès ` +
          `${formatAmount(giftPricing.withGift)} FCFA avec ${giftPricing.gift.toLowerCase()}` +
          `${promo === "any" ? ", ou un prix normal autorisé" : ""}.`,
        );
      } else {
        throw new Error(
          `Montant invalide pour ${getArticleLabel(article)} ${dimension}` +
          `${tv_model ? " " + tv_model : ""} — minimum ` +
          `${formatAmount(limits.min)} FCFA.`,
        );
      }
    }
  }

  // Bénéfice réel de la ligne
  const profit = input.amount - supplier_price;
  const assistant_gain = assistant ? Math.round(Math.max(0, profit) * 0.4) : 0;

  return {
    article, dimension, color, color_image, tv_model, amount: input.amount,
    quantity,
    supplier_price, profit, assistant_gain, custom_name,
    promo_gift: getPromoGiftOutcome(input.amount, article, dimension, tv_model, quantity, promo, input.gift_offered),
  };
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
    await supabase.from("sales").update({ status: "discussion_delivery" }).in("id", ids);
    for (const s of due) {
      await logHistory(supabase, userId, {
        entity_type: "sale", entity_id: s.id, action: "activated",
        details: { article: s.article, phone: s.client_phone },
      });
    }
    return { activated: ids.length };
  });

export const createSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saleInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const admin = await isAdmin(supabase, userId);
    const assistant = await isAssistant(supabase, userId);
    if (!admin && !assistant) throw new Error("Vous n'êtes pas autorisé à créer des ventes.");

    const promo = await readPromoMode(supabase);
    // V6 — toujours calculer le gain potentiel, on l'appliquera si un bénéficiaire existe
    const main = resolveItem(data, true, promo);
    const second = data.second_item ? resolveItem(data.second_item, true, promo) : null;
    const third = data.third_item ? resolveItem(data.third_item, true, promo) : null;
    const extras = (data.extra_items ?? []).map((it) => resolveItem(it, true, promo));

    const items = [main, second, third, ...extras].filter(Boolean) as Array<ReturnType<typeof resolveItem>>;
    const total_amount = items.reduce((s, it) => s + it.amount, 0);
    const total_supplier = items.reduce((s, it) => s + it.supplier_price, 0);
    const total_gain = items.reduce((s, it) => s + it.assistant_gain, 0);
    const total_profit = total_amount - total_supplier;


    const today = new Date().toISOString().slice(0, 10);
    const walk_in = !!data.walk_in;
    const is_pickup = !!data.is_pickup;
    const scheduled = !walk_in && !is_pickup && data.scheduled_delivery_date
      ? data.scheduled_delivery_date : null;
    let status: string;
    if (walk_in) status = "livre";
    else if (is_pickup) status = "ready_for_pickup";
    else if (scheduled && scheduled > today) status = "programmee";
    else status = "discussion_delivery";
    const week_number = isoWeekNumber(new Date(`${data.sale_date || today}T12:00:00Z`));

    const assigned_to: string | null = (walk_in || is_pickup) ? null : (data.assigned_to ?? null);
    const is_unassigned = !walk_in && !is_pickup && !assigned_to;

    const { data: profile } = await supabase.from("profiles")
      .select("full_name,email").eq("id", userId).maybeSingle();
    const created_by_role = admin ? "admin" : "assistant";
    const created_by_name = admin ? "Admin" : (profile?.full_name || profile?.email || "Assistant");

    // V6 — bénéficiaire (assistant qui reçoit points/gains).
    // Défaut : soi-même si assistant, sinon aucun (admin).
    let beneficiaryId: string | null = data.beneficiary_id ?? null;
    if (!beneficiaryId && assistant) beneficiaryId = userId;
    let beneficiaryName: string | null = null;
    if (beneficiaryId) {
      // Vérifier que c'est bien un assistant
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: bRoles } = await (supabaseAdmin as any)
        .from("user_roles").select("role").eq("user_id", beneficiaryId);
      const isAsst = (bRoles ?? []).some((r: any) => r.role === "assistant");
      if (!isAsst) {
        // Admin peut créer sans bénéficiaire ; sinon rejeter
        if (beneficiaryId !== userId) throw new Error("Le bénéficiaire doit être un assistant.");
        beneficiaryId = null;
      } else {
        const { data: bProf } = await (supabaseAdmin as any)
          .from("profiles").select("full_name,email").eq("id", beneficiaryId).maybeSingle();
        beneficiaryName = bProf?.full_name || bProf?.email || null;
      }
    }
    // Le gain assistant s'applique dès qu'il y a un bénéficiaire
    const finalGain = beneficiaryId ? total_gain : 0;

    const insert: any = {
      article: main.article,
      dimension: main.dimension,
      color: main.color ?? "—",
      tv_model: main.tv_model,
      amount: total_amount,
      supplier_price: total_supplier,
      client_phone: data.client_phone,
      scheduled_delivery_date: scheduled,
      delivery_time: data.delivery_time || null,
      status, week_number, created_by: userId,
      items: (main.custom_name || main.color_image || main.quantity > 1 || main.promo_gift)
        ? { custom_name: main.custom_name, quantity: main.quantity, color_image: main.color_image, promo_gift: main.promo_gift }
        : null,

      second_item: second ? toItemJson(second) : null,
      third_item: third ? toItemJson(third) : null,
      extra_items: extras.length ? extras.map(toItemJson) : null,
      total_profit,
      assigned_to, is_unassigned,

      assistant_id: beneficiaryId,
      assistant_name: beneficiaryName,
      assistant_gain: finalGain,
      walk_in,
      is_pickup,
      delivered_at: walk_in ? new Date().toISOString() : null,
      delivered_by: walk_in ? userId : null,
      created_by_role, created_by_name,
      // Date métier — antidatage si fournie, sinon aujourd'hui
      sale_date: data.sale_date || today,
      comment: (data.comment || "").trim() || null,

    };



    const { data: row, error } = await supabase.from("sales").insert(insert).select("id").single();
    if (error) throw new Error(error.message);

    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: row!.id, action: "created",
      details: { article: main.article, status, walk_in, is_pickup, assigned_to, is_unassigned },
    });

    // Push notifications
    try {
      const { sendWebPushToUser, sendWebPushToRole } = await import("./push.server");
      const label = `${getArticleLabel(main.article)} · ${main.dimension}`;
      // Assistant created a sale → notify admin
      if (assistant) {
        await sendWebPushToRole("admin", {
          title: "🛒 Nouvelle vente (assistant)",
          body: `${created_by_name} · ${label}`,
          url: "/sales",
        });
      }
      if (status === "discussion_delivery") {
        if (assigned_to) {
          await sendWebPushToUser(assigned_to, {
            title: "🚚 Livraison assignée",
            body: label,
            url: "/deliveries",
            tag: "sale-" + row!.id,
          });
        } else {
          await sendWebPushToRole("delivery", {
            title: "📦 Nouvelle livraison disponible",
            body: `${label} — à prendre`,
            url: "/deliveries",
          });
        }
      } else if (status === "ready_for_pickup") {
        await sendWebPushToRole("supplier", {
          title: "🏪 Retrait boutique en attente",
          body: label,
          url: "/pickups",
        });
      }
    } catch { /* push errors must never break sale creation */ }

    return { id: row!.id };
  });

// Supplier creates an instant-pickup sale (status = picked_up).
// Reuses the same article/dimension/color/amount validation pipeline as createSale,
// but skips phone, delivery, scheduling.
export const createSupplierPickup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => supplierPickupInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    if (!roles.includes("supplier") && !roles.includes("admin")) throw new Error("Non autorisé");

    const promo = await readPromoMode(supabase);
    const main = resolveItem(data.main, false, promo);
    const second = data.second_item ? resolveItem(data.second_item, false, promo) : null;
    const third = data.third_item ? resolveItem(data.third_item, false, promo) : null;
    const extras = (data.extra_items ?? []).map((it) => resolveItem(it, false, promo));
    const items = [main, second, third, ...extras].filter(Boolean) as Array<ReturnType<typeof resolveItem>>;
    const total_amount = items.reduce((s, it) => s + it.amount, 0);
    const total_supplier = items.reduce((s, it) => s + it.supplier_price, 0);


    const { data: profile } = await supabase.from("profiles")
      .select("full_name,email").eq("id", userId).maybeSingle();
    const supplierName = profile?.full_name || profile?.email || "Fournisseur";

    const insert: any = {
      article: main.article,
      dimension: main.dimension,
      color: main.color ?? "—",
      tv_model: main.tv_model,
      amount: total_amount,
      supplier_price: total_supplier,
      client_phone: "—",
      status: "picked_up",
      is_pickup: true,
      walk_in: false,
      week_number: isoWeekNumber(new Date()),
      created_by: userId,
      created_by_role: "supplier",
      created_by_name: supplierName,
      items: (main.custom_name || main.color_image || main.quantity > 1 || main.promo_gift)
        ? { custom_name: main.custom_name, quantity: main.quantity, color_image: main.color_image, promo_gift: main.promo_gift }
        : null,
      second_item: second ? toItemJson(second) : null,
      third_item: third ? toItemJson(third) : null,
      extra_items: extras.length ? extras.map(toItemJson) : null,
      total_profit: total_amount - total_supplier,
      comment: (data.comment || "").trim() || null,


      delivered_at: new Date().toISOString(),
      picked_up_at: new Date().toISOString(),
      delivered_by: userId,

      assigned_to: null,
      is_unassigned: false,
    };
    const { data: row, error } = await supabase.from("sales").insert(insert).select("id").single();
    if (error) throw new Error(error.message);

    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: row!.id, action: "supplier_pickup_created",
      details: { article: main.article, amount: total_amount },
    });

    try {
      const { sendWebPushToRole } = await import("./push.server");
      await sendWebPushToRole("admin", {
        title: "🏪 Nouveau retrait ajouté",
        body: `${supplierName} · ${getArticleLabel(main.article)} · ${main.dimension}`,
        url: "/dashboard",
      });
    } catch { /* noop */ }
    return { id: row!.id };
  });

// List pickups created by current supplier (with optional date filter).
export const listSupplierPickups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).partial().parse(i ?? {}))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    if (!roles.includes("supplier") && !roles.includes("admin")) return [];
    let q = supabase.from("sales")
      .select("id,sale_number,article,dimension,color,tv_model,amount,status,created_at,delivered_at,second_item,third_item,is_pickup,created_by_name")
      .eq("created_by", userId)
      .is("deleted_at", null);
    if (data?.date) {
      q = q.gte("created_at", `${data.date}T00:00:00`).lte("created_at", `${data.date}T23:59:59`);
    }
    const { data: rows, error } = await q.order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

function toItemJson(it: ReturnType<typeof resolveItem>) {
  return {
    article: it.article, dimension: it.dimension, color: it.color,
    color_image: it.color_image,
    tv_model: it.tv_model, quantity: it.quantity,
    amount: it.amount, supplier_price: it.supplier_price,
    profit: it.profit,
    assistant_gain: it.assistant_gain, custom_name: it.custom_name,
    promo_gift: it.promo_gift,
  };
}


const updateInput = z.object({ id: z.string().uuid() }).merge(saleInput.partial());

export const updateSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    const patch: any = {};
    let totalAmount = 0;
    let totalSupplier = 0;
    if (data.article !== undefined && data.amount !== undefined) {
      const main = resolveItem({
        article: data.article, dimension: data.dimension ?? "",
        color: data.color ?? null,
        color_image: data.color_image ?? null,
        amount: data.amount, tv_model: data.tv_model ?? null,
        gift_offered: data.gift_offered,
        quantity: data.quantity ?? null,
        custom_name: data.custom_name ?? null,
        custom_supplier_price: data.custom_supplier_price ?? null,
      }, false, "any");
      patch.article = main.article;
      patch.dimension = main.dimension;
      patch.color = main.color ?? "—";
      patch.tv_model = main.tv_model;
      patch.items = (main.custom_name || main.color_image || main.quantity > 1 || main.promo_gift)
        ? { custom_name: main.custom_name, quantity: main.quantity, color_image: main.color_image, promo_gift: main.promo_gift }
        : null;
      totalAmount += main.amount;
      totalSupplier += main.supplier_price;
    }
    if (data.second_item !== undefined) {
      if (data.second_item) {
        const s = resolveItem(data.second_item, false, "any");
        patch.second_item = toItemJson(s);
        totalAmount += s.amount;
        totalSupplier += s.supplier_price;
      } else {
        patch.second_item = null;
      }
    }
    if (data.third_item !== undefined) {
      if (data.third_item) {
        const t = resolveItem(data.third_item, false, "any");
        patch.third_item = toItemJson(t);
        totalAmount += t.amount;
        totalSupplier += t.supplier_price;
      } else {
        patch.third_item = null;
      }
    }
    if (data.extra_items !== undefined) {
      const ex = (data.extra_items ?? []).map((it) => resolveItem(it, false, "any"));
      patch.extra_items = ex.length ? ex.map(toItemJson) : null;
      for (const e of ex) { totalAmount += e.amount; totalSupplier += e.supplier_price; }
    }
    if (data.article !== undefined) {
      patch.amount = totalAmount;
      patch.supplier_price = totalSupplier;
      patch.total_profit = totalAmount - totalSupplier;
    }

    if (data.client_phone !== undefined) patch.client_phone = data.client_phone;
    if (data.scheduled_delivery_date !== undefined) patch.scheduled_delivery_date = data.scheduled_delivery_date || null;
    if (data.delivery_time !== undefined) patch.delivery_time = data.delivery_time || null;
    if (data.sale_date) patch.sale_date = data.sale_date;
    if (data.assigned_to !== undefined) {
      patch.assigned_to = data.assigned_to || null;
      patch.is_unassigned = !data.assigned_to;
    }
    if (data.walk_in !== undefined) patch.walk_in = data.walk_in;
    if (data.comment !== undefined) patch.comment = (data.comment || "").trim() || null;

    const { error } = await supabase.from("sales").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "edited", details: patch,
    });
    return { ok: true };
  });

export const listSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    q: z.string().trim().max(60).optional(),
  }).partial().parse(input ?? {}))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await resolveRole(supabase, userId);
    if (role !== "admin" && role !== "assistant" && role !== "supervisor") throw new Error("Non autorisé");

    const today = new Date().toISOString().slice(0, 10);
    try {
      if (role === "admin") {
        await supabase.from("sales")
          .update({ status: "discussion_delivery" })
          .eq("status", "programmee").is("deleted_at", null)
          .eq("is_pickup", false)
          .lte("scheduled_delivery_date", today);
      }
    } catch { /* noop */ }
    let q = supabase.from("sales").select("*").is("deleted_at", null);
    if (role === "assistant") q = q.eq("assistant_id", userId);
    if (data?.q) {
      // Recherche tolérante : numéro de client OU numéro de vente / reçu (espaces + casse ignorés)
      const term = data.q.trim().replace(/[,()%]/g, "");
      const compact = term.replace(/\s+/g, "");
      q = q.or(`client_phone.ilike.%${term}%,sale_number.ilike.%${compact}%`);
    }
    const { data: rows, error } = await q.order("sale_date", { ascending: false })
      .order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: any) => sanitizeSaleForRole(r, role, userId));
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
    const { data: row, error } = await supabase.from("sales").update(update)
      .eq("id", data.id).select("article,dimension,assistant_id,created_by_name").maybeSingle();
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "cancelled",
      details: data.reason ? { reason: data.reason } : {},
    });
    // Push admin if an assistant cancelled
    try {
      if (assistant && row) {
        const { sendWebPushToRole } = await import("./push.server");
        await sendWebPushToRole("admin", {
          title: "❌ Vente annulée (assistant)",
          body: `${row.created_by_name ?? ""} · ${getArticleLabel(row.article)} · ${row.dimension}${data.reason ? ` — ${data.reason}` : ""}`,
          url: "/sales",
        });
      }
    } catch { /* noop */ }
    return { ok: true };
  });

// Réactivation d'une vente annulée (avant purge automatique 24 h).
// Ne recrée PAS de vente : la ligne existante est remise en circuit.
export const reactivateSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    id: z.string().uuid(),
    mode: z.enum(["delivery", "pickup"]).optional().default("delivery"),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await resolveRole(supabase, userId);
    if (role !== "admin" && role !== "assistant" && role !== "supervisor") {
      throw new Error("Non autorisé");
    }
    const { data: existing, error: readErr } = await supabase.from("sales")
      .select("id,status,assistant_id,created_by,article,dimension,cancelled_at")
      .eq("id", data.id).maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!existing) throw new Error("Vente introuvable.");
    if (existing.status !== "annule") throw new Error("Cette vente n'est pas annulée.");
    if (role === "assistant" && existing.assistant_id !== userId && existing.created_by !== userId) {
      throw new Error("Non autorisé");
    }
    const isPickup = data.mode === "pickup";
    const { error } = await supabase.from("sales").update({
      status: isPickup ? "ready_for_pickup" : "discussion_delivery",
      is_pickup: isPickup,
      cancellation_reason: null,
      cancelled_at: null,
      deleted_at: null,
    }).eq("id", data.id).eq("status", "annule");
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "reactivated",
      details: { mode: data.mode },
    });
    try {
      const { sendWebPushToRole } = await import("./push.server");
      await sendWebPushToRole("admin", {
        title: "♻️ Vente réactivée",
        body: `${getArticleLabel(existing.article)} · ${existing.dimension}`,
        url: "/sales",
      });
    } catch { /* noop */ }
    return { ok: true };
  });

export const listDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const role = await resolveRole(supabase, userId);
    let q = supabase.from("sales")
      .select("id,sale_number,article,dimension,color,tv_model,amount,client_phone,status,delivered_at,picked_up_at,created_at,sale_date,comment,items,extra_items,assigned_to,is_unassigned,walk_in,second_item,third_item,created_by_role,created_by_name,issue_reason,issue_price_announced,issue_price_client,issue_price_final,issue_reported_at,scheduled_delivery_date,delivery_time")
      .in("status", ["en_cours", "discussion_delivery", "in_delivery", "issue_reported", "livre"])
      .eq("is_pickup", false)
      .is("deleted_at", null);
    if (role === "delivery") {
      q = q.or(`assigned_to.eq.${userId},is_unassigned.eq.true`);
    }
    const { data, error } = await q.order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: any) => sanitizeSaleForRole(r, role, userId));
  });

export const confirmDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("sales")
      .update({ status: "livre", delivered_at: new Date().toISOString(), delivered_by: userId })
      .eq("id", data.id)
      .select("article,dimension,assistant_id,assigned_to").maybeSingle();
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "delivered",
    });
    try {
      const { sendWebPushToUser, sendWebPushToRole } = await import("./push.server");
      const label = row ? `${getArticleLabel(row.article)} · ${row.dimension}` : "";
      if (row?.assistant_id) {
        await sendWebPushToUser(row.assistant_id, {
          title: "✅ Vente livrée",
          body: label, url: "/sales",
        });
      }
      await sendWebPushToRole("admin", {
        title: "✅ Livraison confirmée", body: label, url: "/dashboard",
      });
    } catch { /* noop */ }
    return { ok: true };
  });

export const claimDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("sales")
      .update({ assigned_to: userId, is_unassigned: false })
      .eq("id", data.id).eq("is_unassigned", true)
      .select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Déjà pris en charge par un autre livreur.");
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "claimed" });
    return { ok: true };
  });

export const withdrawDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("sales")
      .update({ assigned_to: null, is_unassigned: true })
      .eq("id", data.id).eq("assigned_to", userId).neq("status", "livre")
      .select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Action impossible.");
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "withdrawn" });
    return { ok: true };
  });

// V3 — Delivery driver reports a problem on a sale
const issueInput = z.object({
  id: z.string().uuid(),
  reason: z.enum([
    "client_not_responding", "client_not_seen_message", "client_will_reply",
    "waiting_client_signal", "price_disagreement",
  ]),
  price_announced: z.number().nonnegative().optional().nullable(),
  price_client: z.number().nonnegative().optional().nullable(),
  price_final: z.number().nonnegative().optional().nullable(),
});

export const reportDeliveryIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => issueInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await resolveRole(supabase, userId);
    if (role !== "delivery" && role !== "admin") throw new Error("Non autorisé");
    if (data.reason === "price_disagreement") {
      if (!data.price_announced || !data.price_client || !data.price_final) {
        throw new Error("Tous les prix sont requis pour un désaccord.");
      }
    }
    const patch: any = {
      status: "issue_reported",
      issue_reason: data.reason,
      issue_reported_at: new Date().toISOString(),
      issue_reported_by: userId,
      issue_price_announced: data.price_announced ?? null,
      issue_price_client: data.price_client ?? null,
      issue_price_final: data.price_final ?? null,
    };
    const { data: row, error } = await supabase.from("sales").update(patch)
      .eq("id", data.id)
      .in("status", ["discussion_delivery", "in_delivery", "en_cours"])
      .select("article,dimension,assistant_id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Action impossible sur cette vente.");
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "issue_reported",
      details: { reason: data.reason },
    });
    try {
      const { sendWebPushToUser, sendWebPushToRole } = await import("./push.server");
      const label = `${getArticleLabel(row.article)} · ${row.dimension}`;
      await sendWebPushToRole("admin", {
        title: "⚠️ Problème livraison signalé",
        body: label, url: "/sales",
      });
      if (row.assistant_id) {
        await sendWebPushToUser(row.assistant_id, {
          title: "⚠️ Problème signalé par le livreur",
          body: label, url: "/sales",
        });
      }
    } catch { /* noop */ }
    return { ok: true };
  });

// Assistant/Admin relaunches a reported-issue delivery
export const relaunchDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const admin = await isAdmin(supabase, userId);
    const assistant = await isAssistant(supabase, userId);
    if (!admin && !assistant) throw new Error("Non autorisé");
    const { data: row, error } = await supabase.from("sales")
      .update({ status: "in_delivery" })
      .eq("id", data.id).eq("status", "issue_reported")
      .select("article,dimension,assigned_to").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Action impossible.");
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "relaunched",
    });
    try {
      const { sendWebPushToUser, sendWebPushToRole } = await import("./push.server");
      const label = `${getArticleLabel(row.article)} · ${row.dimension}`;
      if (row.assigned_to) {
        await sendWebPushToUser(row.assigned_to, {
          title: "🚚 Livraison relancée",
          body: label, url: "/deliveries",
        });
      } else {
        await sendWebPushToRole("delivery", {
          title: "🚚 Livraison relancée",
          body: label, url: "/deliveries",
        });
      }
    } catch { /* noop */ }
    return { ok: true };
  });

// Supplier (or admin) confirms client pickup at the shop
export const confirmPickup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    if (!roles.includes("supplier") && !roles.includes("admin")) {
      throw new Error("Non autorisé");
    }
    const { data: row, error } = await supabase.from("sales")
      .update({
        status: "picked_up",
        // Horodatage serveur — la date/heure de validation du retrait est indépendante
        delivered_at: new Date().toISOString(),
        picked_up_at: new Date().toISOString(),
        delivered_by: userId,
      })

      .eq("id", data.id).eq("status", "ready_for_pickup")
      .select("article,dimension,assistant_id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Action impossible.");
    await logHistory(supabase, userId, {
      entity_type: "sale", entity_id: data.id, action: "picked_up",
    });
    try {
      const { sendWebPushToUser, sendWebPushToRole } = await import("./push.server");
      const label = `${getArticleLabel(row.article)} · ${row.dimension}`;
      if (row.assistant_id) {
        await sendWebPushToUser(row.assistant_id, {
          title: "✅ Retrait confirmé", body: label, url: "/sales",
        });
      }
      await sendWebPushToRole("admin", {
        title: "✅ Retrait boutique confirmé", body: label, url: "/dashboard",
      });
    } catch { /* noop */ }
    return { ok: true };
  });

// Supplier lists pickup-pending sales
export const listPickups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    const allowed = roles.includes("supplier") || roles.includes("admin") || roles.includes("supervisor");
    if (!allowed) return [];
    const { data, error } = await supabase.from("sales")
      .select("id,sale_number,article,dimension,color,tv_model,amount,client_phone,status,created_at,sale_date,delivered_at,picked_up_at,comment,items,second_item,third_item,extra_items,created_by_name")

      .in("status", ["ready_for_pickup", "picked_up"])
      .is("deleted_at", null)
      .order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: any) => sanitizeSaleForRole(r, "admin"));
  });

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
      .in("status", ["en_cours", "discussion_delivery", "in_delivery", "issue_reported"])
      .is("deleted_at", null).not("assigned_to", "is", null);
    const busyIds = new Set((busy ?? []).map((b: any) => b.assigned_to));
    return approved.filter((p: any) => !busyIds.has(p.id))
      .map((p: any) => ({ id: p.id, full_name: p.full_name, email: p.email }));
  });


export const softDeleteSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    // Admin + Superviseur (droit opérationnel de mise à la corbeille)
    if (!(await isAdmin(supabase, userId)) && !(await isSupervisor(supabase, userId))) {
      throw new Error("Non autorisé");
    }
    const { data: row, error } = await supabase.from("sales")
      .update({ deleted_at: new Date().toISOString() }).eq("id", data.id)
      .select("article,dimension,assistant_id").maybeSingle();
    if (error) throw new Error(error.message);
    await logHistory(supabase, userId, { entity_type: "sale", entity_id: data.id, action: "deleted" });
    try {
      if (row?.assistant_id) {
        const { sendWebPushToUser } = await import("./push.server");
        await sendWebPushToUser(row.assistant_id, {
          title: "🗑️ Vente supprimée par l'admin",
          body: `${getArticleLabel(row.article)} · ${row.dimension}`,
          url: "/sales",
        });
      }
    } catch { /* noop */ }
    return { ok: true };
  });

export const restoreSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId)) && !(await isSupervisor(supabase, userId))) {
      throw new Error("Non autorisé");
    }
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
    const role = await resolveRole(supabase, userId);
    if (role !== "admin" && role !== "supervisor") throw new Error("Non autorisé");
    const { data, error } = await supabase.from("sales").select("*")
      .not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: any) => sanitizeSaleForRole(r, role, userId));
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

// Returns structured receipt data for the client PDF generator.
export const generateReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await resolveRole(supabase, userId);
    if (role !== "admin" && role !== "assistant") throw new Error("Non autorisé");
    const { data: s, error } = await supabase.from("sales").select("*").eq("id", data.id).maybeSingle();
    if (error || !s) throw new Error("Vente introuvable");
    const sanitized = sanitizeSaleForRole(s, role, userId);
    const items: any[] = [];
    const mainAmt = Number(s.amount)
      - Number(sanitized.second_item?.amount ?? 0)
      - Number(sanitized.third_item?.amount ?? 0);
    items.push({
      article: sanitized.article,
      dimension: sanitized.dimension,
      color: sanitized.color,
      tv_model: sanitized.tv_model,
      quantity: (sanitized.items as any)?.quantity ?? 1,
      amount: mainAmt > 0 ? mainAmt : Number(s.amount),
    });
    if (sanitized.second_item) items.push({
      article: sanitized.second_item.article,
      dimension: sanitized.second_item.dimension,
      color: sanitized.second_item.color,
      tv_model: sanitized.second_item.tv_model,
      quantity: sanitized.second_item.quantity ?? 1,
      amount: Number(sanitized.second_item.amount),
    });
    if (sanitized.third_item) items.push({
      article: sanitized.third_item.article,
      dimension: sanitized.third_item.dimension,
      color: sanitized.third_item.color,
      tv_model: sanitized.third_item.tv_model,
      quantity: sanitized.third_item.quantity ?? 1,
      amount: Number(sanitized.third_item.amount),
    });
    for (const ex of (Array.isArray(sanitized.extra_items) ? sanitized.extra_items : [])) {
      items.push({
        article: ex.article, dimension: ex.dimension, color: ex.color,
        tv_model: ex.tv_model, quantity: ex.quantity ?? 1,
        amount: Number(ex.amount),
      });
    }
    return {
      id: s.id,
      sale_number: s.sale_number ?? null,
      created_at: s.created_at,
      client_phone: s.client_phone,
      items,
      total: Number(s.amount),
      walk_in: !!s.walk_in,
    };
  });

export const getAssistantDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ range: z.enum(["7", "30", "90", "180", "365"]).default("30") }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAssistant(supabase, userId))) throw new Error("Assistant only");
    const days = Number(data.range);
    const sinceDate = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const { data: sales } = await (supabase as any)
      .from("sales").select("status,amount,assistant_gain,sale_date")
      .eq("assistant_id", userId).is("deleted_at", null).gte("sale_date", sinceDate);
    const s = sales ?? [];
    const livre = s.filter((x: any) => x.status === "livre" || x.status === "picked_up");
    const annule = s.filter((x: any) => x.status === "annule").length;
    const gains = livre.reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);

    const weekSinceDate = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const { data: weekSales } = await (supabase as any)
      .from("sales").select("status,assistant_gain")
      .eq("assistant_id", userId).is("deleted_at", null).gte("sale_date", weekSinceDate)
      .in("status", ["livre", "picked_up"]);
    const weekGains = (weekSales ?? []).reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);

    return {
      total: s.length,
      delivered: livre.length,
      cancelled: annule,
      gains_total: gains,
      weekly_total: weekGains - 8000,
    };
  });

// V6 — Transfert TOTAL de données d'un compte source vers un compte cible (admin only).
// Réassigne toutes les ventes (assistant_id, created_by, delivered_by, etc.) + historique + payouts.
// Pas de duplication : simple UPDATE.
export const transferAccountData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    sourceId: z.string().uuid(),
    targetId: z.string().uuid(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    if (!(await isAdmin(supabase, userId))) throw new Error("Admin only");
    if (data.sourceId === data.targetId) throw new Error("Compte source et cible identiques.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: targetProfile } = await (supabaseAdmin as any)
      .from("profiles").select("full_name,email").eq("id", data.targetId).maybeSingle();
    const targetName = targetProfile?.full_name || targetProfile?.email || null;

    // Reassign sales
    const upds = [
      { field: "assistant_id" },
      { field: "created_by" },
      { field: "delivered_by" },
      { field: "assigned_to" },
    ];
    let salesUpdated = 0;
    for (const u of upds) {
      const { count } = await (supabaseAdmin as any)
        .from("sales").update({ [u.field]: data.targetId }, { count: "exact" })
        .eq(u.field, data.sourceId).select("id", { count: "exact", head: true });
      salesUpdated += count ?? 0;
    }
    // Refresh assistant_name snapshot on rows now owned by target
    await (supabaseAdmin as any).from("sales")
      .update({ assistant_name: targetName })
      .eq("assistant_id", data.targetId);

    // Reassign history + payouts + push subs
    await (supabaseAdmin as any).from("history")
      .update({ user_id: data.targetId }).eq("user_id", data.sourceId);
    await (supabaseAdmin as any).from("assistant_payouts")
      .update({ assistant_id: data.targetId }).eq("assistant_id", data.sourceId);
    await (supabaseAdmin as any).from("push_subscriptions")
      .update({ user_id: data.targetId }).eq("user_id", data.sourceId);

    await logHistory(supabase, userId, {
      entity_type: "account", entity_id: data.sourceId, action: "account_transferred",
      details: { from: data.sourceId, to: data.targetId, sales_touched: salesUpdated },
    });
    return { ok: true, sales_touched: salesUpdated };
  });
