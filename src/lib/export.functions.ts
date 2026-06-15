import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// 7-day window helpers
function since7d(): string {
  return new Date(Date.now() - 7 * 86400000).toISOString();
}

// Returns delivered sales of the last 7 days, ready to be exported.
// Excludes prix fournisseur from the output. Excludes deleted + non-livré.
export const exportLivredLast7Days = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const since = since7d();
    const { data, error } = await supabase
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,delivered_at")
      .eq("status", "livre")
      .is("deleted_at", null)
      .gte("delivered_at", since)
      .order("delivered_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((s: any) => ({
      article: s.article,
      dimension: s.dimension,
      color: s.color,
      date: s.delivered_at,
      amount: Number(s.amount),
      profit: Number(s.amount) - Number(s.supplier_price) - Number(s.assistant_gain || 0),
    }));
  });

// Back-compat alias (older callers still use the 6-day name)
export const exportLivredLast6Days = exportLivredLast7Days;

// Full weekly export: livrées + retirées + total gains équipe (last 7 days).
export const exportWeeklyReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = since7d();

    const { data: livred } = await supabaseAdmin
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,delivered_at,client_phone")
      .eq("status", "livre").is("deleted_at", null).gte("delivered_at", since)
      .order("delivered_at", { ascending: false });

    const { data: pickedUp } = await supabaseAdmin
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,assistant_gain,delivered_at,client_phone")
      .eq("status", "picked_up").is("deleted_at", null).gte("delivered_at", since)
      .order("delivered_at", { ascending: false });

    // Team gains (assistants) — week
    const { data: assistantRoles } = await supabaseAdmin
      .from("user_roles").select("user_id").eq("role", "assistant" as any);
    const ids = (assistantRoles ?? []).map((r: any) => r.user_id);
    const teamGains: { full_name: string; week_gains: number; week_sales: number }[] = [];
    let weekTotal = 0;
    if (ids.length) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles").select("id,full_name,status,deleted_at").in("id", ids);
      const active = (profiles ?? []).filter((p: any) => p.status === "approved" && !p.deleted_at);
      for (const p of active) {
        const { data: wk } = await supabaseAdmin
          .from("sales").select("assistant_gain,status")
          .eq("assistant_id", p.id).is("deleted_at", null)
          .gte("delivered_at", since).in("status", ["livre", "picked_up"]);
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
      date: (s.delivered_at ?? "") as string,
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
