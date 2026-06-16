import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const RANGES = { "7": 7, "30": 30, "90": 90, "180": 180, "365": 365 } as const;

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ range: z.enum(["7", "30", "90", "180", "365"]).default("30") }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    // V5 — admin-only dashboard
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) {
      throw new Error("Access denied");
    }
    const days = RANGES[data.range];
    const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
      .toISOString().slice(0, 10);


    const [{ data: sales }, { data: expenses }, oi] = await Promise.all([
      // Source unique de vérité : sale_date (date métier, gère l'antidatage)
      (supabase as any).from("sales").select("status,amount,supplier_price,assistant_gain,sale_date")
        .gte("sale_date", sinceDate).is("deleted_at", null),
      supabase.from("expenses").select("amount,date")
        .gte("date", sinceDate).is("deleted_at", null),
      (supabase as any).from("other_income").select("amount,date")
        .gte("date", sinceDate).is("deleted_at", null),
    ]);

    const s = sales ?? [];
    const total = s.length;
    const livre = s.filter((x: any) => x.status === "livre" || x.status === "picked_up");
    const pickedUp = s.filter((x: any) => x.status === "picked_up").length;
    const annule = s.filter((x: any) => x.status === "annule").length;
    // Per spec: global profit = (profit vente - assistant_gain)
    const profitFromSales = livre.reduce((acc: number, x: any) =>
      acc + (Number(x.amount) - Number(x.supplier_price) - Number(x.assistant_gain || 0)), 0);
    const otherIncomeTotal = (oi.data ?? []).reduce((a: number, e: any) => a + Number(e.amount), 0);
    const profit = profitFromSales + otherIncomeTotal;
    const totalExpenses = (expenses ?? []).reduce((a: number, e: any) => a + Number(e.amount), 0);

    return {
      total_sales: total,
      delivered: livre.length,
      picked_up: pickedUp,
      cancelled: annule,
      profit,
      other_income: otherIncomeTotal,
      expenses: totalExpenses,
      savings: profit - totalExpenses,
    };
  });

// Admin view of per-assistant performance.
export const getAssistantsOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: assistantRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (assistantRoles ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [];
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id,full_name,email,status,deleted_at").in("id", ids);
    const list = (profiles ?? []).filter((p: any) => !p.deleted_at);
    const out: any[] = [];
    for (const p of list) {
      const { data: sales } = await supabaseAdmin
        .from("sales").select("status,amount,supplier_price,assistant_gain")
        .eq("assistant_id", p.id).is("deleted_at", null);
      const total = sales?.length ?? 0;
      const livre = (sales ?? []).filter((x: any) => x.status === "livre" || x.status === "picked_up");
      const cancelled = (sales ?? []).filter((x: any) => x.status === "annule").length;
      const gains = livre.reduce((s: number, x: any) => s + Number(x.assistant_gain || 0), 0);
      const profit = livre.reduce((s: number, x: any) =>
        s + (Number(x.amount) - Number(x.supplier_price) - Number(x.assistant_gain || 0)), 0);
      out.push({
        id: p.id, full_name: p.full_name, email: p.email, status: p.status,
        total, delivered: livre.length, cancelled, gains, profit,
      });
    }
    return out;
  });
