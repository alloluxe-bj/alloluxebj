import { supabase } from "@/integrations/supabase/client";

export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "answer"; sdp: RTCSessionDescriptionInit; from?: string }
  | { type: "ice"; candidate: RTCIceCandidateInit; from?: string };

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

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
  close: () => void;
  peers: Map<string, { pc: RTCPeerConnection; stream: MediaStream }>;
}

export async function createMesh(opts: {
  withVideo: boolean;
  selfId: string;
  callId: string;
  sendSignal: (toUser: string, payload: SignalPayload) => Promise<void> | void;
  onRemoteUpdate: () => void;
}): Promise<MeshHandle> {
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: opts.withVideo ? { facingMode: "user" } : false,
  });
  const peers = new Map<string, { pc: RTCPeerConnection; stream: MediaStream }>();

  function mkPeer(remoteUserId: string) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const stream = new MediaStream();
    localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
    pc.ontrack = (e) => {
      e.streams[0].getTracks().forEach((t) => { if (!stream.getTracks().includes(t)) stream.addTrack(t); });
      opts.onRemoteUpdate();
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) opts.sendSignal(remoteUserId, { type: "ice", candidate: e.candidate.toJSON() });
    };
    peers.set(remoteUserId, { pc, stream });
    return pc;
  }

  async function addPeer(remoteUserId: string) {
    if (peers.has(remoteUserId)) return;
    const pc = mkPeer(remoteUserId);
    // Deterministic offerer: lower id offers.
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
    if (!entry) {
      mkPeer(from);
      entry = peers.get(from)!;
    }
    const pc = entry.pc;
    if (payload.type === "offer") {
      await pc.setRemoteDescription(payload.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await opts.sendSignal(from, { type: "answer", sdp: answer });
    } else if (payload.type === "answer") {
      if (pc.signalingState !== "stable") await pc.setRemoteDescription(payload.sdp);
    } else if (payload.type === "ice") {
      try { await pc.addIceCandidate(payload.candidate); } catch {}
    }
  }

  function setMuted(m: boolean) { localStream.getAudioTracks().forEach((t) => (t.enabled = !m)); }
  function setVideoOff(v: boolean) { localStream.getVideoTracks().forEach((t) => (t.enabled = !v)); }

  function close() {
    peers.forEach(({ pc }) => { try { pc.close(); } catch {} });
    peers.clear();
    localStream.getTracks().forEach((t) => t.stop());
  }

  return {
    localStream, peers, addPeer, removePeer,
    getRemoteStream: (id) => peers.get(id)?.stream,
    handleSignal, setMuted, setVideoOff, close,
  };
}
