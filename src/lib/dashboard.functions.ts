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
    const { supabase } = context;
    const days = RANGES[data.range];
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: sales }, { data: expenses }] = await Promise.all([
      supabase.from("sales").select("status,amount,supplier_price,created_at,delivered_at")
        .gte("created_at", since).is("deleted_at", null),
      supabase.from("expenses").select("amount,date")
        .gte("date", since.slice(0, 10)).is("deleted_at", null),
    ]);

    const s = sales ?? [];
    const total = s.length;
    const livre = s.filter((x: any) => x.status === "livre");
    const annule = s.filter((x: any) => x.status === "annule").length;
    const profit = livre.reduce((acc: number, x: any) => acc + (Number(x.amount) - Number(x.supplier_price)), 0);
    const totalExpenses = (expenses ?? []).reduce((a: number, e: any) => a + Number(e.amount), 0);

    return {
      total_sales: total,
      delivered: livre.length,
      cancelled: annule,
      profit,
      expenses: totalExpenses,
      savings: profit - totalExpenses,
    };
  });
