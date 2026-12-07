import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  listConversations, openDirectConversation, openGroupConversation, listContacts,
  listMessages, sendMessage, editMessage, deleteMessage, markRead, markDelivered,
  getVoiceUploadUrl, getChatMediaUploadUrl, hideConversation,
} from "@/lib/messaging.functions";
import { getMe } from "@/lib/auth.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Send, Phone, Video, Trash2, Pencil, Plus, ArrowLeft, X, Play, Pause,
  Users, PhoneMissed, PhoneCall, PhoneIncoming, PhoneOutgoing, Image as ImageIcon, Smile,
  Check, CheckCheck,
} from "lucide-react";
import { notify } from "@/lib/notify";
import { startOutgoingCall } from "@/components/GlobalCallProvider";
import { formatLastSeen as formatLastSeenInline } from "@/components/Presence";
import { VoicePlayer, ImageBubble, StickerBubble, StickerPicker } from "@/components/ChatMedia";
import { VoiceRecorder } from "@/components/VoiceRecorder";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({ meta: [{"title": "Messagerie · AllôLuxe"}, {"name": "description", "content": "Messages écrits et vocaux de l’équipe AllôLuxe."}, {"property": "og:title", "content": "Messagerie · AllôLuxe"}, {"property": "og:description", "content": "Messages écrits et vocaux de l’équipe AllôLuxe."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  ssr: false,
  component: MessagesPage,
});

function roleColor(role?: string) {
  switch (role) {
    case "admin": return "bg-primary/10 text-primary";
    case "assistant": return "bg-blue-500/10 text-blue-700";
    case "delivery": return "bg-amber-500/10 text-amber-700";
    case "supplier": return "bg-emerald-500/10 text-emerald-700";
    default: return "bg-muted text-muted-foreground";
  }
}
function roleLabel(role?: string) {
  return role === "admin" ? "Admin"
    : role === "assistant" ? "Assistant"
    : role === "supplier" ? "Fournisseur"
    : role === "delivery" ? "Livreur"
    : "—";
}

function MessagesPage() {
  const qc = useQueryClient();
  const meFn = useServerFn(getMe);
  const listConvFn = useServerFn(listConversations);
  const contactsFn = useServerFn(listContacts);
  const openDirectFn = useServerFn(openDirectConversation);
  const openGroupFn = useServerFn(openGroupConversation);

  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => meFn() });
  const { data: convs = [] } = useQuery({
    queryKey: ["conversations"],
    queryFn: () => listConvFn(),
    refetchInterval: 15000,
  });
  const { data: contacts = [] } = useQuery({ queryKey: ["contacts"], queryFn: () => contactsFn() });

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showContacts, setShowContacts] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [groupSel, setGroupSel] = useState<Set<string>>(new Set());
  const [contactsMode, setContactsMode] = useState<"direct" | "group">("direct");
  const [groupPick, setGroupPick] = useState<Set<string>>(new Set());
  const [groupTitle, setGroupTitle] = useState("");

  useEffect(() => {
    if (!me?.userId) return;
    const ch = supabase.channel("messages-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload: any) => {
        const m = payload.new;
        if (!m) return;
        qc.invalidateQueries({ queryKey: ["conversations"] });
        if (m.conversation_id === activeConvId) {
          qc.invalidateQueries({ queryKey: ["messages", m.conversation_id] });
        } else if (m.sender_id !== me.userId && m.kind !== "call") {
          notify({ kind: "info", title: "💬 Nouveau message", body: m.kind === "voice" ? "Note vocale" : (m.content ?? "") });
        }
      })
      .subscribe();
    // Presence: react instantly to profile is_online/last_seen changes.
    const presenceCh = supabase.channel("presence-feed")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles" }, (payload: any) => {
        const n = payload.new ?? {};
        console.log("[presence] realtime update", { user_id: n.id, is_online: n.is_online, last_seen_at: n.last_seen_at });
        qc.invalidateQueries({ queryKey: ["conversations"] });
      })
      .subscribe();
    // Local refresh so the relative "last seen" string ticks forward.
    const tick = setInterval(() => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
    }, 30_000);
    return () => {
      supabase.removeChannel(ch);
      supabase.removeChannel(presenceCh);
      clearInterval(tick);
    };
  }, [me?.userId, activeConvId, qc]);

  const openWith = useMutation({
    mutationFn: (otherUserId: string) => openDirectFn({ data: { otherUserId } }),
    onSuccess: (res) => {
      setShowContacts(false);
      setActiveConvId(res.id);
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["messages", res.id] });
    },
  });
  const hideConvFn = useServerFn(hideConversation);
  const hideMut = useMutation({
    mutationFn: (id: string) => hideConvFn({ data: { conversationId: id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["conversations"] }),
  });
  const createGroup = useMutation({
    mutationFn: () => openGroupFn({ data: { memberIds: Array.from(groupPick), title: groupTitle.trim() || undefined } }),
    onSuccess: (res) => {
      setShowContacts(false); setGroupPick(new Set()); setGroupTitle(""); setContactsMode("direct");
      setActiveConvId(res.id);
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
  function toggleGroupPickContact(id: string) {
    const s = new Set(groupPick);
    s.has(id) ? s.delete(id) : s.add(id);
    setGroupPick(s);
  }

  const activeConv = convs.find((c: any) => c.id === activeConvId);

  function toggleGroupPick(id: string) {
    const s = new Set(groupSel);
    s.has(id) ? s.delete(id) : s.add(id);
    setGroupSel(s);
  }

  function startGroupCall(kind: "audio" | "video") {
    if (!activeConv || groupSel.size === 0) return;
    const ids = Array.from(groupSel);
    startOutgoingCall({
      role: "caller",
      conversationId: activeConv.id,
      inviteeIds: ids,
      peerName: `Appel de groupe (${ids.length})`,
      kind,
    });
    setGroupSel(new Set());
    setGroupMode(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Messages</h1>
        <Button size="sm" onClick={() => setShowContacts(true)}>
          <Plus className="w-4 h-4 mr-1" /> Nouveau
        </Button>
      </div>

      {!activeConvId ? (
        <div className="space-y-2">
          {convs.length === 0 ? (
            <div className="text-center text-muted-foreground text-sm py-8">
              Aucune conversation. Démarre-en une avec « Nouveau ».
            </div>
          ) : (
            convs.map((c: any) => (
              <div key={c.id}
                className="w-full bg-card rounded-xl p-3 border shadow-sm hover:bg-accent/40 transition flex items-center gap-3">
                <button onClick={() => setActiveConvId(c.id)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                  <div className="relative w-11 h-11 shrink-0">
                    <div className="w-11 h-11 rounded-full bg-primary/15 text-primary flex items-center justify-center font-semibold text-lg">
                      {(c.title ?? "?").charAt(0).toUpperCase()}
                    </div>
                    {c.type !== "group" && (
                      <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white ${c.otherOnline ? "bg-green-500" : "bg-gray-400"}`} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium truncate">
                          {c.type === "group" ? (c.title || `Groupe (${c.members?.length ?? 0})`) : c.title}
                        </span>
                        {c.type === "group" ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-700 flex items-center gap-1">
                            <Users className="w-3 h-3" /> {c.members?.length ?? 0}
                          </span>
                        ) : c.otherRole && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${roleColor(c.otherRole)}`}>
                            {roleLabel(c.otherRole)}
                          </span>
                        )}
                      </div>
                      {c.unread > 0 && <Badge className="bg-primary text-primary-foreground">{c.unread}</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-0.5">
                      {c.lastMessage ? (
                        c.lastMessage.kind === "voice" ? "🎤 Note vocale"
                        : c.lastMessage.kind === "call" ? `📞 ${c.lastMessage.content}`
                        : c.lastMessage.content
                      ) : "—"}
                    </div>
                  </div>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm("Retirer cette conversation de votre liste ? Les messages restent sauvegardés.")) {
                      hideMut.mutate(c.id);
                    }
                  }}
                  title="Retirer de ma liste"
                  className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <ChatPanel
          conv={activeConv}
          me={me}
          contacts={contacts}
          groupMode={groupMode}
          groupSel={groupSel}
          onToggleGroupMode={() => { setGroupMode((g) => !g); setGroupSel(new Set()); }}
          onTogglePick={toggleGroupPick}
          onStartGroupCall={startGroupCall}
          onBack={() => { setActiveConvId(null); setGroupMode(false); setGroupSel(new Set()); }}
          onCall={(kind: "audio" | "video") => {
            if (!activeConv) return;
            if (activeConv.type === "group") {
              const ids = (activeConv.members ?? []).map((m: any) => m.id).filter((id: string) => id !== me?.userId);
              if (ids.length === 0) return;
              startOutgoingCall({
                role: "caller",
                conversationId: activeConv.id,
                inviteeIds: ids,
                peerName: activeConv.title || `Groupe (${ids.length + 1})`,
                kind,
              });
              return;
            }
            if (!activeConv?.otherId) return;
            startOutgoingCall({
              role: "caller",
              conversationId: activeConv.id,
              peerUserId: activeConv.otherId,
              peerName: activeConv.title,
              kind,
            });
          }}
        />
      )}

      {showContacts && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setShowContacts(false)}>
          <div className="bg-background w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 max-h-[85vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold">Nouvelle conversation</h2>
              <button onClick={() => setShowContacts(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="flex gap-1 p-1 bg-muted rounded-lg mb-3">
              <button onClick={() => setContactsMode("direct")}
                className={`flex-1 text-sm py-1.5 rounded-md ${contactsMode === "direct" ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>
                Direct
              </button>
              <button onClick={() => setContactsMode("group")}
                className={`flex-1 text-sm py-1.5 rounded-md flex items-center justify-center gap-1 ${contactsMode === "group" ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>
                <Users className="w-3.5 h-3.5" /> Groupe
              </button>
            </div>
            {contactsMode === "direct" ? (
              <div className="space-y-1">
                {contacts.map((c: any) => (
                  <button key={c.id} onClick={() => openWith.mutate(c.id)}
                    className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-accent text-left">
                    <span>{c.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${roleColor(c.role)}`}>{roleLabel(c.role)}</span>
                  </button>
                ))}
                {contacts.length === 0 && <div className="text-sm text-muted-foreground text-center py-6">Aucun contact disponible.</div>}
              </div>
            ) : (
              <div className="space-y-3">
                <Input placeholder="Nom du groupe (optionnel)" value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} />
                <div className="text-xs text-muted-foreground">Participants sélectionnés : {groupPick.size}</div>
                <div className="space-y-1 max-h-[40vh] overflow-auto">
                  {contacts.map((c: any) => {
                    const picked = groupPick.has(c.id);
                    return (
                      <button key={c.id} onClick={() => toggleGroupPickContact(c.id)}
                        className={`w-full flex items-center justify-between p-3 rounded-lg text-left border ${picked ? "bg-primary/10 border-primary/40" : "border-transparent hover:bg-accent"}`}>
                        <span className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${picked ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/40"}`}>
                            {picked ? "✓" : ""}
                          </span>
                          {c.name}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${roleColor(c.role)}`}>{roleLabel(c.role)}</span>
                      </button>
                    );
                  })}
                </div>
                <Button className="w-full" disabled={groupPick.size < 2 || createGroup.isPending} onClick={() => createGroup.mutate()}>
                  Créer le groupe ({groupPick.size + 1} membres)
                </Button>
                <div className="text-[11px] text-muted-foreground text-center">Minimum 2 autres participants requis.</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ChatPanel({
  conv, me, contacts, onBack, onCall,
  groupMode, groupSel, onToggleGroupMode, onTogglePick, onStartGroupCall,
}: any) {
  const qc = useQueryClient();
  const listMsgsFn = useServerFn(listMessages);
  const sendMsgFn = useServerFn(sendMessage);
  const editFn = useServerFn(editMessage);
  const delFn = useServerFn(deleteMessage);
  const markFn = useServerFn(markRead);
  const deliveredFn = useServerFn(markDelivered);
  const voiceUrlFn = useServerFn(getVoiceUploadUrl);
  const mediaUrlFn = useServerFn(getChatMediaUploadUrl);

  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [imagePreviews, setImagePreviews] = useState<{ file: File; url: string }[]>([]);
  const [showStickers, setShowStickers] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const { data: msgs = [] } = useQuery({
    queryKey: ["messages", conv?.id],
    queryFn: () => listMsgsFn({ data: { conversationId: conv.id, limit: 100 } }),
    enabled: !!conv?.id,
    refetchInterval: 8000,
  });

  // Build a map of voiceMsgId -> nextConsecutiveSameSenderVoiceId, used by
  // VoicePlayer to auto-play the next note after the user starts the first.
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
        if (n.kind !== "voice") break;        // any other-kind msg breaks chain
        if (n.sender_id !== m.sender_id) break; // different sender breaks chain
        next = n.id; break;
      }
      map.set(m.id, next);
    }
    return map;
  }, [msgs]);


  // Mark this conversation read whenever it opens or messages change.
  useEffect(() => {
    if (conv?.id) markFn({ data: { conversationId: conv.id } }).then(() => qc.invalidateQueries({ queryKey: ["conversations"] }));
  }, [conv?.id, msgs.length]);

  // Auto-mark incoming messages as DELIVERED + subscribe to status updates so ticks refresh live.
  useEffect(() => {
    if (!conv?.id || !me?.userId) return;
    // Initial delivered mark for any incoming msgs we haven't tracked yet.
    const incoming = (msgs as any[]).filter((m) => m.sender_id !== me.userId && !m.deleted_at).map((m) => m.id);
    if (incoming.length) {
      deliveredFn({ data: { conversationId: conv.id, messageIds: incoming } }).catch(() => {});
    }
    const ch = supabase.channel(`msg-status-${conv.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "message_status" },
        () => qc.invalidateQueries({ queryKey: ["messages", conv.id] }))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conv.id}` },
        (payload: any) => {
          const m = payload.new;
          if (m && m.sender_id !== me.userId) {
            deliveredFn({ data: { conversationId: conv.id, messageIds: [m.id] } }).catch(() => {});
            // If conversation is open & visible, also mark read.
            if (document.visibilityState === "visible") {
              markFn({ data: { conversationId: conv.id } }).catch(() => {});
            }
          }
          qc.invalidateQueries({ queryKey: ["messages", conv.id] });
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [conv?.id, me?.userId, msgs.length, deliveredFn, markFn, qc]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [msgs.length]);


  const send = useMutation({
    mutationFn: (payload: string) => sendMsgFn({ data: { conversationId: conv.id, kind: "text", content: payload } }),
    onMutate: async (payload: string) => {
      const key = ["messages", conv.id];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      const optimistic = {
        id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        conversation_id: conv.id,
        sender_id: me?.userId,
        kind: "text",
        content: payload,
        created_at: new Date().toISOString(),
        status: "sent",
        _optimistic: true,
      };
      qc.setQueryData(key, [...prev, optimistic]);
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(["messages", conv.id], ctx.prev); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["messages", conv.id] }); },
  });

  // Guard against double-fire (rapid taps, Enter+click race).
  const sendingRef = useRef(false);
  const doSend = () => {
    if (sendingRef.current) return;
    const value = text.trim();
    if (!value) return;
    if (editingId) {
      if (editMut.isPending) return;
      sendingRef.current = true;
      editMut.mutate(undefined, { onSettled: () => { sendingRef.current = false; } });
      return;
    }
    if (send.isPending) return;
    sendingRef.current = true;
    setText(""); // instant UI clear
    send.mutate(value, { onSettled: () => { sendingRef.current = false; } });
  };

  const editMut = useMutation({
    mutationFn: () => editFn({ data: { id: editingId!, content: text } }),
    onSuccess: () => { setText(""); setEditingId(null); qc.invalidateQueries({ queryKey: ["messages", conv.id] }); },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => delFn({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", conv.id] }),
  });

  // Unified voice send — same optimistic flow as text.
  const voiceSendingRef = useRef(false);
  const sendVoiceMut = useMutation({
    mutationFn: async (v: { blob: Blob; durationMs: number }) => {
      const { path, signedUrl } = await voiceUrlFn({ data: { filename: "note.webm" } });
      await fetch(signedUrl, { method: "PUT", headers: { "Content-Type": "audio/webm" }, body: v.blob });
      return sendMsgFn({ data: { conversationId: conv.id, kind: "voice", voice_path: path, voice_duration_ms: v.durationMs } });
    },
    onMutate: async (v) => {
      const key = ["messages", conv.id];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<any[]>(key) ?? [];
      const optimistic = {
        id: `tmp-voice-${Date.now()}`,
        conversation_id: conv.id,
        sender_id: me?.userId,
        kind: "voice",
        voice_signed_url: URL.createObjectURL(v.blob),
        voice_duration_ms: v.durationMs,
        created_at: new Date().toISOString(),
        status: "sending",
        _optimistic: true,
      };
      qc.setQueryData(key, [...prev, optimistic]);
      return { prev };
    },
    onError: (e: any, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["messages", conv.id], ctx.prev);
      notify({ kind: "info", title: "Erreur envoi", body: e?.message ?? "Échec" });
    },
    onSettled: () => {
      voiceSendingRef.current = false;
      qc.invalidateQueries({ queryKey: ["messages", conv.id] });
    },
  });

  function handleVoiceComplete(blob: Blob, durationMs: number) {
    if (voiceSendingRef.current) return;
    voiceSendingRef.current = true;
    sendVoiceMut.mutate({ blob, durationMs });
  }
  function handleVoiceError(msg: string) {
    notify({ kind: "info", title: "Micro inaccessible", body: msg });
  }

  // ---- Images ----
  async function compressImage(file: File): Promise<{ blob: Blob; width: number; height: number; thumb: Blob }> {
    const dataUrl = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = rej; r.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i); i.onerror = rej; i.src = dataUrl;
    });
    function draw(maxDim: number, quality: number): Promise<Blob> {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d")!; ctx.drawImage(img, 0, 0, w, h);
      return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", quality));
    }
    const blob = await draw(1600, 0.82);
    const thumb = await draw(400, 0.7);
    return { blob, width: img.width, height: img.height, thumb };
  }

  function onPickImages(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 10);
    e.target.value = "";
    const previews = files.map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    setImagePreviews((cur) => [...cur, ...previews]);
  }
  function removePreview(idx: number) {
    setImagePreviews((cur) => {
      const c = [...cur]; const [r] = c.splice(idx, 1); if (r) URL.revokeObjectURL(r.url);
      return c;
    });
  }
  async function sendImages() {
    if (!imagePreviews.length) return;
    setUploadingImg(true);
    try {
      for (const p of imagePreviews) {
        const { blob, width, height, thumb } = await compressImage(p.file);
        const baseName = p.file.name.replace(/\.[^.]+$/, "") + ".jpg";
        const main = await mediaUrlFn({ data: { filename: baseName, kind: "image" } });
        await fetch(main.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
        const t = await mediaUrlFn({ data: { filename: "thumb-" + baseName, kind: "image" } });
        await fetch(t.signedUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: thumb });
        await sendMsgFn({ data: {
          conversationId: conv.id, kind: "image",
          media_path: main.path, media_thumb_path: t.path,
          media_mime: "image/jpeg", media_width: width, media_height: height,
        } });
      }
      imagePreviews.forEach((p) => URL.revokeObjectURL(p.url));
      setImagePreviews([]);
      qc.invalidateQueries({ queryKey: ["messages", conv.id] });
    } catch (e: any) {
      notify({ kind: "info", title: "Erreur envoi photo", body: e.message });
    } finally { setUploadingImg(false); }
  }
  async function sendSticker(emoji: string) {
    setShowStickers(false);
    try {
      await sendMsgFn({ data: { conversationId: conv.id, kind: "sticker", content: emoji } });
      qc.invalidateQueries({ queryKey: ["messages", conv.id] });
    } catch (e: any) { notify({ kind: "info", title: "Erreur sticker", body: e.message }); }
  }

  if (!conv) return null;

  return (
    <div className="flex flex-col h-[calc(100vh-180px)] bg-card border rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <button onClick={onBack} className="p-1 hover:bg-accent rounded"><ArrowLeft className="w-5 h-5" /></button>
          <div className="relative w-10 h-10">
            <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center font-semibold">
              {(conv.title ?? "?").charAt(0).toUpperCase()}
            </div>
            {conv.type !== "group" && (
              <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white ${conv.otherOnline ? "bg-green-500" : "bg-gray-400"}`} />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-semibold truncate">
              {conv.type === "group" ? (conv.title || `Groupe (${conv.members?.length ?? 0})`) : conv.title}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {conv.type === "group"
                ? (conv.members ?? []).map((m: any) => m.name).join(", ")
                : (conv.otherOnline ? "🟢 En ligne" : formatLastSeenInline(conv.otherLastSeen))}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => onCall("audio")} title="Appel audio"><Phone className="w-5 h-5" /></Button>
          <Button size="icon" variant="ghost" onClick={() => onCall("video")} title="Appel vidéo"><Video className="w-5 h-5" /></Button>
          {conv.type !== "group" && (
            <Button size="icon" variant={groupMode ? "default" : "ghost"} onClick={onToggleGroupMode} title="Appel multi-participants">
              <Users className="w-5 h-5" />
            </Button>
          )}
        </div>
      </div>

      {/* Group mode picker */}
      {groupMode && (
        <div className="border-b p-3 bg-secondary/30 space-y-2">
          <div className="text-xs font-medium">Sélectionne les participants ({groupSel.size}) :</div>
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-auto">
            {contacts.map((c: any) => (
              <button key={c.id} onClick={() => onTogglePick(c.id)}
                className={`text-xs px-2 py-1 rounded-full border ${groupSel.has(c.id) ? "bg-primary text-primary-foreground border-primary" : "bg-card"}`}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={groupSel.size === 0} onClick={() => onStartGroupCall("audio")}>
              <Phone className="w-4 h-4 mr-1" /> Audio
            </Button>
            <Button size="sm" disabled={groupSel.size === 0} onClick={() => onStartGroupCall("video")}>
              <Video className="w-4 h-4 mr-1" /> Vidéo
            </Button>
          </div>
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-secondary/10 to-secondary/30">
        {msgs.map((m: any) => {
          if (m.kind === "call") {
            const text = (m.content ?? "");
            const lc = text.toLowerCase();
            const missed = lc.includes("manqué");
            const isVideo = lc.includes("vidéo") || lc.includes("video");
            const mine = m.sender_id === me?.userId;
            // direction: caller = outgoing for caller, incoming/missed for receiver
            const label = missed
              ? (mine ? "Appel manqué (sans réponse)" : "Appel manqué")
              : (mine ? "Appel sortant" : "Appel entrant");
            const Icon = missed ? PhoneMissed : (mine ? PhoneOutgoing : PhoneIncoming);
            const clickable = missed; // tap to call back
            const Tag: any = clickable ? "button" : "div";
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <Tag
                  onClick={clickable ? () => onCall(isVideo ? "video" : "audio") : undefined}
                  className={`text-xs px-3 py-2 rounded-2xl flex items-center gap-2 shadow ${
                    missed ? "bg-destructive/10 text-destructive hover:bg-destructive/20 cursor-pointer ring-1 ring-destructive/30" :
                    mine ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                  title={clickable ? "Rappeler" : undefined}
                >
                  <Icon className="w-4 h-4" />
                  <div className="flex flex-col items-start">
                    <span className="font-medium">{label}{isVideo ? " · Vidéo" : " · Audio"}</span>
                    <span className="opacity-70 text-[10px]">
                      {text} · {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                </Tag>
              </div>
            );
          }
          const mine = m.sender_id === me?.userId;
          const isGroup = conv.type === "group";
          const senderName = isGroup && !mine
            ? (conv.members?.find((mm: any) => mm.id === m.sender_id)?.name ?? "Inconnu")
            : null;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              {m.kind === "sticker" && !m.deleted_at ? (
                <div className="flex flex-col items-end">
                  {senderName && <div className="text-[10px] font-semibold text-violet-600 mb-0.5 px-1">{senderName}</div>}
                  {m.media_signed_url
                    ? <StickerBubble src={m.media_signed_url} />
                    : <span className="text-6xl leading-none p-1 select-none">{m.content}</span>}
                  <div className="text-[10px] mt-0.5 text-muted-foreground flex items-center gap-2">
                    <span>{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    {mine && <button onClick={() => delMut.mutate(m.id)}><Trash2 className="w-3 h-3" /></button>}
                  </div>
                </div>
              ) : (
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow ${mine ? "bg-primary text-primary-foreground rounded-br-md" : "bg-card border rounded-bl-md"} ${m.kind === "image" ? "p-1" : ""}`}>
                {senderName && (
                  <div className={`text-[10px] font-semibold mb-0.5 ${m.kind === "image" ? "px-2 pt-1" : ""} text-violet-600`}>{senderName}</div>
                )}
                {m.deleted_at ? (
                  <em className="opacity-70">Message supprimé</em>
                ) : m.kind === "voice" ? (
                  <VoicePlayer src={m.voice_signed_url ?? null} mine={mine}
                    id={m.id} nextId={voiceNextMap.get(m.id) ?? null} />
                ) : m.kind === "image" ? (
                  <ImageBubble src={m.media_signed_url ?? null} thumb={m.media_thumb_signed_url ?? null} />
                ) : (
                  <span className="whitespace-pre-wrap break-words">{m.content}</span>
                )}
                <div className={`text-[10px] mt-1 flex items-center gap-2 ${mine ? "text-primary-foreground/70" : "text-muted-foreground"} ${m.kind === "image" ? "px-2 pb-1" : ""}`}>
                  <span>{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  {m.edited_at && <span>(modifié)</span>}
                  {mine && !m.deleted_at && (
                    <>
                      {m.kind === "text" && (
                        <button onClick={() => { setEditingId(m.id); setText(m.content ?? ""); }}>
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button onClick={() => delMut.mutate(m.id)}><Trash2 className="w-3 h-3" /></button>
                      {/* Status ticks: ✓ sent, ✓✓ delivered, ✓✓ bleu read */}
                      {m.status === "read" ? (
                        <span title="Lu"><CheckCheck className="w-3.5 h-3.5 text-sky-300" /></span>
                      ) : m.status === "delivered" ? (
                        <span title="Livré"><CheckCheck className="w-3.5 h-3.5 opacity-80" /></span>
                      ) : (
                        <span title="Envoyé"><Check className="w-3.5 h-3.5 opacity-70" /></span>
                      )}
                    </>
                  )}
                </div>
              </div>
              )}
            </div>
          );
        })}
      </div>

      {imagePreviews.length > 0 && (
        <div className="p-2 border-t bg-secondary/30 flex items-center gap-2 overflow-x-auto">
          {imagePreviews.map((p, i) => (
            <div key={i} className="relative shrink-0">
              <img src={p.url} className="w-16 h-16 object-cover rounded-lg border" />
              <button type="button" onClick={() => removePreview(i)}
                className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground rounded-full w-5 h-5 flex items-center justify-center text-[10px]">
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <Button size="sm" disabled={uploadingImg} onClick={sendImages} className="ml-auto">
            {uploadingImg ? "Envoi…" : `Envoyer (${imagePreviews.length})`}
          </Button>
        </div>
      )}

      <div className="relative p-2 border-t flex items-center gap-1 bg-card">
        <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={onPickImages} />
        <Button size="icon" variant="ghost" title="Photo" onClick={() => imageInputRef.current?.click()}>
          <ImageIcon className="w-5 h-5" />
        </Button>
        <Button size="icon" variant="ghost" title="Sticker" onClick={() => setShowStickers((v) => !v)}>
          <Smile className="w-5 h-5" />
        </Button>
        {showStickers && <StickerPicker onPick={(s) => sendSticker(s.emoji)} onClose={() => setShowStickers(false)} />}
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={editingId ? "Modifier…" : "Message"}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); doSend(); } }}
        />
        <VoiceRecorder onComplete={handleVoiceComplete} onError={handleVoiceError} />
        <Button
          size="icon"
          disabled={!text.trim() || send.isPending || editMut.isPending}
          onClick={doSend}
          className={send.isPending || editMut.isPending ? "opacity-60" : ""}
        >
          <Send className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
