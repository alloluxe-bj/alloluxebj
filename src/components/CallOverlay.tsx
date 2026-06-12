import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  startCall, setParticipantStatus, endCall, sendSignal, getCallState, addCallParticipant,
} from "@/lib/calls.functions";
import { listContacts } from "@/lib/messaging.functions";
import { createMesh, type MeshHandle, type SignalPayload } from "@/lib/webrtc-client";
import { Button } from "@/components/ui/button";
import {
  Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Volume2, VolumeX,
  Users, UserPlus, Circle, StopCircle, X, SwitchCamera, MonitorUp, MonitorOff, Wifi,
} from "lucide-react";
import { notify } from "@/lib/notify";
import { startRingtone, stopRingtone } from "@/lib/ringtone";

// Module-level singleton: unlocked once on first user gesture, reused for the whole tab session.
// Prevents Safari/Chrome mobile from silently blocking subsequent audio elements.
let _audioCtx: AudioContext | null = null;
function primeAudio() {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (_audioCtx.state === "suspended") _audioCtx.resume().catch(() => {});
    // Play a 1-sample silent buffer to fully unlock the audio pipeline on iOS.
    const buf = _audioCtx.createBuffer(1, 1, 22050);
    const src = _audioCtx.createBufferSource();
    src.buffer = buf; src.connect(_audioCtx.destination); src.start(0);
  } catch (e) { console.warn("[call] primeAudio failed", e); }
}

export type ActiveCall = {
  role: "caller" | "callee";
  conversationId: string;
  peerUserId?: string;
  peerName: string;
  inviteeIds?: string[];
  kind: "audio" | "video";
  callId?: string;
};

/** Listen for any call invitation targeting the current user (handles direct + group). */
export function useIncomingCallWatcher(userId: string | undefined, onIncoming: (c: ActiveCall) => void) {
  useEffect(() => {
    if (!userId) return;
    const ch = supabase.channel(`call-invites-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_participants" }, async (payload: any) => {
        const row = payload.new;
        if (!row || row.user_id !== userId || row.status !== "invited") return;
        const { data: call } = await (supabase as any).from("calls")
          .select("id,conversation_id,caller_id,kind,is_group,status").eq("id", row.call_id).maybeSingle();
        if (!call || (call.status !== "ringing" && call.status !== "active")) return;
        const { data: prof } = await supabase.from("profiles").select("full_name,email").eq("id", call.caller_id).maybeSingle();
        notify({ kind: "assigned", title: "📞 Appel entrant", body: prof?.full_name ?? prof?.email ?? "" });
        onIncoming({
          role: "callee",
          conversationId: call.conversation_id,
          peerUserId: call.caller_id,
          peerName: (call.is_group ? "Appel de groupe – " : "") + (prof?.full_name ?? prof?.email ?? "Appelant"),
          kind: call.kind,
          callId: call.id,
        });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, onIncoming]);
}

function fmt(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function CallOverlay({ call, me, onClose }: { call: ActiveCall; me: any; onClose: () => void }) {
  const startFn = useServerFn(startCall);
  const partFn = useServerFn(setParticipantStatus);
  const endFn = useServerFn(endCall);
  const signalFn = useServerFn(sendSignal);
  const stateFn = useServerFn(getCallState);
  const addFn = useServerFn(addCallParticipant);
  const contactsFn = useServerFn(listContacts);

  const [callId, setCallId] = useState<string | null>(call.callId ?? null);
  const [phase, setPhase] = useState<"ringing" | "active" | "ended">("ringing");
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [duration, setDuration] = useState(0);
  const [participants, setParticipants] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [contacts, setContacts] = useState<any[]>([]);
  const [recording, setRecording] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);

  const meshRef = useRef<MeshHandle | null>(null);
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  // Kept for backward-compat; no longer attached to a DOM element.
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  // When play() is blocked by autoplay policy, we surface a "tap to enable" banner.
  const [audioBlocked, setAudioBlocked] = useState(false);
  // Prompt shown to the receiver when a remote peer activates their camera mid-call.
  const [upgradePrompt, setUpgradePrompt] = useState<{ fromUserId: string; name: string } | null>(null);

  // Ringtone
  useEffect(() => {
    if (phase === "ringing") startRingtone(call.role === "callee" ? "incoming" : "outgoing");
    else stopRingtone();
    return () => stopRingtone();
  }, [phase, call.role]);

  // Caller arrives here from a click handler — unlock audio immediately.
  useEffect(() => { if (call.role === "caller") primeAudio(); }, [call.role]);

  // Network quality probe (polls every 3s once active).
  const [netQuality, setNetQuality] = useState<{ score: "good" | "medium" | "poor"; rttMs: number; lossPct: number } | null>(null);
  useEffect(() => {
    if (phase !== "active") return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const m = meshRef.current;
      if (m && m.peers.size > 0) {
        try { const q = await m.getNetworkQuality(); setNetQuality({ score: q.score, rttMs: q.rttMs, lossPct: q.lossPct }); } catch {}
      }
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => { stop = true; clearInterval(id); };
  }, [phase]);

  // Caller: create the call row on mount
  useEffect(() => {
    if (call.role !== "caller" || callId) return;
    (async () => {
      try {
        const invitees = call.inviteeIds && call.inviteeIds.length
          ? call.inviteeIds
          : (call.peerUserId ? [call.peerUserId] : []);
        if (invitees.length === 0) { onClose(); return; }
        const c = await startFn({ data: { conversationId: call.conversationId, calleeIds: invitees, kind: call.kind } });
        setCallId(c.id);
      } catch (e: any) {
        notify({ kind: "info", title: "Erreur", body: e.message });
        onClose();
      }
    })();
  }, [call.role]);

  // Caller starts in "active" right away (they have joined themselves). For callee we wait for accept.
  useEffect(() => {
    if (call.role === "caller" && callId && phase === "ringing") {
      // wait until first callee accepts → status="active" via setParticipantStatus side-effect
    }
  }, [callId]);

  // Watch call + participants
  useEffect(() => {
    if (!callId) return;
    let cancelled = false;

    async function refreshState() {
      const s = await stateFn({ data: { callId: callId! } });
      if (cancelled) return;
      setParticipants(s.participants ?? []);
      if (s.call?.status === "active" && phase === "ringing") setPhase("active");
      if (s.call?.status === "ended" || s.call?.status === "missed" || s.call?.status === "declined") {
        setPhase("ended"); setTimeout(onClose, 600);
      }
      if (s.call?.started_at && !startedAtRef.current) {
        startedAtRef.current = new Date(s.call.started_at).getTime();
      }
    }
    refreshState();

    const ch1 = supabase.channel(`call-${callId}-state`)
      .on("postgres_changes", { event: "*", schema: "public", table: "call_participants", filter: `call_id=eq.${callId}` }, refreshState)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${callId}` }, refreshState)
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch1); };
  }, [callId, phase]);

  // Duration timer (synchronized via started_at)
  useEffect(() => {
    if (phase !== "active") return;
    const t = setInterval(() => {
      if (startedAtRef.current) setDuration(Date.now() - startedAtRef.current);
    }, 500);
    return () => clearInterval(t);
  }, [phase]);

  // Mesh + signaling once we are joined
  const joinedSelf = phase === "active" && (call.role === "caller" || phase === "active");
  useEffect(() => {
    if (!callId || !me?.userId || phase !== "active" || meshRef.current) return;
    let cancelled = false;
    let unsub: (() => void) | undefined;
    (async () => {
      try {
        const mesh = await createMesh({
          withVideo: call.kind === "video",
          selfId: me.userId,
          callId,
          sendSignal: async (toUser, payload) => { await signalFn({ data: { callId, toUser, payload } }); },
          onRemoteUpdate: refresh,
          onVideoUpgrade: (fromUserId) => {
            const p = participants.find((p) => p.user_id === fromUserId);
            const name = p?.name ?? "Un participant";
            // If we already have video on, no need to prompt — just refresh UI.
            if (meshRef.current?.hasVideo()) { refresh(); return; }
            setUpgradePrompt({ fromUserId, name });
            refresh();
          },
        });
        if (cancelled) { mesh.close(); return; }
        meshRef.current = mesh;
        if (localVideoRef.current) localVideoRef.current.srcObject = mesh.localStream;

        // Subscribe to signals
        const channel = supabase.channel(`call:${callId}:${me.userId}`)
          .on("postgres_changes", {
            event: "INSERT", schema: "public", table: "call_signals", filter: `call_id=eq.${callId}`,
          }, (payload: any) => {
            const row = payload.new;
            if (!row || row.to_user !== me.userId) return;
            mesh.handleSignal(row.from_user, row.payload as SignalPayload);
          })
          .subscribe();
        unsub = () => supabase.removeChannel(channel);
      } catch (e: any) {
        notify({ kind: "info", title: "Erreur média", body: e.message });
        onClose();
      }
    })();
    return () => { cancelled = true; unsub?.(); meshRef.current?.close(); meshRef.current = null; };
  }, [callId, me?.userId, phase]);

  // Add/remove peers based on participants joined status
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !me?.userId) return;
    const joinedOthers = participants.filter((p) => p.user_id !== me.userId && p.status === "joined").map((p) => p.user_id);
    // Add missing
    joinedOthers.forEach((id) => { if (!mesh.peers.has(id)) mesh.addPeer(id); });
    // Remove gone
    Array.from(mesh.peers.keys()).forEach((id) => { if (!joinedOthers.includes(id)) mesh.removePeer(id); });
  }, [participants, me?.userId]);

  // Caller: auto-miss after 30s if no acceptance
  useEffect(() => {
    if (call.role !== "caller" || phase !== "ringing" || !callId) return;
    const t = setTimeout(async () => {
      // mark all still-invited as missed
      await endFn({ data: { callId } });
      setPhase("ended"); setTimeout(onClose, 400);
    }, 30000);
    return () => clearTimeout(t);
  }, [phase, callId, call.role]);

  // Detect caller→active transition: as soon as any callee joins, the server sets call.status=active
  // Watched by refreshState above.

  async function accept() {
    if (!callId) return;
    primeAudio(); // critical: unlock playback inside the user gesture
    await partFn({ data: { callId, status: "joined" } });
    setPhase("active");
  }
  async function decline() {
    if (callId) await partFn({ data: { callId, status: "declined" } });
    setPhase("ended"); setTimeout(onClose, 200);
  }
  async function hangup() {
    if (!callId) { onClose(); return; }
    await partFn({ data: { callId, status: "left" } });
    setPhase("ended"); setTimeout(onClose, 200);
  }

  function toggleMute() { const m = !muted; setMuted(m); meshRef.current?.setMuted(m); }
  function toggleVideo() { const v = !videoOff; setVideoOff(v); meshRef.current?.setVideoOff(v); }
  async function flipCamera() {
    try { await meshRef.current?.switchCamera(); }
    catch (e: any) { notify({ kind: "info", title: "Caméra", body: e?.message || "Bascule impossible" }); }
  }
  async function toggleScreenShare() {
    const mesh = meshRef.current; if (!mesh) return;
    try {
      if (mesh.isScreenSharing()) { await mesh.stopScreenShare(); setScreenSharing(false); }
      else { await mesh.startScreenShare(); setScreenSharing(true); }
    } catch (e: any) {
      notify({ kind: "info", title: "Partage d'écran", body: e?.message || "Action annulée" });
    }
  }
  async function toggleSpeaker() {
    setSpeaker((s) => !s);
  }
  async function enableVideoUpgrade() {
    try { await meshRef.current?.enableVideo(); refresh(); }
    catch (e: any) { notify({ kind: "info", title: "Caméra", body: e?.message || "Activation impossible" }); }
  }

  function toggleRecord() {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (recording) {
      try { recRef.current?.stop(); } catch {}
      setRecording(false);
      return;
    }
    try {
      // Mix local + remote audio tracks
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const mix = (s: MediaStream) => {
        s.getAudioTracks().forEach((t) => {
          try { ctx.createMediaStreamSource(new MediaStream([t])).connect(dest); } catch {}
        });
      };
      mix(mesh.localStream);
      mesh.peers.forEach(({ stream }) => mix(stream));
      const mr = new MediaRecorder(dest.stream, { mimeType: "audio/webm" });
      recChunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size) recChunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(recChunksRef.current, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `appel-${Date.now()}.webm`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      };
      mr.start();
      recRef.current = mr;
      setRecording(true);
    } catch (e: any) {
      notify({ kind: "info", title: "Enregistrement impossible", body: e.message });
    }
  }

  async function openAdd() {
    if (!contacts.length) {
      const c = await contactsFn();
      setContacts(c);
    }
    setShowAdd(true);
  }

  async function invite(userId: string) {
    if (!callId) return;
    try {
      await addFn({ data: { callId, userId } });
      setShowAdd(false);
    } catch (e: any) {
      notify({ kind: "info", title: "Erreur", body: e.message });
    }
  }

  const joined = participants.filter((p) => p.status === "joined");
  const isGroup = participants.length > 2;
  const remoteJoined = joined.filter((p) => p.user_id !== me?.userId);
  const showAcceptDecline = phase === "ringing" && call.role === "callee";

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-slate-900 to-black flex flex-col text-white">
      {/* Header */}
      <div className="text-center pt-8 pb-4">
        <div className="text-xs uppercase opacity-70 tracking-wider">
          {phase === "ringing" ? (call.role === "caller" ? "Appel sortant…" : "Appel entrant") : phase === "active" ? "En communication" : "Terminé"}
        </div>
        <div className="text-2xl font-bold mt-2 px-4">
          {isGroup ? `Appel de groupe (${joined.length})` : call.peerName}
        </div>
        <div className="text-xs opacity-70 mt-1">{call.kind === "video" ? "Vidéo" : "Audio"}</div>
        {phase === "active" && (
          <div className="text-2xl font-mono mt-3 tabular-nums flex items-center justify-center gap-3">
            <span>{fmt(duration)}</span>
            {netQuality && (
              <span title={`RTT ${Math.round(netQuality.rttMs)}ms · perte ${netQuality.lossPct.toFixed(1)}%`}
                    className="text-xs font-sans flex items-center gap-1 px-2 py-1 rounded-full bg-white/10">
                <Wifi className="w-3 h-3" />
                <span className={
                  netQuality.score === "good" ? "text-emerald-300"
                  : netQuality.score === "medium" ? "text-amber-300" : "text-red-400"
                }>
                  {netQuality.score === "good" ? "🟢" : netQuality.score === "medium" ? "🟡" : "🔴"}
                </span>
              </span>
            )}
          </div>
        )}
        {phase === "ringing" && (
          <div className="flex justify-center gap-1 mt-4">
            {[0, 1, 2].map((i) => (
              <span key={i} className="w-2 h-2 rounded-full bg-white/80 animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
            ))}
          </div>
        )}
      </div>

      {/* Streams */}
      <div className="flex-1 overflow-auto p-3">
        <ParticipantGrid
          participants={participants}
          joined={joined}
          me={me}
          mesh={meshRef.current}
          kind={call.kind}
          phase={phase}
          videoOff={videoOff}
          muted={muted}
          localVideoRef={localVideoRef}
          focusedId={focusedId}
          onFocus={(id) => setFocusedId((cur) => cur === id ? null : id)}
        />
        {phase === "active" && joined.length < participants.length && (
          <div className="text-center text-xs opacity-60 mt-3">
            En attente : {participants.filter((p) => p.status === "invited").map((p) => p.name).join(", ")}
          </div>
        )}
      </div>

      {/* (No global <audio> sink — per-peer RemoteAudio elements handle playback below.) */}
      {/* Hidden audio sinks attaching remote streams (always-on) */}
      {phase === "active" && Array.from(meshRef.current?.peers.entries() ?? []).map(([id, p]) => (
        <RemoteAudio key={id} stream={p.stream} volume={speaker ? 1 : 0.3} onBlocked={setAudioBlocked} />
      ))}

      {/* Autoplay-blocked fallback — appears when browser refuses to play remote audio. */}
      {audioBlocked && phase === "active" && (
        <button
          onClick={() => { primeAudio(); setAudioBlocked(false); }}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] bg-yellow-400 text-black px-4 py-2 rounded-full font-semibold shadow-2xl animate-pulse">
          🔊 Touchez ici pour activer le son
        </button>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3 px-4 pb-8 pt-4 bg-black/40">
        {showAcceptDecline ? (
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
            {/* Video toggle: works for video calls AND for audio calls after enabling camera */}
            {(call.kind === "video" || meshRef.current?.hasVideo()) && (
              <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={toggleVideo} title="Vidéo">
                {videoOff ? <VideoOff /> : <Video />}
              </Button>
            )}
            {/* Enable camera mid-call (audio→video upgrade) */}
            {call.kind === "audio" && !meshRef.current?.hasVideo() && (
              <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={enableVideoUpgrade} title="Activer la caméra">
                <Video />
              </Button>
            )}
            {(call.kind === "video" || meshRef.current?.hasVideo()) && !screenSharing && (
              <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={flipCamera} title="Changer de caméra">
                <SwitchCamera />
              </Button>
            )}
            <Button size="icon" variant={screenSharing ? "default" : "secondary"} className="rounded-full w-12 h-12" onClick={toggleScreenShare} title={screenSharing ? "Arrêter le partage" : "Partager l'écran"}>
              {screenSharing ? <MonitorOff /> : <MonitorUp />}
            </Button>
            <Button size="icon" variant="secondary" className="rounded-full w-12 h-12" onClick={openAdd} title="Ajouter">
              <UserPlus />
            </Button>
            <Button size="icon" variant={recording ? "destructive" : "secondary"} className="rounded-full w-12 h-12" onClick={toggleRecord} title={recording ? "Arrêter l'enregistrement" : "Enregistrer"}>
              {recording ? <StopCircle /> : <Circle />}
            </Button>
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

      {/* Add participant modal */}
      {showAdd && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center" onClick={() => setShowAdd(false)}>
          <div className="bg-background text-foreground w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 max-h-[70vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold flex items-center gap-2"><Users className="w-4 h-4" /> Ajouter à l'appel</h2>
              <button onClick={() => setShowAdd(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-1">
              {contacts.filter((c) => !participants.some((p) => p.user_id === c.id)).map((c) => (
                <button key={c.id} onClick={() => invite(c.id)}
                  className="w-full text-left p-3 rounded-lg hover:bg-accent">{c.name}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {upgradePrompt && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="bg-card text-card-foreground rounded-xl shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">📹 {upgradePrompt.name} a activé la vidéo</h2>
              <p className="text-sm text-muted-foreground">Voulez-vous rejoindre l'appel vidéo en activant votre caméra ?</p>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setUpgradePrompt(null)}>Refuser</Button>
              <Button
                onClick={async () => {
                  const prompt = upgradePrompt;
                  setUpgradePrompt(null);
                  try {
                    await meshRef.current?.enableVideo();
                    refresh();
                    notify({ kind: "info", title: "Caméra activée", body: `Vous avez rejoint l'appel vidéo de ${prompt.name}` });
                  } catch (e: any) {
                    notify({ kind: "info", title: "Caméra", body: e?.message || "Activation impossible" });
                  }
                }}
              >
                Accepter
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Cleanly attach a MediaStream to an audio element + monitor RMS to flag "speaking". */
function useSpeakingDetector(stream: MediaStream | null | undefined) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    let raf = 0;
    let ctx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let data: Uint8Array;
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      src.connect(analyser);
      const tick = () => {
        analyser!.getByteTimeDomainData(data as Uint8Array<ArrayBuffer>);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / data.length);
        setSpeaking(rms > 0.05);
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
    return () => { cancelAnimationFrame(raf); try { ctx?.close(); } catch {} };
  }, [stream]);
  return speaking;
}

function roleTone(role?: string) {
  switch (role) {
    case "admin": return "bg-primary/20 text-primary border-primary/40";
    case "assistant": return "bg-blue-500/20 text-blue-200 border-blue-400/40";
    case "delivery": return "bg-amber-500/20 text-amber-200 border-amber-400/40";
    case "supplier": return "bg-emerald-500/20 text-emerald-200 border-emerald-400/40";
    default: return "bg-white/10 text-white/80 border-white/20";
  }
}

function ParticipantCard({
  name, role, isMe, stream, videoEnabled, muted, speaking, focused, onClick,
}: {
  name: string; role?: string; isMe?: boolean;
  stream: MediaStream | null | undefined;
  videoEnabled: boolean; muted?: boolean; speaking: boolean;
  focused?: boolean; onClick?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream, videoEnabled]);
  const initials = (name ?? "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <button
      onClick={onClick}
      className={`group relative aspect-square sm:aspect-video bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl overflow-hidden border-2 shadow-xl transition-all duration-300 text-left
        ${speaking ? "border-emerald-400 ring-4 ring-emerald-400/30 scale-[1.02]" : "border-white/10"}
        ${focused ? "ring-4 ring-primary/60" : ""}`}
      style={{ animation: speaking ? "pulse 1.4s ease-in-out infinite" : undefined }}
    >
      {videoEnabled && stream && stream.getVideoTracks().some((t) => t.enabled) ? (
        // Always mute the <video> element — audio is handled by a dedicated <RemoteAudio>
        // sink in the parent. Without muted, the <video> would replay the remote stream's
        // audio in parallel (double audio) AND its autoplay can be blocked by the browser.
        <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center text-3xl font-bold shadow-2xl ${speaking ? "bg-emerald-500/30" : "bg-white/10"} backdrop-blur`}>
            {initials}
          </div>
        </div>
      )}
      {/* Speaking pulse ring */}
      {speaking && (
        <span className="absolute inset-0 rounded-2xl ring-2 ring-emerald-400/60 animate-ping pointer-events-none" />
      )}
      {/* Footer overlay */}
      <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/80 to-transparent flex items-end justify-between">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white truncate">{isMe ? "Moi" : name}</div>
          {role && (
            <span className={`inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded-full border ${roleTone(role)}`}>
              {role === "admin" ? "Admin" : role === "assistant" ? "Assistant" : role === "supplier" ? "Fournisseur" : "Livreur"}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {muted && <span className="bg-red-500/90 text-white p-1 rounded-full"><MicOff className="w-3 h-3" /></span>}
          {!videoEnabled && <span className="bg-slate-700/90 text-white p-1 rounded-full"><VideoOff className="w-3 h-3" /></span>}
        </div>
      </div>
    </button>
  );
}

function ParticipantGrid({
  participants, joined, me, mesh, kind, phase, videoOff, muted, localVideoRef, focusedId, onFocus,
}: {
  participants: any[]; joined: any[]; me: any; mesh: MeshHandle | null;
  kind: "audio" | "video"; phase: "ringing" | "active" | "ended";
  videoOff: boolean; muted: boolean;
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  focusedId: string | null; onFocus: (id: string) => void;
}) {
  // Build a unified card list: me first + each remote joined participant.
  const remoteJoined = joined.filter((p) => p.user_id !== me?.userId);
  const cards: Array<{ id: string; name: string; isMe: boolean; muted?: boolean }> = [
    { id: me?.userId ?? "me", name: "Moi", isMe: true, muted },
    ...remoteJoined.map((p) => ({ id: p.user_id, name: p.name, isMe: false })),
  ];
  const n = cards.length;
  const gridCols = n <= 1 ? "grid-cols-1"
    : n === 2 ? "grid-cols-1 sm:grid-cols-2"
    : n <= 4 ? "grid-cols-2"
    : "grid-cols-2 sm:grid-cols-3";

  if (phase !== "active") {
    // Pre-call: simple centered avatars
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <div className="flex flex-wrap justify-center gap-4">
          {(participants.length ? participants : cards).map((p: any) => {
            const name = p.name ?? "Moi";
            return (
              <div key={p.id ?? p.user_id} className="flex flex-col items-center animate-pulse">
                <div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center text-2xl font-bold backdrop-blur">
                  {(name ?? "?").charAt(0).toUpperCase()}
                </div>
                <div className="text-xs mt-2 max-w-[100px] truncate">{name}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className={`grid gap-3 ${gridCols} max-w-5xl mx-auto`}>
      {cards.map((c) => (
        <ParticipantCardWrapper
          key={c.id}
          card={c}
          mesh={mesh}
          kind={kind}
          videoOff={videoOff}
          localVideoRef={localVideoRef}
          focused={focusedId === c.id}
          onClick={() => onFocus(c.id)}
        />
      ))}
    </div>
  );
}

function ParticipantCardWrapper({
  card, mesh, kind, videoOff, localVideoRef, focused, onClick,
}: {
  card: { id: string; name: string; isMe: boolean; muted?: boolean };
  mesh: MeshHandle | null;
  kind: "audio" | "video";
  videoOff: boolean;
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  focused: boolean; onClick: () => void;
}) {
  const stream = card.isMe ? (mesh?.localStream ?? null) : (mesh?.getRemoteStream(card.id) ?? null);
  const speaking = useSpeakingDetector(stream);
  // Render video whenever the stream actually has an enabled video track — this
  // makes audio→video upgrades and screen shares appear without restarting the call.
  const hasVideoTrack = !!stream && stream.getVideoTracks().some((t) => t.enabled);
  const videoEnabled = hasVideoTrack && (!card.isMe || !videoOff);
  return (
    <div className="contents">
      {/* If me, also wire local <video> ref for the existing autoplay logic */}
      {card.isMe && (
        <video ref={localVideoRef} autoPlay playsInline muted className="hidden" />
      )}
      <ParticipantCard
        name={card.name}
        isMe={card.isMe}
        stream={stream}
        videoEnabled={videoEnabled}
        muted={card.muted}
        speaking={speaking}
        focused={focused}
        onClick={onClick}
      />
    </div>
  );
}

function RemoteAudio({
  stream, volume, onBlocked,
}: {
  stream: MediaStream;
  volume: number;
  onBlocked?: (blocked: boolean) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  // Audio-only derived stream — sharing the SAME MediaStream between <video> and
  // <audio> elements steals the audio pipeline on iOS/Safari (silent video calls).
  const audioOnlyRef = useRef<MediaStream>(new MediaStream());
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const audioOnly = audioOnlyRef.current;
    const sync = () => {
      const wanted = stream.getAudioTracks();
      wanted.forEach((t) => { if (!audioOnly.getTracks().includes(t)) audioOnly.addTrack(t); });
      audioOnly.getTracks().forEach((t) => { if (!wanted.includes(t)) audioOnly.removeTrack(t); });
    };
    sync();
    el.srcObject = audioOnly;
    el.volume = volume;
    el.muted = false;
    (el as any).playsInline = true;

    let cancelled = false;
    let attempts = 0;
    const tryPlay = () => {
      if (cancelled) return;
      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          attempts = 0;
          onBlocked?.(false);
          const tracks = audioOnly.getAudioTracks();
          console.log("[call] ✅ audio element playing — tracks=", tracks.length,
            "enabled=", tracks.map((t) => t.enabled),
            "readyState=", tracks.map((t) => t.readyState),
            "muted=", tracks.map((t) => t.muted),
            "el.muted=", el.muted, "el.volume=", el.volume, "el.paused=", el.paused);
        }).catch((err) => {
          console.warn("[call] remote audio play() rejected", err?.name, err?.message);
          if (attempts++ < 4) setTimeout(tryPlay, 400);
          else onBlocked?.(true);
        });
      }
    };
    tryPlay();

    const onAdd = (e: any) => {
      if (e?.track?.kind === "audio") { sync(); attempts = 0; tryPlay(); }
    };
    const onRemove = (e: any) => { if (e?.track?.kind === "audio") sync(); };
    stream.addEventListener("addtrack", onAdd);
    stream.addEventListener("removetrack", onRemove);
    audioOnly.getAudioTracks().forEach((t) => {
      t.onunmute = () => { console.log("[call] remote audio track unmuted"); tryPlay(); };
      t.onended = () => console.warn("[call] remote audio track ended");
    });
    const onVis = () => { if (document.visibilityState === "visible") tryPlay(); };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      stream.removeEventListener("addtrack", onAdd);
      stream.removeEventListener("removetrack", onRemove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [stream, volume, onBlocked]);
  return <audio ref={ref} autoPlay playsInline />;
}
