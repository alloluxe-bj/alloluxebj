import { supabase } from "@/integrations/supabase/client";

export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "answer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "ice"; candidate: RTCIceCandidateInit; from?: string };

// Public STUN + free OpenRelay TURN (Metered) — TURN is essential for calls that
// cross symmetric NATs (mobile data ↔ wifi). These credentials are public/free
// and rate-limited; for production traffic, replace with your own TURN provider.
const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
  { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" },
];

function logCall(...args: any[]) {
  // eslint-disable-next-line no-console
  console.log("[call]", ...args);
}

export interface PeerHandle {
  pc: RTCPeerConnection;
  localStream: MediaStream;
  remoteStream: MediaStream;
  close: () => void;
}

/** Single PeerConnection (1:1 calls or one leg of a mesh). */
export async function createPeer(opts: {
  withVideo: boolean;
  localStream?: MediaStream;
  onIce: (cand: RTCIceCandidateInit) => void;
  onTrack: (stream: MediaStream) => void;
}): Promise<PeerHandle> {
  const localStream = opts.localStream ?? await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: opts.withVideo ? { facingMode: "user" } : false,
  });
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const remoteStream = new MediaStream();
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  pc.ontrack = (e) => {
    e.streams[0].getTracks().forEach((t) => { if (!remoteStream.getTracks().includes(t)) remoteStream.addTrack(t); });
    opts.onTrack(remoteStream);
  };
  pc.onicecandidate = (e) => { if (e.candidate) opts.onIce(e.candidate.toJSON()); };

  return {
    pc, localStream, remoteStream,
    close: () => {
      try { pc.close(); } catch {}
      // Only stop tracks if we created the stream ourselves
      if (!opts.localStream) localStream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Subscribe to signaling rows targeted at me for a given call. */
export function subscribeSignals(callId: string, userId: string, onPayload: (p: SignalPayload, fromUser: string) => void) {
  const channel = supabase
    .channel(`call:${callId}:${userId}`)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "call_signals",
      filter: `call_id=eq.${callId}`,
    }, (payload: any) => {
      const row = payload.new;
      if (!row || row.to_user !== userId) return;
      onPayload(row.payload as SignalPayload, row.from_user);
    })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/**
 * Mesh manager: one local stream shared with N PeerConnections (one per remote user).
 * Deterministic offerer: the lexicographically smaller userId initiates the offer.
 */
export interface MeshHandle {
  localStream: MediaStream;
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
  /** Add camera video track to an in-progress audio call (audio→video upgrade). */
  enableVideo: () => Promise<void>;
  hasVideo: () => boolean;
  /** Sample WebRTC stats — returns aggregate quality across peers. */
  getNetworkQuality: () => Promise<{ score: "good" | "medium" | "poor"; rttMs: number; lossPct: number; kbps: number }>;
  close: () => void;
  peers: Map<string, { pc: RTCPeerConnection; stream: MediaStream }>;
}

export async function createMesh(opts: {
  withVideo: boolean;
  selfId: string;
  callId: string;
  sendSignal: (toUser: string, payload: SignalPayload) => Promise<void> | void;
  onRemoteUpdate: () => void;
  onVideoUpgrade?: (fromUserId: string) => void;
}): Promise<MeshHandle> {
  let facing: "user" | "environment" = "user";
  // Quality audio constraints — essential for call clarity over mobile networks.
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 48000,
    } as MediaTrackConstraints,
    video: opts.withVideo ? { facingMode: facing } : false,
  });
  // Explicitly enable + log all tracks acquired
  localStream.getTracks().forEach((t) => {
    t.enabled = true;
    logCall("local track acquired", t.kind, "enabled=", t.enabled, "label=", t.label);
  });
  const peers = new Map<string, { pc: RTCPeerConnection; stream: MediaStream }>();

  let originalVideoTrack: MediaStreamTrack | null = localStream.getVideoTracks()[0] ?? null;
  let screenStream: MediaStream | null = null;

  function mkPeer(remoteUserId: string) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const stream = new MediaStream();
    localStream.getTracks().forEach((t) => {
      const sender = pc.addTrack(t, localStream);
      if (t.kind === "audio") {
        console.log("[call] ✅ AUDIO SENDER présent →", remoteUserId,
          "enabled=", t.enabled, "readyState=", t.readyState, "muted=", t.muted,
          "sender?", !!sender);
      } else {
        logCall("addTrack →", remoteUserId, t.kind, "enabled=", t.enabled);
      }
    });
    pc.ontrack = (e) => {
      const t = e.track;
      if (t.kind === "audio") {
        console.log("[call] ✅ TRACK RECU: audio ←", remoteUserId,
          "enabled=", t.enabled, "readyState=", t.readyState, "muted=", t.muted,
          "streams=", e.streams.length);
      } else {
        console.log("[call] ✅ TRACK RECU:", t.kind, "←", remoteUserId, "streams=", e.streams.length);
      }
      e.streams[0].getTracks().forEach((tr) => {
        if (!stream.getTracks().includes(tr)) stream.addTrack(tr);
      });
      t.onunmute = () => console.log("[call] remote", t.kind, "track unmuted ←", remoteUserId,
        "enabled=", t.enabled, "readyState=", t.readyState);
      t.onmute = () => console.warn("[call] remote", t.kind, "track muted ←", remoteUserId);
      t.onended = () => console.warn("[call] remote", t.kind, "track ended ←", remoteUserId);
      opts.onRemoteUpdate();
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) opts.sendSignal(remoteUserId, { type: "ice", candidate: e.candidate.toJSON() });
    };
    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      console.log("[call] iceConnectionState", remoteUserId, "=", s);
      if (s === "connected" || s === "completed") {
        console.log("[call] ✅ ICE transport up with", remoteUserId);
      }
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      console.log("[call] connectionState", remoteUserId, "=", s);
      if (s === "connected") {
        console.log("[call] ✅ peer connection connected with", remoteUserId);
        // Dump receiver track state once the transport is up
        pc.getReceivers().forEach((r) => {
          if (r.track) console.log("[call]   receiver", r.track.kind,
            "enabled=", r.track.enabled, "readyState=", r.track.readyState, "muted=", r.track.muted);
        });
      }
    };
    peers.set(remoteUserId, { pc, stream });
    return pc;
  }

  async function addPeer(remoteUserId: string) {
    if (peers.has(remoteUserId)) return;
    const pc = mkPeer(remoteUserId);
    if (opts.selfId < remoteUserId) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await opts.sendSignal(remoteUserId, { type: "offer", sdp: offer });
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
    // Custom non-SDP signal: peer activated their camera mid-call.
    if ((payload as any).type === "video-upgrade") {
      console.log("[call] 📹 remote video-upgrade signal from", from);
      try { (opts as any).onVideoUpgrade?.(from); } catch {}
      return;
    }
    if (payload.type === "offer") {
      // Glare handling: if we're not stable, rollback our local description first
      if (pc.signalingState !== "stable") {
        try { await pc.setLocalDescription({ type: "rollback" } as any); } catch (e) { console.warn("[call] rollback failed", e); }
      }
      await pc.setRemoteDescription(payload.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await opts.sendSignal(from, { type: "answer", sdp: answer });
      setTimeout(() => dumpTrackState(from, "AFTER answer (remote upgrade)"), 100);
    } else if (payload.type === "answer") {
      if (pc.signalingState !== "stable") await pc.setRemoteDescription(payload.sdp);
    } else if (payload.type === "ice") {
      try { await pc.addIceCandidate(payload.candidate); } catch {}
    }
  }

  function setMuted(m: boolean) { localStream.getAudioTracks().forEach((t) => (t.enabled = !m)); }
  function setVideoOff(v: boolean) { localStream.getVideoTracks().forEach((t) => (t.enabled = !v)); }

  /** Dump audio/video senders + receivers for a peer (called after any renegotiation). */
  function dumpTrackState(peerId: string, label: string) {
    const entry = peers.get(peerId);
    if (!entry) return;
    const pc = entry.pc;
    const senders = pc.getSenders().map((s) => ({
      kind: s.track?.kind, enabled: s.track?.enabled, readyState: s.track?.readyState, muted: s.track?.muted,
    }));
    const receivers = pc.getReceivers().map((r) => ({
      kind: r.track?.kind, enabled: r.track?.enabled, readyState: r.track?.readyState, muted: r.track?.muted,
    }));
    const audioS = senders.find((s) => s.kind === "audio");
    const audioR = receivers.find((r) => r.kind === "audio");
    console.log(`[call] 🔎 ${label} — ${peerId}`,
      "audio sender EXISTS=", !!audioS, audioS ?? "—",
      "audio receiver EXISTS=", !!audioR, audioR ?? "—",
      "senders=", senders, "receivers=", receivers);
  }

  /** Renegotiate a single peer connection (used after addTrack). */
  async function renegotiate(peerId: string) {
    const entry = peers.get(peerId);
    if (!entry) return;
    const pc = entry.pc;
    try {
      dumpTrackState(peerId, "BEFORE renegotiate");
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await opts.sendSignal(peerId, { type: "offer", sdp: offer });
      console.log("[call] 🔄 renegotiated with", peerId);
      // Dump again on next tick once SDP is applied
      setTimeout(() => dumpTrackState(peerId, "AFTER renegotiate (local)"), 100);
    } catch (e) { console.warn("[call] renegotiate failed", peerId, e); }
  }

  async function replaceVideoTrack(newTrack: MediaStreamTrack | null) {
    const needsRenegotiation: string[] = [];
    peers.forEach(({ pc }, peerId) => {
      // SAFETY: ensure audio sender exists and is enabled BEFORE touching video
      const audioSender = pc.getSenders().find((s) => s.track && s.track.kind === "audio");
      const localAudio = localStream.getAudioTracks()[0];
      if (!audioSender && localAudio) {
        console.warn("[call] ⚠️ AUDIO SENDER MANQUANT — re-adding for", peerId);
        try { pc.addTrack(localAudio, localStream); needsRenegotiation.push(peerId); } catch (e) { console.warn("[call] re-add audio failed", e); }
      } else if (audioSender && audioSender.track && !audioSender.track.enabled) {
        console.warn("[call] ⚠️ audio sender disabled — re-enabling for", peerId);
        audioSender.track.enabled = true;
      } else if (audioSender) {
        console.log("[call] ✅ AUDIO SENDER présent avant replaceVideo →", peerId,
          "enabled=", audioSender.track?.enabled, "readyState=", audioSender.track?.readyState);
      }

      const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      // CRITICAL: never touch audio senders. Only video.
      if (sender) {
        sender.replaceTrack(newTrack);
        console.log("[call] replaceTrack video →", peerId, "track?", !!newTrack);
      } else if (newTrack) {
        try { pc.addTrack(newTrack, localStream); needsRenegotiation.push(peerId); } catch (e) { console.warn("[call] addTrack failed", e); }
      }

      // Verify audio sender STILL present after video manipulation
      const audioAfter = pc.getSenders().find((s) => s.track && s.track.kind === "audio");
      console.log("[call] 🔎 AFTER video op →", peerId, "audio sender EXISTS=", !!audioAfter,
        "enabled=", audioAfter?.track?.enabled);
    });
    const old = localStream.getVideoTracks()[0];
    if (old && old !== newTrack) { localStream.removeTrack(old); try { old.stop(); } catch {} }
    if (newTrack && !localStream.getVideoTracks().includes(newTrack)) localStream.addTrack(newTrack);
    for (const id of needsRenegotiation) await renegotiate(id);
    // Notify UI so it re-renders with the new video track
    try { opts.onRemoteUpdate(); } catch {}
  }


  async function enableVideo() {
    if (localStream.getVideoTracks().length > 0) return; // already has video
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } });
    const track = s.getVideoTracks()[0];
    originalVideoTrack = track;
    // Ensure all current audio senders are still alive BEFORE upgrade
    peers.forEach((_, id) => dumpTrackState(id, "BEFORE enableVideo"));
    await replaceVideoTrack(track);
    // Verify audio sender survived
    peers.forEach((_, id) => dumpTrackState(id, "AFTER enableVideo"));
    // Signal peers that we upgraded so they can show a "X activated camera" toast
    peers.forEach((_, peerId) => {
      try { opts.sendSignal(peerId, { type: "video-upgrade" } as any); } catch {}
    });
  }

  function hasVideo() { return localStream.getVideoTracks().length > 0; }

  async function switchCamera() {
    if (screenStream) return; // not while screen sharing
    const next: "user" | "environment" = facing === "user" ? "environment" : "user";
    // CRITICAL: stop the current video track first — on mobile the camera is exclusive
    // and getUserMedia("environment") fails with "Could not start video source" otherwise.
    const oldTrack = localStream.getVideoTracks()[0];
    if (oldTrack) { try { oldTrack.stop(); } catch {} }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: false });
      const track = s.getVideoTracks()[0];
      await replaceVideoTrack(track);
      originalVideoTrack = track;
      facing = next;
    } catch (e) {
      // Re-acquire original facing if switch failed
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        await replaceVideoTrack(s.getVideoTracks()[0]);
      } catch {}
      throw e;
    }
  }

  async function startScreenShare() {
    if (screenStream) return;
    const md: any = navigator.mediaDevices as any;
    if (!md || typeof md.getDisplayMedia !== "function") {
      throw new Error("Le partage d'écran n'est pas pris en charge sur cet appareil");
    }
    const s = await md.getDisplayMedia({ video: true, audio: false });
    screenStream = s;
    const track = s.getVideoTracks()[0];
    // When the user stops sharing via browser UI, revert automatically
    track.onended = () => { stopScreenShare().catch(() => {}); };
    await replaceVideoTrack(track);
  }

  async function stopScreenShare() {
    if (!screenStream) return;
    try { screenStream.getTracks().forEach((t) => t.stop()); } catch {}
    screenStream = null;
    // Restore camera
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } });
      const track = s.getVideoTracks()[0];
      await replaceVideoTrack(track);
      originalVideoTrack = track;
    } catch {
      await replaceVideoTrack(null);
    }
  }

  function isScreenSharing() { return !!screenStream; }

  function close() {
    peers.forEach(({ pc }) => { try { pc.close(); } catch {} });
    peers.clear();
    if (screenStream) { try { screenStream.getTracks().forEach((t) => t.stop()); } catch {} screenStream = null; }
    localStream.getTracks().forEach((t) => t.stop());
  }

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
            if (typeof r.packetsLost === "number" && typeof r.packetsReceived === "number" && (r.packetsLost + r.packetsReceived) > 0) {
              lossSum += r.packetsLost / (r.packetsLost + r.packetsReceived); lossN++;
            }
            if (typeof r.bytesReceived === "number") kbpsSum += (r.bytesReceived * 8) / 1000;
          }
        });
      } catch {}
    }
    const rttMs = rttN ? rttSum / rttN : 0;
    const lossPct = lossN ? (lossSum / lossN) * 100 : 0;
    const kbps = kbpsSum;
    let score: "good" | "medium" | "poor" = "good";
    if (rttMs > 400 || lossPct > 7) score = "poor";
    else if (rttMs > 200 || lossPct > 2) score = "medium";
    return { score, rttMs, lossPct, kbps };
  }

  return {
    localStream, peers, addPeer, removePeer,
    getRemoteStream: (id) => peers.get(id)?.stream,
    handleSignal, setMuted, setVideoOff,
    switchCamera, startScreenShare, stopScreenShare, isScreenSharing,
    enableVideo, hasVideo,
    getNetworkQuality,
    close,
  };
}
