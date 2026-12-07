// Admin-only silent observer view of every conversation in the app.
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { listAllConversations, listMessagesAsAdmin, deleteOrphanConversation } from "@/lib/messaging.functions";
import { getMe } from "@/lib/auth.functions";
import { VoicePlayer, ImageBubble, StickerBubble } from "@/components/ChatMedia";
import { ArrowLeft, Eye, Users, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin-messages")({
  head: () => ({ meta: [{"title": "Discussions administrateur · AllôLuxe"}, {"name": "description", "content": "Consultation des discussions AllôLuxe autorisées."}, {"property": "og:title", "content": "Discussions administrateur · AllôLuxe"}, {"property": "og:description", "content": "Consultation des discussions AllôLuxe autorisées."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  ssr: false,
  component: AdminMessagesPage,
});

function AdminMessagesPage() {
  const meFn = useServerFn(getMe);
  const listFn = useServerFn(listAllConversations);
  const msgsFn = useServerFn(listMessagesAsAdmin);
  const deleteFn = useServerFn(deleteOrphanConversation);
  const qc = useQueryClient();

  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data: convs = [], refetch } = useQuery({
    queryKey: ["all-conversations"],
    queryFn: () => listFn(),
    refetchInterval: 15_000,
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const delMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { conversationId: id } }),
    onSuccess: () => {
      toast.success("Conversation supprimée");
      qc.invalidateQueries({ queryKey: ["all-conversations"] });
      setActiveId(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  // Real-time refresh on any new message anywhere
  useEffect(() => {
    if (!me?.isAdmin) return;
    const ch = supabase.channel("admin-msg-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        refetch();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [me?.isAdmin, refetch]);

  const { data: msgs = [] } = useQuery({
    queryKey: ["admin-messages", activeId],
    queryFn: () => msgsFn({ data: { conversationId: activeId!, limit: 200 } }),
    enabled: !!activeId,
    refetchInterval: activeId ? 5_000 : false,
  });

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [msgs.length, activeId]);

  if (!me) return <p className="text-center py-12 text-muted-foreground">Chargement…</p>;
  if (!me.isAdmin) {
    return <p className="text-center py-12 text-destructive">Accès réservé à l'admin.</p>;
  }

  const filtered = (convs as any[]).filter((c) =>
    !q || c.title.toLowerCase().includes(q.toLowerCase())
    || (c.members ?? []).some((m: any) => m.name.toLowerCase().includes(q.toLowerCase())));

  const active = (convs as any[]).find((c) => c.id === activeId);

  if (activeId && active) {
    return (
      <div className="space-y-3">
        <button onClick={() => setActiveId(null)} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> Retour aux conversations
        </button>
        <div className="rounded-xl border bg-card p-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-amber-600" />
            <div className="font-semibold">{active.title}</div>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700">
              Mode admin (silencieux)
            </span>
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {(active.members ?? []).map((m: any) => m.name).join(" · ")}
          </div>
        </div>
        <div ref={scrollRef} className="h-[calc(100vh-260px)] overflow-y-auto rounded-xl border bg-secondary/20 p-3 space-y-2">
          {(msgs as any[]).map((m) => {
            const sender = active.members?.find((mm: any) => mm.id === m.sender_id);
            const senderName = sender?.name ?? "Inconnu";
            return (
              <div key={m.id} className="bg-card rounded-2xl p-3 shadow-sm">
                <div className="text-[11px] font-semibold text-primary mb-1">
                  {senderName}
                  <span className="text-muted-foreground font-normal ml-2">
                    {new Date(m.created_at).toLocaleString("fr-FR")}
                  </span>
                </div>
                {m.deleted_at ? (
                  <em className="opacity-70 text-sm">Message supprimé</em>
                ) : m.kind === "voice" ? (
                  <VoicePlayer src={m.voice_signed_url} />
                ) : m.kind === "image" ? (
                  <ImageBubble src={m.media_signed_url} thumb={m.media_thumb_signed_url} />
                ) : m.kind === "sticker" ? (
                  m.media_signed_url ? <StickerBubble src={m.media_signed_url} /> : <span className="text-5xl">{m.content}</span>
                ) : m.kind === "call" ? (
                  <span className="text-xs text-muted-foreground italic">📞 {m.content}</span>
                ) : (
                  <span className="whitespace-pre-wrap break-words text-sm">{m.content}</span>
                )}
              </div>
            );
          })}
          {msgs.length === 0 && <p className="text-center text-muted-foreground text-sm py-8">Conversation vide.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Eye className="w-5 h-5 text-amber-600" /> Toutes les conversations
        </h1>
        <p className="text-xs text-muted-foreground">Mode admin silencieux — les utilisateurs ne sont pas notifiés.</p>
      </div>
      <Input placeholder="Rechercher par nom…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="space-y-2">
        {filtered.map((c) => (
          <div key={c.id}
            className="w-full bg-card rounded-xl p-3 border shadow-sm hover:bg-accent/40 text-left flex items-center gap-3">
            <button onClick={() => setActiveId(c.id)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
              <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center font-semibold shrink-0">
                {c.type === "group" ? <Users className="w-5 h-5" /> : (c.title?.charAt(0).toUpperCase() ?? "?")}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate flex items-center gap-2">
                  {c.title}
                  {c.allInactive && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700">
                      🗑️ Obsolète
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {c.lastMessage
                    ? (c.lastMessage.kind === "voice" ? "🎤 Note vocale"
                      : c.lastMessage.kind === "image" ? "📷 Photo"
                      : c.lastMessage.kind === "call" ? `📞 ${c.lastMessage.content}`
                      : c.lastMessage.content)
                    : "—"}
                </div>
              </div>
              <div className="text-[10px] text-muted-foreground shrink-0">
                {c.last_message_at && new Date(c.last_message_at).toLocaleDateString("fr-FR")}
              </div>
            </button>
            {c.allInactive && (
              <Button variant="ghost" size="icon" disabled={delMut.isPending}
                onClick={() => {
                  if (window.confirm("⚠️ Action irréversible.\n\nSupprimer définitivement cette conversation et tous ses messages ?")) {
                    delMut.mutate(c.id);
                  }
                }}
                className="text-destructive hover:bg-destructive/10 h-8 w-8 shrink-0"
                title="Supprimer la conversation">
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="text-center text-muted-foreground py-12 text-sm">Aucune conversation.</p>
        )}
      </div>
    </div>
  );
}
