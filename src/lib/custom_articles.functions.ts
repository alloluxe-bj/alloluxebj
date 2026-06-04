import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listCustomArticles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await (supabase as any)
      .from("custom_articles").select("*").order("name", { ascending: true });
    if (error) throw new Error(error.message);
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
    // Prevent duplicates manually for clearer error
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
