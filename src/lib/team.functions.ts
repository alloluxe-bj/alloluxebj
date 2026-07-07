// V6 — Team stats (admin/assistant). Weekly profit + 40% gain + 8000 déduction + payout status.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WEEKLY_DEDUCTION } from "./config";

function currentWeekBounds(): { start: string; end: string } {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  const end = new Date(d); end.setDate(end.getDate() + 6);
  return { start: d.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export const getTeamStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const myRoles = (roles ?? []).map((r: any) => r.role);
    if (!myRoles.includes("admin") && !myRoles.includes("assistant")) throw new Error("Non autorisé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: assistantRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (assistantRoles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return { members: [], week_total: 0, week_start: currentWeekBounds().start, week_end: currentWeekBounds().end };

    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,status,deleted_at").in("id", ids);
    const active = (profiles ?? []).filter((p: any) => !p.deleted_at && p.status === "approved");
    const { start: weekStart, end: weekEnd } = currentWeekBounds();

    // Fetch all week payouts once
    const { data: allPayouts } = await supabaseAdmin
      .from("assistant_payouts").select("*")
      .eq("week_start", weekStart)
      .in("assistant_id", active.map((p: any) => p.id));

    const members: any[] = [];
    let weekTotal = 0;
    for (const p of active) {
      const { data: weekSales } = await (supabaseAdmin as any)
        .from("sales").select("status,amount,supplier_price,sale_date")
        .eq("assistant_id", p.id).is("deleted_at", null)
        .gte("sale_date", weekStart).lte("sale_date", weekEnd)
        .in("status", ["livre", "picked_up"]);
      const wk = weekSales ?? [];
      const wkCount = wk.length;
      const wkProfit = wk.reduce((a: number, x: any) =>
        a + Math.max(0, Number(x.amount) - Number(x.supplier_price)), 0);
      const wkAmount = wk.reduce((a: number, x: any) => a + Number(x.amount || 0), 0);
      const gainBrut = Math.round(wkProfit * 0.4);
      const deduction = WEEKLY_DEDUCTION;
      const gainNet = Math.max(0, gainBrut - deduction);

      const { data: allSales } = await (supabaseAdmin as any)
        .from("sales").select("status")
        .eq("assistant_id", p.id).is("deleted_at", null);
      const totalLivre = (allSales ?? []).filter((x: any) => x.status === "livre" || x.status === "picked_up").length;

      const payout = (allPayouts ?? []).find((x: any) => x.assistant_id === p.id) ?? null;
      weekTotal += gainNet;
      members.push({
        id: p.id, full_name: p.full_name, email: p.email,
        week_sales: wkCount,
        week_amount: wkAmount,
        week_profit: wkProfit,
        gain_brut: gainBrut,
        deduction,
        gain_net: gainNet,
        // Legacy fields kept for back-compat
        week_gains: gainNet,
        total_sales: totalLivre,
        total_gains: 0,
        paid: !!(payout && payout.paid_at),
        payout,
      });
    }
    members.sort((a, b) => b.gain_net - a.gain_net);
    return { members, week_total: weekTotal, week_start: weekStart, week_end: weekEnd };
  });


// Admin: 7-day series + top 3 assistants this week.
export const getAdminWeeklyChart = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 7 * 86400000);
    const sinceIso = since.toISOString();
    const { data: sales } = await supabaseAdmin
      .from("sales").select("amount,supplier_price,assistant_gain,delivered_at,assistant_id,status")
      .in("status", ["livre", "picked_up"]).is("deleted_at", null).gte("delivered_at", sinceIso);
    const rows = sales ?? [];

    // Build 7-day buckets
    const days: { date: string; label: string; ventes: number; profit: number }[] = [];
    const labels = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      days.push({ date: key, label: labels[d.getDay()], ventes: 0, profit: 0 });
    }
    for (const r of rows) {
      const key = (r.delivered_at as string).slice(0, 10);
      const b = days.find((x) => x.date === key);
      if (!b) continue;
      b.ventes += 1;
      b.profit += Number(r.amount) - Number(r.supplier_price) - Number(r.assistant_gain || 0);
    }

    // Top 3 assistants
    const byAssistant: Record<string, { gains: number; ventes: number }> = {};
    for (const r of rows) {
      const id = r.assistant_id as string;
      if (!id) continue;
      if (!byAssistant[id]) byAssistant[id] = { gains: 0, ventes: 0 };
      byAssistant[id].gains += Number(r.assistant_gain || 0);
      byAssistant[id].ventes += 1;
    }
    const topIds = Object.keys(byAssistant)
      .sort((a, b) => byAssistant[b].gains - byAssistant[a].gains).slice(0, 3);
    let top: any[] = [];
    if (topIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles").select("id,full_name").in("id", topIds);
      top = topIds.map((id) => ({
        id,
        full_name: (profs ?? []).find((p: any) => p.id === id)?.full_name ?? "—",
        ...byAssistant[id],
      }));
    }
    const weekTotal = days.reduce((a, b) => a + b.profit, 0);
    return { days, top, week_total: weekTotal };
  });

// Assistant: 7-day gains series.
export const getAssistantWeeklyChart = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data: sales } = await supabase
      .from("sales").select("assistant_gain,delivered_at,status")
      .eq("assistant_id", userId).is("deleted_at", null)
      .gte("delivered_at", since).in("status", ["livre", "picked_up"]);
    const labels = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
    const days: { date: string; label: string; gains: number; ventes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      days.push({ date: d.toISOString().slice(0, 10), label: labels[d.getDay()], gains: 0, ventes: 0 });
    }
    for (const r of sales ?? []) {
      const key = (r.delivered_at as string).slice(0, 10);
      const b = days.find((x) => x.date === key);
      if (!b) continue;
      b.gains += Number(r.assistant_gain || 0);
      b.ventes += 1;
    }
    const weekGains = days.reduce((a, b) => a + b.gains, 0);
    return { days, week_gains: weekGains };
  });

import { z } from "zod";

// Weekly earnings history for one assistant — buckets sales by ISO week.
export const getAssistantWeeklyHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    assistantId: z.string().uuid(),
    weeks: z.number().int().min(1).max(52).default(12),
  }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const myRoles = (roles ?? []).map((r: any) => r.role);
    if (!myRoles.includes("admin") && !myRoles.includes("assistant")) {
      throw new Error("Non autorisé");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sinceMs = Date.now() - data.weeks * 7 * 86400000;
    const { data: sales } = await supabaseAdmin
      .from("sales")
      .select("assistant_gain,amount,status,delivered_at")
      .eq("assistant_id", data.assistantId)
      .is("deleted_at", null)
      .gte("delivered_at", new Date(sinceMs).toISOString())
      .in("status", ["livre", "picked_up"])
      .order("delivered_at", { ascending: false });

    // Bucket by week starting Monday (FR convention)
    function weekStart(d: Date): Date {
      const x = new Date(d);
      x.setHours(0, 0, 0, 0);
      const day = (x.getDay() + 6) % 7; // 0 = Monday
      x.setDate(x.getDate() - day);
      return x;
    }
    const map = new Map<string, { start: string; end: string; gains: number; amount: number; count: number }>();
    for (const s of sales ?? []) {
      if (!s.delivered_at) continue;
      const start = weekStart(new Date(s.delivered_at as string));
      const key = start.toISOString().slice(0, 10);
      const end = new Date(start); end.setDate(end.getDate() + 6);
      const cur = map.get(key) ?? {
        start: key, end: end.toISOString().slice(0, 10), gains: 0, amount: 0, count: 0,
      };
      cur.gains += Number(s.assistant_gain || 0);
      cur.amount += Number(s.amount || 0);
      cur.count += 1;
      map.set(key, cur);
    }
    const weeks = Array.from(map.values()).sort((a, b) => b.start.localeCompare(a.start));
    return { weeks };
  });
