// ICE may arrive before the remote offer/answer has been applied.
export function createIceQueue(peer: RTCPeerConnection) {
  let pending: RTCIceCandidateInit[] = [];
  return {
    async add(candidate: RTCIceCandidateInit) {
      if (peer.remoteDescription) await peer.addIceCandidate(candidate);
      else pending.push(candidate);
    },
    async flush() {
      const candidates = pending;
      pending = [];
      for (const candidate of candidates) await peer.addIceCandidate(candidate);
    },
  };
}
