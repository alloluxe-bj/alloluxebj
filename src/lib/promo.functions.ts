import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getHolidayPromo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("app_settings").select("value").eq("key", "holiday_promo").maybeSingle();
    if (error) throw new Error("Impossible de lire la promotion.");
    return { active: Boolean(data?.value && typeof data.value === "object" && !Array.isArray(data.value) && data.value.active === true) };
  });

export const setHolidayPromo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ active: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !admin) throw new Error("Seul l’admin peut modifier la promotion.");
    const { error } = await context.supabase.from("app_settings").update({ value: { active: data.active }, updated_by: context.userId }).eq("key", "holiday_promo");
    if (error) throw new Error("La promotion n’a pas pu être enregistrée.");
    return { active: data.active };
  });
