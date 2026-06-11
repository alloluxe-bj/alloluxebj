import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { startCall, updateCallStatus, sendSignal } from "@/lib/calls.functions";
import { createPeer, subscribeSignals, type PeerHandle, type SignalPayload } from "@/lib/webrtc-client";
import { Button } from "@/components/ui/button";
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { notify } from "@/lib/notify";
import { startRingtone, stopRingtone } from "@/lib/ringtone";

export type ActiveCall = {
  role: "caller" | "callee";
  conversationId: string;
  peerUserId: string;
  peerName: string;
  kind: "audio" | "video";
  callId?: string;
};

export function useIncomingCallWatcher(userId: string | undefined, onIncoming: (c: ActiveCall) => void) {
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`calls-incoming-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "calls" }, async (payload: any) => {
        const row = payload.new;
        if (!row || row.callee_id !== userId || row.status !== "ringing") return;
        const { data: prof } = await supabase.from("profiles").select("full_name,email").eq("id", row.caller_id).maybeSingle();
        notify({ kind: "assigned", title: "📞 Appel entrant", body: prof?.full_name ?? prof?.email ?? "" });
        onIncoming({
          role: "callee",
          conversationId: row.conversation_id,
          peerUserId: row.caller_id,
          peerName: prof?.full_name ?? prof?.email ?? "Appelant",
          kind: row.kind,
          callId: row.id,
        });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId, onIncoming]);
}

function formatDuration(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m.toString().padStart(2, "0")}:${r.toString().padStart(2, "0")}`;
}

export function CallOverlay({ call, me, onClose }: { call: ActiveCall; me: any; onClose: () => void }) {
  const startFn = useServerFn(startCall);
  const statusFn = useServerFn(updateCallStatus);
  const signalFn = useServerFn(sendSignal);

  const [callId, setCallId] = useState<string | null>(call.callId ?? null);
  const [phase, setPhase] = useState<"ringing" | "active" | "ended">("ringing");
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [duration, setDuration] = useState(0);
  const startedAtRef = useRef<number | null>(null);

  const peerRef = useRef<PeerHandle | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  // Ringtone on entry, stop when active/ended
  useEffect(() => {
    if (phase === "ringing") startRingtone(call.role === "callee" ? "incoming" : "outgoing");
    else stopRingtone();
    return () => stopRingtone();
  }, [phase, call.role]);

  // Duration timer
  useEffect(() => {
    if (phase !== "active") return;
    startedAtRef.current = startedAtRef.current ?? Date.now();
    const t = setInterval(() => setDuration(Date.now() - (startedAtRef.current ?? Date.now())), 500);
    return () => clearInterval(t);
  }, [phase]);

  // Caller: create call row immediately
  useEffect(() => {
    if (call.role !== "caller" || callId) return;
    (async () => {
      try {
        const c = await startFn({ data: { conversationId: call.conversationId, calleeId: call.peerUserId, kind: call.kind } });
        setCallId(c.id);
      } catch (e: any) {
        notify({ kind: "info", title: "Erreur", body: e.message });
        onClose();
      }
    })();
  }, [call.role]);

  // WebRTC + signaling
  useEffect(() => {
    if (!callId || !me?.userId) return;
    let cancelled = false;
    let unsub: (() => void) | undefined;
    let statusCh: any = null;

    (async () => {
      try {
        const peer = await createPeer({
          withVideo: call.kind === "video",
          onIce: (cand) => signalFn({ data: { callId, toUser: call.peerUserId, payload: { type: "ice", candidate: cand } } }),
          onTrack: (stream) => {
            if (remoteVideoRef.current) remoteVideoRef.current.srcObject = stream;
            if (remoteAudioRef.current) remoteAudioRef.current.srcObject = stream;
          },
        });
        if (cancelled) { peer.close(); return; }
        peerRef.current = peer;
        if (localVideoRef.current) localVideoRef.current.srcObject = peer.localStream;

        unsub = subscribeSignals(callId, me.userId, async (payload: SignalPayload) => {
          const pc = peer.pc;
          if (payload.type === "offer") {
            await pc.setRemoteDescription(payload.sdp);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await signalFn({ data: { callId, toUser: call.peerUserId, payload: { type: "answer", sdp: answer } } });
          } else if (payload.type === "answer") {
            await pc.setRemoteDescription(payload.sdp);
          } else if (payload.type === "ice") {
            try { await pc.addIceCandidate(payload.candidate); } catch {}
          }
        });

        // Watch call status changes
        statusCh = supabase.channel(`call-status-${callId}`)
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${callId}` }, async (payload: any) => {
            const row = payload.new;
            if (row.status === "active") {
              if (call.role === "caller" && peer.pc.signalingState === "stable") {
                const offer = await peer.pc.createOffer();
                await peer.pc.setLocalDescription(offer);
                await signalFn({ data: { callId, toUser: call.peerUserId, payload: { type: "offer", sdp: offer } } });
              }
              setPhase("active");
            } else if (row.status === "declined" || row.status === "ended" || row.status === "missed") {
              setPhase("ended");
              setTimeout(onClose, 600);
            }
          })
          .subscribe();
      } catch (e: any) {
        notify({ kind: "info", title: "Erreur appel", body: e.message });
        onClose();
      }
    })();

    return () => {
      cancelled = true;
      unsub?.();
      if (statusCh) supabase.removeChannel(statusCh);
      peerRef.current?.close();
      peerRef.current = null;
    };
  }, [callId, me?.userId]);

  // Auto-miss after 30s ringing (caller side only)
  useEffect(() => {
    if (call.role !== "caller" || phase !== "ringing" || !callId) return;
    const t = setTimeout(async () => {
      try { await statusFn({ data: { callId, status: "missed" } }); } catch {}
      setPhase("ended");
      setTimeout(onClose, 400);
    }, 30000);
    return () => clearTimeout(t);
  }, [phase, callId, call.role]);

  async function accept() {
    if (!callId) return;
    await statusFn({ data: { callId, status: "active" } });
    setPhase("active");
  }
  async function decline() {
    if (callId) await statusFn({ data: { callId, status: "declined" } });
    setPhase("ended"); setTimeout(onClose, 200);
  }
  async function hangup() {
    if (callId) await statusFn({ data: { callId, status: "ended" } });
    setPhase("ended"); setTimeout(onClose, 200);
  }
  function toggleMute() {
    const tracks = peerRef.current?.localStream.getAudioTracks() ?? [];
    tracks.forEach((t) => (t.enabled = !t.enabled));
    setMuted((m) => !m);
  }
  function toggleVideo() {
    const tracks = peerRef.current?.localStream.getVideoTracks() ?? [];
    tracks.forEach((t) => (t.enabled = !t.enabled));
    setVideoOff((v) => !v);
  }
  async function toggleSpeaker() {
    const next = !speaker;
    setSpeaker(next);
    const el = remoteAudioRef.current ?? remoteVideoRef.current;
    if (!el) return;
    el.volume = next ? 1 : 0.3;
    // Try selecting speaker sink if supported
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const out = devices.find((d) => d.kind === "audiooutput" && (next ? /speaker|haut/i.test(d.label) : /earpiece|écouteur/i.test(d.label)));
      if (out && (el as any).setSinkId) await (el as any).setSinkId(out.deviceId);
    } catch {}
  }

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-slate-900 to-black flex flex-col items-center justify-between p-6 text-white">
      <div className="text-center mt-8">
        <div className="text-sm opacity-70 uppercase tracking-wider">
          {phase === "ringing" ? (call.role === "caller" ? "Appel sortant…" : "Appel entrant") : phase === "active" ? "En communication" : "Terminé"}
        </div>
        <div className="text-3xl font-bold mt-3">{call.peerName}</div>
        <div className="text-sm opacity-70 mt-1">{call.kind === "video" ? "Vidéo" : "Audio"}</div>
        {phase === "active" && (
          <div className="text-2xl font-mono mt-4 tabular-nums">{formatDuration(duration)}</div>
        )}
        {phase === "ringing" && (
          <div className="flex justify-center gap-1 mt-6">
            {[0, 1, 2].map((i) => (
              <span key={i} className="w-2 h-2 rounded-full bg-white/80 animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
            ))}
          </div>
        )}
      </div>

      {call.kind === "video" ? (
        <div className="relative w-full max-w-md aspect-[3/4] bg-black rounded-xl overflow-hidden shadow-2xl">
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
          <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-2 right-2 w-24 h-32 rounded-lg border-2 border-white object-cover" />
        </div>
      ) : (
        <div className="flex items-center justify-center">
          <div className="w-32 h-32 rounded-full bg-white/10 flex items-center justify-center text-5xl font-bold">
            {call.peerName.charAt(0).toUpperCase()}
          </div>
        </div>
      )}
      <audio ref={remoteAudioRef} autoPlay />

      <div className="flex items-center gap-4 mb-8">
        {phase === "ringing" && call.role === "callee" ? (
          <>
            <Button size="icon" variant="destructive" className="rounded-full w-16 h-16" onClick={decline}>
              <PhoneOff className="w-6 h-6" />
            </Button>
            <Button size="icon" className="rounded-full w-16 h-16 bg-green-600 hover:bg-green-700" onClick={accept}>
              <Phone className="w-6 h-6" />
            </Button>
          </>
        ) : phase === "active" ? (
          <>
            <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={toggleMute} title="Micro">
              {muted ? <MicOff /> : <Mic />}
            </Button>
            <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={toggleSpeaker} title="Haut-parleur">
              {speaker ? <Volume2 /> : <VolumeX />}
            </Button>
            {call.kind === "video" && (
              <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={toggleVideo} title="Vidéo">
                {videoOff ? <VideoOff /> : <Video />}
              </Button>
            )}
            <Button size="icon" variant="destructive" className="rounded-full w-14 h-14" onClick={hangup}>
              <PhoneOff />
            </Button>
          </>
        ) : (
          <Button size="icon" variant="destructive" className="rounded-full w-14 h-14" onClick={hangup}>
            <PhoneOff />
          </Button>
        )}
      </div>
    </div>
  );
}
