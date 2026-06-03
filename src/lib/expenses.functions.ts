import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const listExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("expenses").select("*").order("date", { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({
      title: z.string().trim().min(1).max(120),
      amount: z.number().nonnegative(),
      date: z.string().optional(),
      note: z.string().max(500).optional(),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase.from("expenses").insert({
      title: data.title,
      amount: data.amount,
      date: data.date || new Date().toISOString().slice(0, 10),
      note: data.note || null,
      created_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabase.from("history").insert({
      entity_type: "expense", entity_id: row!.id, action: "created",
      details: { title: data.title, amount: data.amount }, user_id: userId,
    });
    return { id: row!.id };
  });
