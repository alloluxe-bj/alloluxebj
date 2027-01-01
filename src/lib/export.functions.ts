
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isValidSaleDate } from "./sale-date";

// Date métier selon le fuseau horaire du Bénin.
function todayBenin(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Porto-Novo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// Début des sept derniers jours calendaires au Bénin.
function sinceDate7d(): string {
  const today = todayBenin();
  const [year, month, day] = today.split("-").map(Number);

  return new Date(
    Date.UTC(year, month - 1, day - 7),
  ).toISOString().slice(0, 10);
}

// V6 — profit fournisseur = amount - supplier_price.
// Les gains équipe restent visibles uniquement dans le dashboard interne.
function supplierProfit(s: any): number {
  return Number(s.amount) - Number(s.supplier_price);
}

// Format commun des déductions fournisseur.
function mapDeduction(d: any) {
  return {
    id: d.id as string,
    title: d.title as string,
    amount: Number(d.amount),
    date: d.date as string,
    kind: (d.kind ?? "other") as
      | "credit_purchase"
      | "driver_payment"
      | "other",
    quantity: d.quantity == null ? null : Number(d.quantity),
    driver_phone: (d.driver_phone ?? null) as string | null,
    note: (d.note ?? null) as string | null,
    created_at: (d.created_at ?? undefined) as string | undefined,
  };
}

const DEDUCTION_SELECT =
  "id,title,amount,date,note,kind,quantity,driver_phone,created_at";

// Delivered sales — 7 derniers jours selon sale_date.
export const exportLivredLast7Days = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    if (!(roles ?? []).some((r: any) => r.role === "admin")) {
      throw new Error("Admin only");
    }

    const since = sinceDate7d();
    const end = todayBenin();

    const { data, error } = await (supabase as any)
      .from("sales")
      .select("article,dimension,color,amount,supplier_price,sale_date")
      .eq("status", "livre")
      .is("deleted_at", null)
      .gte("sale_date", since)
      .lte("sale_date", end)
      .order("sale_date", { ascending: false });

    if (error) throw new Error(error.message);

    return (data ?? []).map((s: any) => ({
      article: s.article,
      dimension: s.dimension,
      color: s.color,
      date: s.sale_date,
      amount: Number(s.amount),
      profit: supplierProfit(s),
    }));
  });

export const exportLivredLast6Days = exportLivredLast7Days;

// Weekly report — delivered + picked-up + deductions.
export const exportWeeklyReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    const allowed = (roles ?? []).some(
      (r: any) => r.role === "admin" || r.role === "supplier",
    );

    if (!allowed) throw new Error("Non autorisé");

    const { supabaseAdmin } = await import(
      "@/integrations/supabase/client.server"
    );

    const since = sinceDate7d();
    const end = todayBenin();

    const { data: livred, error: livredError } = await (
      supabaseAdmin as any
    )
      .from("sales")
      .select(
        "article,dimension,color,amount,supplier_price,sale_date,client_phone",
      )
      .eq("status", "livre")
      .is("deleted_at", null)
      .gte("sale_date", since)
      .lte("sale_date", end)
      .order("sale_date", { ascending: false });

    if (livredError) throw new Error(livredError.message);

    const { data: pickedUp, error: pickedUpError } = await (
      supabaseAdmin as any
    )
      .from("sales")
      .select(
        "article,dimension,color,amount,supplier_price,sale_date,client_phone",
      )
      .eq("status", "picked_up")
      .is("deleted_at", null)
      .gte("sale_date", since)
      .lte("sale_date", end)
      .order("sale_date", { ascending: false });

    if (pickedUpError) throw new Error(pickedUpError.message);

    // Les déductions sont sélectionnées selon leur date effective.
    // created_at est uniquement conservé comme information d'audit.
    const { data: deductions, error: deductionsError } = await (
      supabaseAdmin as any
    )
      .from("supplier_deductions")
      .select(DEDUCTION_SELECT)
      .is("deleted_at", null)
      .gte("date", since)
      .lte("date", end)
      .order("date", { ascending: true })
      .order("id", { ascending: true });

    if (deductionsError) throw new Error(deductionsError.message);

    const mapRow = (s: any) => ({
      article: s.article as string,
      dimension: s.dimension as string,
      color: (s.color ?? "") as string,
      date: (s.sale_date ?? "") as string,
      client_phone: (s.client_phone ?? "") as string,
      amount: Number(s.amount),
      profit: supplierProfit(s),
    });

    return {
      start: since,
      end,
      delivered: (livred ?? []).map(mapRow),
      pickedUp: (pickedUp ?? []).map(mapRow),
      deductions: (deductions ?? []).map(mapDeduction),
    };
  });

// Supplier-facing weekly total.
export const getSupplierWeeklyTotal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    const allowed = (roles ?? []).some(
      (r: any) => r.role === "supplier" || r.role === "admin",
    );

    if (!allowed) throw new Error("Non autorisé");

    const { supabaseAdmin } = await import(
      "@/integrations/supabase/client.server"
    );

    const since = sinceDate7d();
    const end = todayBenin();

    const { data: sales, error } = await (supabaseAdmin as any)
      .from("sales")
      .select("amount,supplier_price,status")
      .is("deleted_at", null)
      .gte("sale_date", since)
      .lte("sale_date", end)
      .in("status", ["livre", "picked_up"]);

    if (error) throw new Error(error.message);

    const total = (sales ?? []).reduce(
      (a: number, x: any) => a + supplierProfit(x),
      0,
    );

    return { total };
  });

// Custom period — delivered + picked-up + deductions.
export const exportPeriodReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { start: string; end: string }) => {
    if (!data?.start || !data?.end) {
      throw new Error("start & end requis (YYYY-MM-DD)");
    }

    if (
      !isValidSaleDate(data.start) ||
      !isValidSaleDate(data.end)
    ) {
      throw new Error("Dates invalides (YYYY-MM-DD)");
    }

    if (data.start > data.end) {
      throw new Error("Date de début après la date de fin");
    }

    return data;
  })
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;

    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    if (!(roles ?? []).some((r: any) => r.role === "admin")) {
      throw new Error("Admin only");
    }

    const { supabaseAdmin } = await import(
      "@/integrations/supabase/client.server"
    );

    const { data: livred, error: livredError } = await (
      supabaseAdmin as any
    )
      .from("sales")
      .select(
        "article,dimension,color,amount,supplier_price,sale_date,client_phone",
      )
      .eq("status", "livre")
      .is("deleted_at", null)
      .gte("sale_date", data.start)
      .lte("sale_date", data.end)
      .order("sale_date", { ascending: false });

    if (livredError) throw new Error(livredError.message);

    const { data: pickedUp, error: pickedUpError } = await (
      supabaseAdmin as any
    )
      .from("sales")
      .select(
        "article,dimension,color,amount,supplier_price,sale_date,client_phone",
      )
      .eq("status", "picked_up")
      .is("deleted_at", null)
      .gte("sale_date", data.start)
      .lte("sale_date", data.end)
      .order("sale_date", { ascending: false });

    if (pickedUpError) throw new Error(pickedUpError.message);

    // Récupération des déductions pour la période personnalisée.
    const { data: deductions, error: deductionsError } = await (
      supabaseAdmin as any
    )
      .from("supplier_deductions")
      .select(DEDUCTION_SELECT)
      .is("deleted_at", null)
      .gte("date", data.start)
      .lte("date", data.end)
      .order("date", { ascending: true })
      .order("id", { ascending: true });

    if (deductionsError) throw new Error(deductionsError.message);

    const mapRow = (s: any) => ({
      article: s.article as string,
      dimension: s.dimension as string,
      color: (s.color ?? "") as string,
      date: (s.sale_date ?? "") as string,
      client_phone: (s.client_phone ?? "") as string,
      amount: Number(s.amount),
      profit: supplierProfit(s),
    });

    return {
      start: data.start,
      end: data.end,
      delivered: (livred ?? []).map(mapRow),
      pickedUp: (pickedUp ?? []).map(mapRow),
      deductions: (deductions ?? []).map(mapDeduction),
    };
  });
