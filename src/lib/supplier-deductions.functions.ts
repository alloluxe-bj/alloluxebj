import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isValidSaleDate } from "./sale-date";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);

  if (error) throw new Error(error.message);

  if (!(data ?? []).some((r: any) => r.role === "admin")) {
    throw new Error("Admin only");
  }
}

const deductionInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    amount: z.number().int().positive(),
    date: z.string().refine(isValidSaleDate, "Date invalide"),
    kind: z
      .enum(["credit_purchase", "driver_payment", "other"])
      .default("other"),
    quantity: z.number().int().positive().nullable().optional(),
    driver_phone: z
      .string()
      .trim()
      .max(30)
      .nullable()
      .optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "credit_purchase" && !data.quantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "La quantité est obligatoire pour un achat à crédit.",
      });
    }

    if (data.kind === "driver_payment") {
      const phone = data.driver_phone ?? "";
      const digits = phone.replace(/\D/g, "");

      if (!phone || digits.length < 8 || digits.length > 15) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["driver_phone"],
          message: "Un numéro de livreur valide est obligatoire.",
        });
      }
    }
  });

export const listSupplierDeductions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    await assertAdmin(supabase, userId);

    const { data, error } = await (supabase as any)
      .from("supplier_deductions")
      .select(
        "id,title,amount,date,note,kind,quantity,driver_phone,created_at",
      )
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("id", { ascending: false })
      .limit(500);

    if (error) throw new Error(error.message);

    return data ?? [];
  });

export const createSupplierDeduction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => deductionInput.parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;

    await assertAdmin(supabase, userId);

    const { data: row, error } = await (supabase as any)
      .from("supplier_deductions")
      .insert({
        title: data.title,
        amount: data.amount,
        date: data.date,
        kind: data.kind,
        quantity: data.quantity ?? null,
        driver_phone: data.driver_phone?.trim() || null,
        note: data.note?.trim() || null,
        created_by: userId,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    await supabase.from("history").insert({
      entity_type: "supplier_deduction",
      entity_id: row.id,
      action: "created",
      details: {
        title: data.title,
        amount: data.amount,
        date: data.date,
        kind: data.kind,
        quantity: data.quantity ?? null,
        driver_phone: data.driver_phone ?? null,
        note: data.note ?? null,
      },
      user_id: userId,
    });

    return { id: row.id as string };
  });

export const softDeleteSupplierDeduction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;

    await assertAdmin(supabase, userId);

    const { error } = await (supabase as any)
      .from("supplier_deductions")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.id)
      .is("deleted_at", null);

    if (error) throw new Error(error.message);

    await supabase.from("history").insert({
      entity_type: "supplier_deduction",
      entity_id: data.id,
      action: "deleted",
      user_id: userId,
    });

    return { ok: true };
  });
