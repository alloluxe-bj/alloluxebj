// V6 — Assistant payouts (paiements hebdomadaires).
// Formule : gain_brut = profit_semaine * 0.4, gain_net = gain_brut - 8000 (prélèvement pub Facebook)
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { WEEKLY_DEDUCTION } from "./config";

// Compute Monday of current week (FR ISO)
function currentWeekBounds(base: Date = new Date()): { start: string; end: string } {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  d.setDate(d.getDate() - day);
  const end = new Date(d); end.setDate(end.getDate() + 6);
  return { start: d.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

async function computeWeekPayout(supabaseAdmin: any, assistantId: string, weekStart: string, weekEnd: string) {
  const { data: sales } = await supabaseAdmin
    .from("sales")
    .select("amount,supplier_price,status,sale_date")
    .eq("assistant_id", assistantId)
    .is("deleted_at", null)
    .gte("sale_date", weekStart).lte("sale_date", weekEnd)
    .in("status", ["livre", "picked_up"]);
  const profit_total = (sales ?? []).reduce(
    (a: number, s: any) => a + Math.max(0, Number(s.amount) - Number(s.supplier_price)), 0,
  );
  const gain_brut = Math.round(profit_total * 0.4);
  const deduction = WEEKLY_DEDUCTION;
  const gain_net = Math.max(0, gain_brut - deduction);
  return { profit_total, gain_brut, deduction, gain_net, sales_count: (sales ?? []).length };
}

// Assistant reads their own week (current) OR admin reads any
export const getAssistantWeekPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    assistantId: z.string().uuid(),
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const isAdmin = (roles ?? []).some((r: any) => r.role === "admin");
    if (!isAdmin && data.assistantId !== userId) throw new Error("Non autorisé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bounds = data.weekStart
      ? { start: data.weekStart, end: new Date(new Date(data.weekStart).getTime() + 6 * 86400000).toISOString().slice(0, 10) }
      : currentWeekBounds();
    const live = await computeWeekPayout(supabaseAdmin, data.assistantId, bounds.start, bounds.end);
    // Existing payout row (locked if paid)
    const { data: existing } = await supabaseAdmin.from("assistant_payouts")
      .select("*").eq("assistant_id", data.assistantId).eq("week_start", bounds.start).maybeSingle();
    return {
      week_start: bounds.start,
      week_end: bounds.end,
      live,
      payout: existing ?? null,
    };
  });

// Admin marks a week paid — snapshots current computed values (locks them).
export const markPayoutPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    assistantId: z.string().uuid(),
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const weekEnd = new Date(new Date(data.weekStart).getTime() + 6 * 86400000).toISOString().slice(0, 10);
    const snap = await computeWeekPayout(supabaseAdmin, data.assistantId, data.weekStart, weekEnd);
    const payload = {
      assistant_id: data.assistantId,
      week_start: data.weekStart,
      week_end: weekEnd,
      profit_total: snap.profit_total,
      gain_brut: snap.gain_brut,
      deduction: snap.deduction,
      gain_net: snap.gain_net,
      paid_at: new Date().toISOString(),
      paid_by: userId,
    };
    const { error } = await supabaseAdmin.from("assistant_payouts")
      .upsert(payload, { onConflict: "assistant_id,week_start" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Assistant (or admin) downloads receipt data — only if paid.
export const getPayoutReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    assistantId: z.string().uuid(),
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const isAdmin = (roles ?? []).some((r: any) => r.role === "admin");
    if (!isAdmin && data.assistantId !== userId) throw new Error("Non autorisé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: p } = await supabaseAdmin.from("assistant_payouts")
      .select("*").eq("assistant_id", data.assistantId).eq("week_start", data.weekStart).maybeSingle();
    if (!p || !p.paid_at) throw new Error("Aucun paiement enregistré pour cette semaine.");
    const { data: prof } = await supabaseAdmin.from("profiles")
      .select("full_name,email").eq("id", data.assistantId).maybeSingle();
    return {
      assistant_name: prof?.full_name || prof?.email || "Assistant",
      week_start: p.week_start,
      week_end: p.week_end,
      profit_total: Number(p.profit_total),
      gain_brut: Number(p.gain_brut),
      deduction: Number(p.deduction),
      gain_net: Number(p.gain_net),
      paid_at: p.paid_at,
    };
  });

// List all assistants (admin) — used for beneficiary picker & transfer UI.
export const listAssistants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const myRoles = (roles ?? []).map((r: any) => r.role);
    if (!myRoles.includes("admin") && !myRoles.includes("assistant")) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: aRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (aRoles ?? []).map((r: any) => r.user_id);
    if (!ids.length) return [];
    const { data: profs } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,status,deleted_at").in("id", ids);
    return (profs ?? [])
      .filter((p: any) => !p.deleted_at && p.status === "approved")
      .map((p: any) => ({ id: p.id, full_name: p.full_name, email: p.email }));
  });
