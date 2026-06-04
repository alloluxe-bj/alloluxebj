import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Returns delivered sales of the last 6 days, ready to be exported.
// Excludes prix fournisseur from the output. Excludes deleted + non-livré.
export const exportLivredLast6Days = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin only");
    const since = new Date(Date.now() - 6 * 86400000).toISOString();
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
