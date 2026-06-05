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
    // Strip supplier_price for non-admin users; server resolves price on insert.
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
      dimension: z.string().trim().min(1).max(60),
      supplier_price: z.number().nonnegative(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const role = await getRole(supabase, userId);
    if (role !== "admin") throw new Error("Seul l'admin peut ajouter au catalogue.");
    const { data: existing } = await (supabase as any).from("custom_articles")
      .select("id").eq("name", data.name).eq("dimension", data.dimension).maybeSingle();
    if (existing) throw new Error("Cet article existe déjà.");
    const { data: row, error } = await (supabase as any).from("custom_articles").insert({
      name: data.name, dimension: data.dimension,
      supplier_price: data.supplier_price, created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "custom_article", entity_id: row!.id, action: "created",
      details: { name: data.name, dimension: data.dimension }, user_id: userId,
    });
    return { id: row!.id };
  });
