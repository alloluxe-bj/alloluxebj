import { supabase } from "@/integrations/supabase/client";

export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; candidate: RTCIceCandidateInit };

const STUN_SERVERS: RTCIceServer[] = [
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

export async function createPeer(opts: {
  withVideo: boolean;
  onIce: (cand: RTCIceCandidateInit) => void;
  onTrack: (stream: MediaStream) => void;
}): Promise<PeerHandle> {
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: opts.withVideo ? { facingMode: "user" } : false,
  });
  const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
  const remoteStream = new MediaStream();
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
  pc.ontrack = (e) => {
    e.streams[0].getTracks().forEach((t) => remoteStream.addTrack(t));
    opts.onTrack(remoteStream);
  };
  pc.onicecandidate = (e) => { if (e.candidate) opts.onIce(e.candidate.toJSON()); };

  return {
    pc, localStream, remoteStream,
    close: () => {
      try { pc.close(); } catch {}
      localStream.getTracks().forEach((t) => t.stop());
    },
  };
}

// Subscribe to signaling rows targeted at me for a given call.
export function subscribeSignals(callId: string, userId: string, onPayload: (p: SignalPayload, fromUser: string) => void) {
  const channel = supabase
    .channel(`call:${callId}`)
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
