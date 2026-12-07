import { Button } from "@/components/ui/button";
import type { MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessagesSquare } from "lucide-react";
import { listSaleChatMeta } from "@/lib/sale-chat.functions";

export type SaleChatMeta = { sale_id: string; conversation_id: string; unread: number; alert: boolean };

/** Métadonnées discussion (non-lus individuels + alerte livreur) pour une liste de ventes. */
export function useSaleChatMeta(saleIds: string[], enabled = true) {
  const fn = useServerFn(listSaleChatMeta);
  const ids = saleIds.slice(0, 300);
  const { data = [] } = useQuery({
    queryKey: ["sale-chat-meta", ids],
    queryFn: () => fn({ data: { saleIds: ids } }) as Promise<SaleChatMeta[]>,
    enabled: enabled && ids.length > 0,
    refetchInterval: 20_000,
  });
  const map = new Map<string, SaleChatMeta>();
  for (const m of data) map.set(m.sale_id, m);
  return map;
}

/** Bouton discussion de la carte, avec alerte livreur et compteur non-lus. */
export function SaleChatButton({ meta, onOpen }: { meta?: SaleChatMeta; onOpen: () => void }) {
  const unread = meta?.unread ?? 0;
  return (
    <Button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(); }}
      className="relative inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-xl border bg-card hover:bg-secondary transition-colors"
      aria-label="Ouvrir la discussion de cette vente"
    >
      <MessagesSquare className="w-3.5 h-3.5" /> Discussion
      {unread > 0 && (
        <span className="ml-1 rounded-full bg-destructive text-destructive-foreground px-1.5 text-[10px] font-semibold">
          🔴 {unread} non lu{unread > 1 ? "s" : ""}
        </span>
      )}
    </Button>
  );
}

/** Pastille d'alerte : le livreur a laissé un nouveau message (disparaît à la livraison confirmée). */
export function SaleChatAlert({ meta }: { meta?: SaleChatMeta }) {
  if (!meta?.alert) return null;
  return (
    <span className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/15 text-destructive font-semibold animate-pulse">
      🚨 Message du livreur
    </span>
  );
}

/** Ignore les clics venant d'éléments interactifs de la carte. */
export function isInteractiveTarget(e: MouseEvent): boolean {
  const t = e.target as HTMLElement;
  return !!t.closest("button,a,input,select,textarea,[role=combobox],[role=dialog],[data-no-chat]");
}
