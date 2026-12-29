// The normal authenticated ping/watch requests exchange short-lived connection
// descriptions. Only the host sends messages over the resulting data channel.
function nameLink() {
  const pc = new RTCPeerConnection({
    iceServers: [{urls: 'stun:stun.l.google.com:19302'}]
  });
  const channel = pc.createDataChannel('rename', {negotiated: true, id: 0});
  const close = () => {
    clearTimeout(deadline);
    pc.close();
  };
  const deadline = setTimeout(close, 45000);
  channel.onopen = () => clearTimeout(deadline);
  channel.onclose = close;
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') close();
  };
  return {pc, channel, close};
}

async function localDescription(pc) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const finish = () => {
        clearTimeout(timeout);
        pc.onicegatheringstatechange = null;
        resolve();
      };
      const timeout = setTimeout(finish, 3000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
    });
  }
  return pc.localDescription.sdp;
}

// The student offers a fresh connection on join, reload or disconnection.
function studentLink(sync, answer) {
  if (!window.RTCPeerConnection || !crypto.randomUUID) return;
  const link = sync.link;
  if (link && link.pc.signalingState !== 'closed') {
    if (link.offer && answer?.token === link.offer.token) {
      link.offer = null;
      link.pc.setRemoteDescription({type: 'answer', sdp: answer.sdp})
        .catch(link.close);
    }
    return;
  }
  if (Date.now() < sync.retryAt) return;
  sync.retryAt = Date.now() + 60000;
  try {
    const next = sync.link = nameLink();
    next.channel.onmessage = sync.receive;
    localDescription(next.pc).then(sdp => {
      next.offer = {token: crypto.randomUUID(), sdp};
    }).catch(next.close);
  } catch {
    // Managed browsers can disable direct connections. Keep server sync active.
    sync.link = null;
  }
}

const hostLinks = new Map();
let watchSoon;

function closeHostLinks() {
  clearTimeout(watchSoon);
  for (const link of hostLinks.values()) link.close();
  hostLinks.clear();
}

function hostAnswers() {
  const answers = {};
  for (const [id, link] of hostLinks) {
    if (link.answer && link.channel.readyState === 'connecting') answers[id] = link.answer;
  }
  return answers;
}

function connectRoster(data, refresh) {
  if (!window.RTCPeerConnection || !data.people) return;
  if (data.status === 'stopped') return closeHostLinks();
  const ids = new Set(data.people.map(person => person.id));
  for (const [id, link] of hostLinks) {
    if (!ids.has(id) || link.pc.signalingState === 'closed') {
      link.close();
      hostLinks.delete(id);
    }
  }
  for (const [id, offer] of Object.entries(data.nameOffers || {})) {
    if (!ids.has(id) || hostLinks.get(id)?.token === offer.token) continue;
    hostLinks.get(id)?.close();
    try {
      const link = nameLink();
      link.token = offer.token;
      hostLinks.set(id, link);
      link.pc.setRemoteDescription({type: 'offer', sdp: offer.sdp})
        .then(() => localDescription(link.pc))
        .then(sdp => {
          if (hostLinks.get(id) !== link) return;
          link.answer = {token: offer.token, sdp};
          clearTimeout(watchSoon);
          watchSoon = setTimeout(refresh, 250);
        }).catch(link.close);
    } catch {
      // A browser at its peer limit can still rename through the server.
      hostLinks.delete(id);
    }
  }
}
