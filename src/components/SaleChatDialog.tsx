import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Send } from "lucide-react";
import { VoicePlayer } from "@/components/ChatMedia";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { useSaleChatMeta } from "@/components/SaleChatIndicator";
import { openSaleConversation } from "@/lib/sale-chat.functions";
import {
  listMessages, sendMessage, markRead, getVoiceUploadUrl,
} from "@/lib/messaging.functions";
import { getMe } from "@/lib/auth.functions";
import { toast } from "sonner";

/**
 * Discussion dédiée à UNE vente. Réutilise la messagerie existante :
 * la conversation est liée à la vente (conversations.sale_id), donc les
 * messages ne peuvent jamais se mélanger entre deux ventes.
 * Aucun motif de retour prédéfini : message libre ou note vocale.
 */
export function SaleChatDialog({
  saleId, saleNumber, open, onOpenChange,
}: {
  saleId: string;
  saleNumber?: string | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const openFn = useServerFn(openSaleConversation);
  const listFn = useServerFn(listMessages);
  const sendFn = useServerFn(sendMessage);
  const markFn = useServerFn(markRead);
  const voiceUrlFn = useServerFn(getVoiceUploadUrl);
  const meFn = useServerFn(getMe);

  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data: conv, error: convError } = useQuery({
    queryKey: ["sale-conversation", saleId],
    queryFn: () => openFn({ data: { saleId } }),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const convId = conv?.conversationId;
  const chatMeta = useSaleChatMeta([saleId], open);

  const { data: msgs = [], isPending: messagesPending } = useQuery({
    queryKey: ["messages", convId],
    queryFn: () => listFn({ data: { conversationId: convId ?? "", limit: 100 } }),
    enabled: open && !!convId,
    refetchInterval: open ? 8000 : false,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [msgs.length, open]);

  // Marque lu à l'ouverture et à chaque nouveau message affiché
  useEffect(() => {
    if (!open || !convId || messagesPending) return;
    markFn({ data: { conversationId: convId } })
      .then(() => qc.invalidateQueries({ queryKey: ["sale-chat-meta"] }))
      .catch(() => { /* noop */ });
  }, [open, convId, msgs.length, messagesPending]);

  const voiceNextMap = useMemo(() => {
    const map = new Map<string, string | null>();
    const arr = msgs as any[];
    for (let i = 0; i < arr.length; i++) {
      const m = arr[i];
      if (m.kind !== "voice" || m.deleted_at) continue;
      let next: string | null = null;
      for (let j = i + 1; j < arr.length; j++) {
        const n = arr[j];
        if (n.deleted_at) continue;
        if (n.kind !== "voice" || n.sender_id !== m.sender_id) break;
        next = n.id; break;
      }
      map.set(m.id, next);
    }
    return map;
  }, [msgs]);

  const [text, setText] = useState("");
  const sendingRef = useRef(false);

  const sendText = useMutation({
    mutationFn: (value: string) =>
      sendFn({ data: { conversationId: convId ?? "", kind: "text", content: value } }),
    onMutate: async (value: string) => {
      const key = ["messages", convId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      qc.setQueryData(key, [...prev, {
        id: `tmp-${Date.now()}`, conversation_id: convId, sender_id: me?.userId,
        kind: "text", content: value, created_at: new Date().toISOString(),
        status: "sending", _optimistic: true,
      }]);
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["messages", convId], ctx.prev);
      toast.error(e?.message ?? "Échec de l'envoi");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["messages", convId] });
      qc.invalidateQueries({ queryKey: ["sale-chat-meta"] });
    },
  });

  function doSend() {
    if (sendingRef.current || !convId) return;
    const value = text.trim();
    if (!value) return;
    sendingRef.current = true;
    setText("");
    sendText.mutate(value, { onSettled: () => { sendingRef.current = false; } });
  }

  const sendVoice = useMutation({
    mutationFn: async (v: { blob: Blob; durationMs: number }) => {
      const { path, signedUrl } = await voiceUrlFn({ data: { filename: "note.webm" } });
      const uploaded = await fetch(signedUrl, { method: "PUT", headers: { "Content-Type": v.blob.type || "audio/webm" }, body: v.blob });
      if (!uploaded.ok) throw new Error("Échec de l’envoi vocal.");
      return sendFn({ data: {
        conversationId: convId ?? "", kind: "voice",
        voice_path: path, voice_duration_ms: v.durationMs,
      } });
    },
    onMutate: async (v) => {
      const key = ["messages", convId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      const blobUrl = URL.createObjectURL(v.blob);
      qc.setQueryData(key, [...prev, {
        id: `tmp-voice-${Date.now()}`, conversation_id: convId, sender_id: me?.userId,
        kind: "voice", voice_signed_url: blobUrl,
        voice_duration_ms: v.durationMs, created_at: new Date().toISOString(),
        status: "sending", _optimistic: true,
      }]);
      return { prev, blobUrl };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["messages", convId], ctx.prev);
      toast.error(e?.message ?? "Échec de l'envoi vocal");
    },
    onSettled: async (_data, _error, _variables, ctx) => {
      sendingRef.current = false;
      await qc.invalidateQueries({ queryKey: ["messages", convId] });
      if (ctx?.blobUrl) URL.revokeObjectURL(ctx.blobUrl);
      qc.invalidateQueries({ queryKey: ["sale-chat-meta"] });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="px-4 pt-4">
          <DialogTitle className="text-base">
            💬 Discussion {saleNumber ? <span className="font-mono text-xs">· {saleNumber}</span> : null}
          </DialogTitle>
          {(chatMeta.get(saleId)?.unread ?? 0) > 0 && <p className="text-xs text-destructive">🔴 {chatMeta.get(saleId)?.unread} messages non lus</p>}
        </DialogHeader>

        <div ref={scrollRef} className="h-[55vh] overflow-y-auto px-3 py-2 space-y-2 bg-secondary/20">
          {convError && (
            <p className="text-center text-xs text-destructive py-6">
              {(convError as any).message ?? "Discussion indisponible."}
            </p>
          )}
          {!convError && msgs.length === 0 && (
            <p className="text-center text-xs text-muted-foreground py-8">
              Aucun message.
            </p>
          )}
          {(msgs as any[]).map((m) => {
            const mine = m.sender_id === me?.userId;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow ${
                  mine ? "bg-primary text-primary-foreground rounded-br-md" : "bg-card border rounded-bl-md"
                }`}>
                  {!mine && <div className="text-xs font-medium mb-1">{conv?.participants.find((p) => p.id === m.sender_id)?.full_name ?? "Participant"}</div>}
                  {m.deleted_at ? (
                    <em className="opacity-70">Message supprimé</em>
                  ) : m.kind === "voice" ? (
                    <VoicePlayer src={m.voice_signed_url ?? null} mine={mine}
                      id={m.id} nextId={voiceNextMap.get(m.id) ?? null} />
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{m.content}</span>
                  )}
                  <div className={`text-[10px] mt-1 ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                    {new Date(m.created_at).toLocaleString("fr-FR", {
                      day: "2-digit", month: "2-digit",
                      hour: "2-digit", minute: "2-digit",
                    })}
                    {m.status === "sending" ? " · envoi…" : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-2 border-t flex items-center gap-1 bg-card">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message libre…"
            disabled={!convId}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); doSend(); } }}
          />
          <VoiceRecorder
            disabled={!convId || sendText.isPending || sendVoice.isPending}
            onComplete={(blob, durationMs) => {
              if (sendingRef.current || !convId) return;
              sendingRef.current = true;
              sendVoice.mutate({ blob, durationMs });
            }}
            onError={(msg) => toast.error(msg)}
          />
          <Button size="icon" onClick={doSend}
            disabled={!convId || !text.trim() || sendText.isPending || sendVoice.isPending}
            className={sendText.isPending ? "opacity-60" : ""}>
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
