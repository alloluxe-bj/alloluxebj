// ───────────────────────────────────────────────────────────────────────────
// WebRTC client — AUDIO ONLY, version minimale et fiable.
//
// Objectif: appel audio 1:1 (ou mesh N:N) qui marche, sans complexité inutile.
// Pas de vidéo, pas de replaceTrack, pas de renegotiation, pas de E2EE.
//
// Flow:
//   1. getUserMedia({ audio: true })
//   2. pc.addTrack(audioTrack, stream)
//   3. offerer (selfId < remoteId) → createOffer → setLocalDescription → send
//   4. answerer → setRemoteDescription → createAnswer → setLocalDescription → send
//   5. trickle ICE des deux côtés
//   6. pc.ontrack → on stocke le remote stream, l'UI le joue via <audio autoplay>
// ───────────────────────────────────────────────────────────────────────────
import { supabase } from "@/integrations/supabase/client";

export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "answer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "ice"; candidate: RTCIceCandidateInit; from?: string };

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" },
];

const log = (...a: any[]) => console.log("[call]", ...a);
const warn = (...a: any[]) => console.warn("[call]", ...a);

// ────────────────────────────────────────────────
// Signaling helper (used by GlobalCallProvider).
// ────────────────────────────────────────────────
export function subscribeSignals(
  callId: string,
  userId: string,
  onPayload: (p: SignalPayload, fromUser: string) => void,
) {
  const channel = supabase
    .channel(`call:${callId}:${userId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "call_signals", filter: `call_id=eq.${callId}` },
      (payload: any) => {
        const row = payload.new;
        if (!row || row.to_user !== userId) return;
        onPayload(row.payload as SignalPayload, row.from_user);
      },
    )
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

// ────────────────────────────────────────────────
// Mesh handle — API stable pour CallOverlay.
// Les méthodes vidéo/écran sont conservées mais
// désactivées (audio-only pour cette version).
// ────────────────────────────────────────────────
export interface MeshHandle {
  localStream: MediaStream;
  peers: Map<string, { pc: RTCPeerConnection; stream: MediaStream }>;
  addPeer: (remoteUserId: string) => Promise<void>;
  removePeer: (remoteUserId: string) => void;
  getRemoteStream: (remoteUserId: string) => MediaStream | undefined;
  handleSignal: (from: string, payload: SignalPayload) => Promise<void>;
  setMuted: (m: boolean) => void;
  setVideoOff: (v: boolean) => void;
  switchCamera: () => Promise<void>;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
  isScreenSharing: () => boolean;
  enableVideo: () => Promise<void>;
  hasVideo: () => boolean;
  getNetworkQuality: () => Promise<{ score: "good" | "medium" | "poor"; rttMs: number; lossPct: number; kbps: number }>;
  close: () => void;
}

export async function createMesh(opts: {
  withVideo: boolean; // ignoré — audio-only
  selfId: string;
  callId: string;
  sendSignal: (toUser: string, payload: SignalPayload) => Promise<void> | void;
  onRemoteUpdate: () => void;
  onVideoUpgrade?: (fromUserId: string) => void;
}): Promise<MeshHandle> {
  // 1) Capturer le micro — erreur explicite si refusé
  let localStream: MediaStream;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  } catch (err: any) {
    console.error("[call] ❌ getUserMedia AUDIO refusé:", err?.name, err?.message);
    throw new Error("Micro indisponible : " + (err?.message ?? "permission refusée"));
  }

  const audioTrack = localStream.getAudioTracks()[0];
  if (!audioTrack) throw new Error("Aucune piste audio capturée");
  audioTrack.enabled = true;
  log("✅ micro OK — track:", audioTrack.label, "enabled=", audioTrack.enabled, "readyState=", audioTrack.readyState);

  const peers = new Map<string, { pc: RTCPeerConnection; stream: MediaStream }>();

  function mkPeer(remoteUserId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    // Stream initial vide — sera REMPLACÉ par un nouveau MediaStream à chaque
    // réception d'une piste audio (pour forcer le re-bind dans <RemoteAudio>).
    const stream = new MediaStream();

    // → on n'ajoute QUE l'audio
    const sender = pc.addTrack(audioTrack, localStream);
    log("✅ AUDIO SENDER ajouté →", remoteUserId, "sender?", !!sender);

    pc.ontrack = (e) => {
      const t = e.track;
      log("✅ TRACK RECU:", t.kind, "←", remoteUserId,
        "enabled=", t.enabled, "readyState=", t.readyState, "muted=", t.muted);
      if (t.kind !== "audio") return;
      // IMPORTANT : on n'utilise PAS event.streams[0]. On crée un nouveau
      // MediaStream contenant uniquement la piste audio reçue, puis on
      // remplace la référence dans `peers` pour que React re-bind le
      // srcObject de l'<audio> (changement d'identité de stream).
      const fresh = new MediaStream([t]);
      const entry = peers.get(remoteUserId);
      if (entry) entry.stream = fresh;
      t.onunmute = () => log("remote audio unmuted ←", remoteUserId);
      t.onmute = () => warn("remote audio muted ←", remoteUserId);
      t.onended = () => warn("remote audio ended ←", remoteUserId);
      opts.onRemoteUpdate();
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        opts.sendSignal(remoteUserId, { type: "ice", candidate: e.candidate.toJSON() });
      }
    };

    pc.oniceconnectionstatechange = () => {
      log("iceConnectionState", remoteUserId, "=", pc.iceConnectionState);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      log("connectionState", remoteUserId, "=", s);
      if (s === "connected") {
        log("✅ peer connection établie avec", remoteUserId);
        pc.getReceivers().forEach((r) => {
          if (r.track?.kind === "audio") {
            log("  AUDIO RECEIVER:", "enabled=", r.track.enabled,
              "readyState=", r.track.readyState, "muted=", r.track.muted);
          }
        });
      }
    };

    peers.set(remoteUserId, { pc, stream });
    return pc;
  }

  async function addPeer(remoteUserId: string) {
    if (peers.has(remoteUserId)) return;
    const pc = mkPeer(remoteUserId);
    // Offerer déterministe : le plus petit selfId initie
    if (opts.selfId < remoteUserId) {
      try {
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        await opts.sendSignal(remoteUserId, { type: "offer", sdp: offer });
        log("→ offer envoyé à", remoteUserId);
      } catch (e) {
        warn("createOffer failed", e);
      }
    }
  }

  function removePeer(remoteUserId: string) {
    const p = peers.get(remoteUserId);
    if (!p) return;
    try { p.pc.close(); } catch {}
    peers.delete(remoteUserId);
    opts.onRemoteUpdate();
  }

  async function handleSignal(from: string, payload: SignalPayload) {
    let entry = peers.get(from);
    if (!entry) { mkPeer(from); entry = peers.get(from)!; }
    const pc = entry.pc;

    try {
      if (payload.type === "offer") {
        await pc.setRemoteDescription(payload.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await opts.sendSignal(from, { type: "answer", sdp: answer });
        log("→ answer envoyé à", from);
      } else if (payload.type === "answer") {
        await pc.setRemoteDescription(payload.sdp);
        log("← answer reçu de", from);
      } else if (payload.type === "ice") {
        try { await pc.addIceCandidate(payload.candidate); }
        catch (e) { warn("addIceCandidate failed", e); }
      }
    } catch (e) {
      warn("handleSignal error", payload.type, e);
    }
  }

  function setMuted(m: boolean) {
    localStream.getAudioTracks().forEach((t) => (t.enabled = !m));
    log("micro", m ? "MUTÉ" : "ACTIF");
  }

  // ── Vidéo / écran : désactivés pour cette version audio-only ──
  function setVideoOff(_v: boolean) { /* no-op */ }
  function hasVideo() { return false; }
  function isScreenSharing() { return false; }
  async function switchCamera() { throw new Error("Vidéo désactivée"); }
  async function startScreenShare() { throw new Error("Partage d'écran désactivé"); }
  async function stopScreenShare() { /* no-op */ }
  async function enableVideo() { throw new Error("Vidéo désactivée dans cette version"); }

  async function getNetworkQuality() {
    let rttSum = 0, rttN = 0, lossSum = 0, lossN = 0, kbpsSum = 0;
    for (const { pc } of peers.values()) {
      try {
        const stats = await pc.getStats();
        stats.forEach((r: any) => {
          if (r.type === "candidate-pair" && r.state === "succeeded" && typeof r.currentRoundTripTime === "number") {
            rttSum += r.currentRoundTripTime * 1000; rttN++;
          }
          if (r.type === "inbound-rtp" && !r.isRemote) {
            if (typeof r.packetsLost === "number" && typeof r.packetsReceived === "number"
              && (r.packetsLost + r.packetsReceived) > 0) {
              lossSum += r.packetsLost / (r.packetsLost + r.packetsReceived); lossN++;
            }
            if (typeof r.bytesReceived === "number") kbpsSum += (r.bytesReceived * 8) / 1000;
          }
        });
      } catch {}
    }
    const rttMs = rttN ? rttSum / rttN : 0;
    const lossPct = lossN ? (lossSum / lossN) * 100 : 0;
    let score: "good" | "medium" | "poor" = "good";
    if (rttMs > 400 || lossPct > 7) score = "poor";
    else if (rttMs > 200 || lossPct > 2) score = "medium";
    return { score, rttMs, lossPct, kbps: kbpsSum };
  }

  function close() {
    log("fermeture mesh — peers:", peers.size);
    peers.forEach(({ pc }) => { try { pc.close(); } catch {} });
    peers.clear();
    localStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
  }

  return {
    localStream, peers,
    addPeer, removePeer,
    getRemoteStream: (id) => peers.get(id)?.stream,
    handleSignal,
    setMuted, setVideoOff,
    switchCamera, startScreenShare, stopScreenShare, isScreenSharing,
    enableVideo, hasVideo,
    getNetworkQuality,
    close,
  };
}
