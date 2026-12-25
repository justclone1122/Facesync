export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}
export async function api(path, data) {
  const response = await fetch(path, data === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Connection unavailable');
  return result;
}
async function configuration() {
  return api('/api/ice');
}
function gather(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', changed); resolve(); };
    const changed = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, 8000);
    pc.addEventListener('icegatheringstatechange', changed);
    changed();
  });
}
const description = pc => ({ type: pc.localDescription.type, sdp: pc.localDescription.sdp });
export async function publish(canvas, room, status) {
  if (!canvas.captureStream || !window.RTCPeerConnection) throw new Error('This browser cannot publish a canvas stream.');
  const config = await configuration();
  const media = canvas.captureStream(24), peers = new Map();
  let stopped = false, timer;
  async function offer(id) {
    const pc = new RTCPeerConnection(config), offerId = randomId();
    const entry = { pc, offerId, created: Date.now(), answered: false };
    peers.set(id, entry);
    for (const track of media.getTracks()) pc.addTrack(track, media);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gather(pc);
      if (stopped || peers.get(id) !== entry) return;
      await api('/api/signal', { room, viewer: id, action: 'offer', value: { id: offerId, sdp: description(pc) } });
    } catch (e) { pc.close(); peers.delete(id); throw e; }
  }
  async function poll() {
    if (stopped) return;
    try {
      const { peers: active } = await api('/api/signal?role=host&room=' + room);
      if (stopped) return;
      const ids = new Set(active.map(p => p.id));
      for (const [id, entry] of peers) {
        if (!ids.has(id) || entry.pc.connectionState === 'failed' ||
            (!entry.answered && Date.now() - entry.created > 35000)) {
          entry.pc.close(); peers.delete(id);
        }
      }
      await Promise.all(active.map(async peer => {
        if (stopped) return;
        const entry = peers.get(peer.id);
        if (!entry) { await offer(peer.id); return; }
        if (!entry.answered && peer.answer?.id === entry.offerId) {
          await entry.pc.setRemoteDescription(peer.answer.sdp);
          entry.answered = true;
        }
      }));
      const connected = [...peers.values()].filter(p => p.pc.connectionState === 'connected').length;
      status(connected ? 'Live · ' + connected + ' viewer' + (connected === 1 ? '' : 's') : 'Waiting for OBS');
    } catch (e) { if (!stopped) status('Connection issue · retrying'); }
    if (!stopped) timer = setTimeout(poll, 3000);
  }
  poll();
  return () => {
    stopped = true; clearTimeout(timer);
    for (const entry of peers.values()) entry.pc.close();
    peers.clear(); media.getTracks().forEach(t => t.stop());
  };
}
export async function watch(room, video, status) {
  if (!window.RTCPeerConnection) throw new Error('WebRTC is unavailable in this browser.');
  const config = await configuration();
  let viewer = randomId(), pc = null, offerId = '', stopped = false, timer, joined = 0, started = 0;
  function reset() {
    if (pc) pc.close();
    pc = null; offerId = ''; viewer = randomId(); joined = 0;
    video.srcObject = null;
    status('Waiting for studio');
  }
  async function poll() {
    if (stopped) return;
    try {
      if (Date.now() - joined > 6000) {
        await api('/api/signal', { room, viewer, action: 'join' }); joined = Date.now();
      }
      if (pc?.connectionState === 'failed' || pc?.connectionState === 'closed' ||
          (pc && pc.connectionState !== 'connected' && Date.now() - started > 30000)) {
        reset();
      } else if (!pc || pc.connectionState !== 'connected') {
        const { offer } = await api('/api/signal?room=' + room + '&viewer=' + viewer);
        if (offer && offer.id !== offerId) {
          if (pc) pc.close();
          pc = new RTCPeerConnection(config); offerId = offer.id; started = Date.now();
          pc.ontrack = e => {
            video.srcObject = e.streams[0] || new MediaStream([e.track]);
            video.play().catch(() => status('Press play to view'));
          };
          pc.onconnectionstatechange = () => { if (pc?.connectionState === 'connected' && video.readyState < 2) status('Waiting for video'); };
          await pc.setRemoteDescription(offer.sdp);
          await pc.setLocalDescription(await pc.createAnswer());
          await gather(pc);
          await api('/api/signal', { room, viewer, action: 'answer', value: { id: offerId, sdp: description(pc) } });
          status('Connecting to studio');
        }
      }
    } catch (e) { if (!pc || pc.connectionState !== 'connected') status('Waiting for connection'); }
    if (!stopped) timer = setTimeout(poll, 2000);
  }
  poll();
  return () => { stopped = true; clearTimeout(timer); if (pc) pc.close(); };
}
