import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// 7-day window (date métier — sale_date)
function sinceDate7d(): string {
  return new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
}

// Returns delivered sales of the last 7 days (by sale_date), ready to be exported.
export const exportLivredLast7Days = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const since = sinceDate7d();
    const { data, error } = await (supabase as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,sale_date")
      .eq("status", "livre")
      .is("deleted_at", null)
      .gte("sale_date", since)
      .order("sale_date", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((s: any) => ({
      article: s.article,
      dimension: s.dimension,
      color: s.color,
      date: s.sale_date,
      amount: Number(s.amount),
      profit: Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0),
    }));
  });

// Back-compat alias
export const exportLivredLast6Days = exportLivredLast7Days;

// Full weekly export — by sale_date (date métier).
// Returns delivered + picked-up sales + team gains (admin only).
export const exportWeeklyReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = sinceDate7d();

    const { data: livred } = await (supabaseAdmin as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,sale_date,client_phone")
      .eq("status", "livre").is("deleted_at", null).gte("sale_date", since)
      .order("sale_date", { ascending: false });

    const { data: pickedUp } = await (supabaseAdmin as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,sale_date,client_phone")
      .eq("status", "picked_up").is("deleted_at", null).gte("sale_date", since)
      .order("sale_date", { ascending: false });

    // Team gains (assistants) — week, by sale_date
    const { data: assistantRoles } = await (supabaseAdmin as any)
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (assistantRoles ?? []).map((r: any) => r.user_id);
    const teamGains: { full_name: string; week_gains: number; week_sales: number }[] = [];
    let weekTotal = 0;
    if (ids.length) {
      const { data: profiles } = await (supabaseAdmin as any)
        .from("profiles").select("id,full_name,status,deleted_at").in("id", ids);
      const active = (profiles ?? []).filter((p: any) => p.status === "approved" && !p.deleted_at);
      for (const p of active) {
        const { data: wk } = await (supabaseAdmin as any)
          .from("sales").select("assistant_gain,status")
          .eq("assistant_id", p.id).is("deleted_at", null)
          .gte("sale_date", since).in("status", ["livre", "picked_up"]);
        const gains = (wk ?? []).reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);
        weekTotal += gains;
        teamGains.push({ full_name: (p.full_name ?? "") as string, week_gains: gains, week_sales: (wk ?? []).length });
      }
      teamGains.sort((a, b) => b.week_gains - a.week_gains);
    }

    const mapRow = (s: any) => ({
      article: s.article as string,
      dimension: s.dimension as string,
      color: (s.color ?? "") as string,
      date: (s.sale_date ?? "") as string,
      client_phone: (s.client_phone ?? "") as string,
      amount: Number(s.amount),
      profit: Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0),
    });

    return {
      delivered: (livred ?? []).map(mapRow),
      pickedUp: (pickedUp ?? []).map(mapRow),
      teamGains,
      teamWeekTotal: weekTotal,
    };
  });

// Supplier-facing weekly total (single global number).
// Inclut : profits livrés + profits retirés + gains équipe (semaine).
// Le fournisseur ne voit AUCUN détail interne — uniquement un total global.
export const getSupplierWeeklyTotal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const allowed = (roles ?? []).some((r: any) => r.role === "supplier" || r.role === "admin");
    if (!allowed) throw new Error("Non autorisé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = sinceDate7d();

// Custom period export (admin only) — by sale_date.
// Additive: does NOT modify the 7-day system.
export const exportPeriodReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { start: string; end: string }) => {
    if (!data?.start || !data?.end) throw new Error("start & end requis (YYYY-MM-DD)");
    if (data.start > data.end) throw new Error("Date de début après la date de fin");
    return data;
  })
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: livred } = await (supabaseAdmin as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,sale_date,client_phone")
      .eq("status", "livre").is("deleted_at", null)
      .gte("sale_date", data.start).lte("sale_date", data.end)
      .order("sale_date", { ascending: false });

    const { data: pickedUp } = await (supabaseAdmin as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,sale_date,client_phone")
      .eq("status", "picked_up").is("deleted_at", null)
      .gte("sale_date", data.start).lte("sale_date", data.end)
      .order("sale_date", { ascending: false });

    const { data: assistantRoles } = await (supabaseAdmin as any)
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (assistantRoles ?? []).map((r: any) => r.user_id);
    const teamGains: { full_name: string; week_gains: number; week_sales: number }[] = [];
    let weekTotal = 0;
    if (ids.length) {
      const { data: profiles } = await (supabaseAdmin as any)
        .from("profiles").select("id,full_name,status,deleted_at").in("id", ids);
      const active = (profiles ?? []).filter((p: any) => p.status === "approved" && !p.deleted_at);
      for (const p of active) {
        const { data: wk } = await (supabaseAdmin as any)
          .from("sales").select("assistant_gain,status")
          .eq("assistant_id", p.id).is("deleted_at", null)
          .gte("sale_date", data.start).lte("sale_date", data.end)
          .in("status", ["livre", "picked_up"]);
        const gains = (wk ?? []).reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);
        weekTotal += gains;
        teamGains.push({ full_name: (p.full_name ?? "") as string, week_gains: gains, week_sales: (wk ?? []).length });
      }
      teamGains.sort((a, b) => b.week_gains - a.week_gains);
    }

    const mapRow = (s: any) => ({
      article: s.article as string,
      dimension: s.dimension as string,
      color: (s.color ?? "") as string,
      date: (s.sale_date ?? "") as string,
      client_phone: (s.client_phone ?? "") as string,
      amount: Number(s.amount),
      profit: Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0),
    });

    return {
      start: data.start,
      end: data.end,
      delivered: (livred ?? []).map(mapRow),
      pickedUp: (pickedUp ?? []).map(mapRow),
      teamGains,
      teamWeekTotal: weekTotal,
    };
  });


    const { data: sales } = await (supabaseAdmin as any)
      .from("sales").select("amount,supplier_price,assistant_gain,status")
      .is("deleted_at", null).gte("sale_date", since)
      .in("status", ["livre", "picked_up"]);
    const deliveredProfit = (sales ?? []).reduce((a: number, x: any) =>
      a + (Number(x.amount) - Number(x.supplier_price) - Number(x.assistant_gain || 0)), 0);
    const teamGains = (sales ?? []).reduce((a: number, x: any) => a + Number(x.assistant_gain || 0), 0);
    // Total global = bénéfice net + part assistants (incluse silencieusement)
    return { total: deliveredProfit + teamGains };
  });
