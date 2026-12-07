export type ChatSale = { assistant_id?: string | null; created_by?: string | null; assigned_to?: string | null; status?: string; delivered_at?: string | null };
export function canAccessSale(sale: ChatSale, roles: string[], userId: string): boolean {
  if (roles.includes("admin") || roles.includes("supervisor")) return true;
  if (roles.includes("assistant") && (sale.assistant_id ?? sale.created_by) === userId) return true;
  return roles.includes("delivery") && sale.assigned_to === userId;
}
export type ChatMessage = { conversation_id: string; sender_id: string | null; created_at: string; kind: string; deleted_at?: string | null };
export function saleMessageMeta(messages: ChatMessage[], conversationId: string, userId: string, lastRead: string | null, deliveryIds: Set<string>, sale: ChatSale) {
  const readMs = lastRead ? Date.parse(lastRead) : 0;
  const deliveredMs = sale.delivered_at ? Date.parse(sale.delivered_at) : 0;
  let unread = 0;
  let deliveryMessage = false;
  for (const m of messages) {
    if (m.conversation_id !== conversationId || m.deleted_at || ["system", "call"].includes(m.kind)) continue;
    if (m.sender_id !== userId && Date.parse(m.created_at) > readMs) unread++;
    if (["text", "voice"].includes(m.kind) && m.sender_id && deliveryIds.has(m.sender_id) && Date.parse(m.created_at) > deliveredMs) deliveryMessage = true;
  }
  return { unread, alert: deliveryMessage && !["livre", "picked_up"].includes(sale.status ?? "") };
}
