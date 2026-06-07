import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function getRole(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r: any) => r.role);
  if (roles.includes("admin")) return "admin";
  if (roles.includes("assistant")) return "assistant";
  if (roles.includes("delivery")) return "delivery";
  return null;
}

export const listCustomArticles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const role = await getRole(supabase, userId);
    const { data, error } = await (supabase as any)
      .from("custom_articles").select("*").order("name", { ascending: true });
    if (error) throw new Error(error.message);
    if (role !== "admin") {
      return (data ?? []).map((r: any) => ({ ...r, supplier_price: null }));
    }
    return data ?? [];
  });

export const createCustomArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      name: z.string().trim().min(1).max(80),
      dimension: z.string().trim().max(60).optional().default(""),
      supplier_price: z.number().nonnegative().optional().default(0),
      category: z.string().trim().max(40).optional().nullable(),
      quantity: z.number().int().positive().optional().nullable(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await getRole(supabase, userId);
    if (role !== "admin" && role !== "assistant") {
      throw new Error("Non autorisé.");
    }
    const dim = data.dimension || "";
    const { data: existing } = await (supabase as any).from("custom_articles")
      .select("id").eq("name", data.name).eq("dimension", dim).maybeSingle();
    if (existing) {
      throw new Error("Cet article existe déjà. Veuillez le sélectionner dans la liste.");
    }
    const { data: row, error } = await (supabase as any).from("custom_articles").insert({
      name: data.name, dimension: dim,
      supplier_price: data.supplier_price,
      category: data.category ?? null,
      quantity: data.quantity ?? null,
      created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "custom_article", entity_id: row!.id, action: "created",
      details: { name: data.name, dimension: dim, category: data.category ?? null },
      user_id: userId,
    });
    return { id: row!.id };
  });
