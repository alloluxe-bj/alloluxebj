import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { canAccessSale, saleMessageMeta } from "./sale-chat.rules";

// ============================================================
// Discussion individuelle par vente.
// Réutilise entièrement le système de messagerie existant :
// une conversation (type "group") est simplement liée à la vente
// via conversations.sale_id (unique). Aucun système parallèle.
// ============================================================


async function getRoles(supabase: any, userId: string): Promise<string[]> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: any) => r.role);
}

/**
 * Ouvre (ou crée) la conversation dédiée à une vente et y ajoute
 * les participants concernés : admin(s), assistant bénéficiaire,
 * livreur assigné, et l'utilisateur courant s'il est autorisé.
 */
export const openSaleConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ saleId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const roles = await getRoles(supabase, userId);
    const { data: sale } = await supabase
      .from("sales")
      .select("id,sale_number,article,dimension,assistant_id,created_by,assigned_to,is_unassigned,status")
      .eq("id", data.saleId)
      .maybeSingle();
    if (!sale) throw new Error("Vente introuvable.");
    if (!canAccessSale(sale, roles, userId)) throw new Error("Non autorisé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let { data: conv } = await (supabaseAdmin as any)
      .from("conversations").select("id").eq("sale_id", data.saleId).maybeSingle();

    if (!conv) {
      const title = `Vente ${sale.sale_number ?? ""}`.trim();
      const { data: created, error } = await (supabaseAdmin as any)
        .from("conversations")
        .insert({ type: "group", title, created_by: userId, sale_id: data.saleId })
        .select("id").single();
      if (error) {
        // Course : une autre requête vient de la créer
        const { data: again } = await (supabaseAdmin as any)
          .from("conversations").select("id").eq("sale_id", data.saleId).maybeSingle();
        if (!again) throw new Error(error.message);
        conv = again;
      } else {
        conv = created;
      }
    }

    // Participants attendus : admins + assistant bénéficiaire + livreur assigné + moi
    const { data: adminRows } = await (supabaseAdmin as any)
      .from("user_roles").select("user_id").in("role", ["admin", "supervisor"]);
    const expected = new Set<string>([
      ...((adminRows ?? []).map((r: any) => r.user_id)),
      userId,
    ]);
    const beneficiary = sale.assistant_id ?? sale.created_by;
    if (beneficiary) expected.add(beneficiary);
    if (sale.assigned_to) expected.add(sale.assigned_to);

    await (supabaseAdmin as any).from("conversation_participants").upsert(
      Array.from(expected).map((u) => ({ conversation_id: conv.id, user_id: u })),
      { onConflict: "conversation_id,user_id", ignoreDuplicates: true },
    );
    // Je réaffiche la conversation si je l'avais masquée
    await (supabaseAdmin as any).from("conversation_participants")
      .update({ hidden_at: null })
      .eq("conversation_id", conv.id).eq("user_id", userId);

    const { data: participants } = await supabaseAdmin.from("profiles").select("id,full_name").in("id", Array.from(expected));
    return { participants: participants ?? [], conversationId: conv.id as string, saleId: data.saleId, title: `Vente ${sale.sale_number ?? ""}`.trim() };
  });

/**
 * Métadonnées de discussion pour une liste de ventes :
 *  - conversation_id (si elle existe déjà)
 *  - unread : compteur INDIVIDUEL de messages non lus pour l'utilisateur courant
 *  - alert  : un livreur a laissé un nouveau message et la livraison
 *             n'est pas encore confirmée (livrée / retirée).
 */
export const listSaleChatMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ saleIds: z.array(z.string().uuid()).max(300) }).parse(i))
  .handler(async ({ context, data }) => {
    const { userId, supabase } = context;
    if (data.saleIds.length === 0) return [];
    const roles = await getRoles(supabase, userId);
    const { data: visibleSales } = await supabase.from("sales").select("id,assistant_id,created_by,assigned_to,status,delivered_at").in("id", data.saleIds);
    const permitted = (visibleSales ?? []).filter((sale) => canAccessSale(sale, roles, userId));
    if (!permitted.length) return [];
    const permittedIds = permitted.map((sale) => sale.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: convs } = await (supabaseAdmin as any)
      .from("conversations").select("id,sale_id").in("sale_id", permittedIds);
    if (!convs || convs.length === 0) return [];
    const convIds = convs.map((c: any) => c.id);

    const [{ data: sales }, { data: parts }, { data: msgs }, { data: deliveryRoles }] = await Promise.all([
      (supabaseAdmin as any).from("sales").select("id,status,delivered_at").in("id", permittedIds),
      (supabaseAdmin as any).from("conversation_participants")
        .select("conversation_id,last_read_at").eq("user_id", userId).in("conversation_id", convIds),
      (supabaseAdmin as any).from("messages")
        .select("conversation_id,sender_id,created_at,deleted_at,kind").in("conversation_id", convIds),
      (supabaseAdmin as any).from("user_roles").select("user_id").eq("role", "delivery"),
    ]);

    const lastReadByConv = new Map<string, string | null>((parts ?? []).map((p: any) => [p.conversation_id, p.last_read_at ?? null]));
    const deliveryIds = new Set((deliveryRoles ?? []).map((r: any) => r.user_id));

    return convs.map((c: any) => {
      const sale = permitted.find((s) => s.id === c.sale_id);
      if (!sale) return { sale_id: c.sale_id as string, conversation_id: c.id as string, unread: 0, alert: false };
      const meta = saleMessageMeta(msgs ?? [], c.id, userId, lastReadByConv.get(c.id) ?? null, deliveryIds as Set<string>, sale);
      return { sale_id: c.sale_id as string, conversation_id: c.id as string, ...meta };
    });
  });
