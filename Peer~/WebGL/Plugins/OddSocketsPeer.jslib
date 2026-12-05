// OddSockets peer link engine for WebGL builds (FEAT-2026-1204-0043): the
// browser's own WebRTC behind OddSockets.Unity.Peer's IPeerEngine. Same
// negotiation and wire format as the JS SDK helper and the native engine.
var OddSocketsPeerLibrary = {
  $OSPEER: {
    links: {},
    onSignal: 0,
    onData: 0,
    onState: 0,
    onError: 0,

    sendText: function (fn, id, text) {
      var len = lengthBytesUTF8(text);
      var ptr = _malloc(len + 1);
      stringToUTF8(text, ptr, len + 1);
      {{{ makeDynCall('viii', 'fn') }}}(id, ptr, len);
      _free(ptr);
    },

    signal: function (link, env) {
      if (!link.closed) OSPEER.sendText(OSPEER.onSignal, link.id, JSON.stringify(env));
    },

    error: function (link, e) {
      OSPEER.sendText(OSPEER.onError, link.id, String((e && e.message) || e));
    },

    deliver: function (link, lane, bytes) {
      var ptr = _malloc(bytes.length || 1);
      HEAPU8.set(bytes, ptr);
      {{{ makeDynCall('viiii', 'OSPEER.onData') }}}(link.id, lane, ptr, bytes.length);
      _free(ptr);
    },

    linked: function (link) {
      var pc = link.pc;
      return !!pc && pc.connectionState === 'connected'
        && link.lanes[0].readyState === 'open' && link.lanes[1].readyState === 'open';
    },

    selectedPair: function (link) {
      return link.pc.getStats().then(function (stats) {
        var pair = null;
        stats.forEach(function (s) {
          if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId);
        });
        if (!pair) {
          stats.forEach(function (s) {
            if (!pair && s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s;
          });
        }
        if (!pair) return null;
        var local = stats.get(pair.localCandidateId), remote = stats.get(pair.remoteCandidateId);
        return {
          relay: (local && local.candidateType === 'relay') || (remote && remote.candidateType === 'relay'),
          rtt: typeof pair.currentRoundTripTime === 'number' ? Math.round(pair.currentRoundTripTime * 1000) : -1
        };
      });
    },

    reportState: function (link) {
      if (link.closed) return;
      if (!OSPEER.linked(link)) {
        {{{ makeDynCall('viiii', 'OSPEER.onState') }}}(link.id, 0, 0, -1);
        OSPEER.stopStats(link);
        return;
      }
      OSPEER.selectedPair(link).then(function (p) {
        if (link.closed) return;
        var up = OSPEER.linked(link);
        {{{ makeDynCall('viiii', 'OSPEER.onState') }}}(link.id, up ? 1 : 0, p && p.relay ? 1 : 0, p ? p.rtt : -1);
        if (up && !link.statsTimer) {
          link.statsTimer = setInterval(function () { OSPEER.reportState(link); }, 1000);
        }
      }).catch(function (e) { OSPEER.error(link, e); });
    },

    stopStats: function (link) {
      if (link.statsTimer) { clearInterval(link.statsTimer); link.statsTimer = 0; }
    },

    // Explicit create-then-set (some stacks lack the parameterless form).
    // Resolves false when the state moved on meanwhile: an incoming offer won.
    setLocal: function (link) {
      var pc = link.pc, state = pc.signalingState;
      var make = state === 'have-remote-offer' ? pc.createAnswer() : pc.createOffer();
      return make.then(function (desc) {
        if (pc.signalingState !== state) return false;
        return pc.setLocalDescription(desc).then(function () { return true; });
      });
    },

    descEnvelope: function (pc) {
      return { k: 'desc', d: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } };
    },

    negotiate: function (link) {
      var pc = link.pc;
      if (link.closed || pc.signalingState !== 'stable') return;
      if (link.incoming && !link.negotiatedOnce) return;
      link.makingOffer = true;
      OSPEER.setLocal(link).then(function (set) {
        // A colliding offer may have rolled this one back; its answer was already sent.
        if (set && pc.signalingState === 'have-local-offer') OSPEER.signal(link, OSPEER.descEnvelope(pc));
      }).catch(function (e) { OSPEER.error(link, e); }).then(function () { link.makingOffer = false; });
    },

    onDescription: function (link, desc, myConn, remoteConn) {
      var pc = link.pc;
      // An answer means something only while waiting for one; a late answer to
      // an offer since replaced can't apply.
      if (desc.type === 'answer' && pc.signalingState !== 'have-local-offer') return Promise.resolve();
      var collision = desc.type === 'offer' && (link.makingOffer || pc.signalingState !== 'stable');
      // Polite side yields on a collision; both compare the same two ids.
      var polite = myConn < remoteConn;
      link.ignoreOffer = !polite && collision;
      if (link.ignoreOffer) return Promise.resolve();
      var p = collision ? pc.setLocalDescription({ type: 'rollback' }) : Promise.resolve();
      return p.then(function () {
        return pc.setRemoteDescription(desc);
      }).then(function () {
        // Held candidates may belong to an offer since rolled back; those are expected to be refused.
        var held = link.pending.splice(0);
        return Promise.all(held.map(function (c) { return pc.addIceCandidate(c).catch(function () {}); }));
      }).then(function () {
        if (desc.type !== 'offer') return;
        return OSPEER.setLocal(link).then(function () { OSPEER.signal(link, OSPEER.descEnvelope(pc)); });
      }).then(function () { link.negotiatedOnce = true; });
    },

    restart: function (link) {
      if (link.closed || link.restarts >= 3) return;
      link.restarts++;
      link.pc.restartIce();
    }
  },

  OSPeer_SetCallbacks: function (onSignal, onData, onState, onError) {
    OSPEER.onSignal = onSignal;
    OSPEER.onData = onData;
    OSPEER.onState = onState;
    OSPEER.onError = onError;
  },

  OSPeer_Create: function (id, iceJsonPtr, relayOnly, incoming) {
    var link = {
      id: id, incoming: !!incoming, negotiatedOnce: false, makingOffer: false, ignoreOffer: false,
      pending: [], closed: false, restarts: 0, statsTimer: 0, disconnectTimer: 0, queue: Promise.resolve()
    };
    OSPEER.links[id] = link;
    try {
      var pc = link.pc = new RTCPeerConnection({
        iceServers: JSON.parse(UTF8ToString(iceJsonPtr)),
        iceTransportPolicy: relayOnly ? 'relay' : 'all'
      });
      link.lanes = [
        pc.createDataChannel('os-unreliable', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }),
        pc.createDataChannel('os-reliable', { negotiated: true, id: 1, ordered: true })
      ];
      link.lanes.forEach(function (dc, lane) {
        dc.binaryType = 'arraybuffer';
        dc.onopen = dc.onclose = function () { OSPEER.reportState(link); };
        dc.onmessage = function (ev) {
          var bytes = typeof ev.data === 'string' ? new TextEncoder().encode(ev.data) : new Uint8Array(ev.data);
          OSPEER.deliver(link, lane, bytes);
        };
      });
      pc.onicecandidate = function (ev) {
        if (ev.candidate) OSPEER.signal(link, { k: 'cand', d: ev.candidate.toJSON() });
      };
      pc.onnegotiationneeded = function () { OSPEER.negotiate(link); };
      pc.onconnectionstatechange = function () {
        clearTimeout(link.disconnectTimer);
        var state = pc.connectionState;
        if (state === 'connected') link.restarts = 0;
        else if (state === 'disconnected') {
          // Often recovers by itself; restart only if it doesn't.
          link.disconnectTimer = setTimeout(function () {
            if (pc.connectionState === 'disconnected') OSPEER.restart(link);
          }, 3000);
        } else if (state === 'failed') OSPEER.restart(link);
        OSPEER.reportState(link);
      };
      return 1;
    } catch (e) {
      OSPEER.error(link, e);
      return 0;
    }
  },

  OSPeer_Handle: function (id, kindPtr, jsonPtr, myConnPtr, remoteConnPtr) {
    var link = OSPEER.links[id];
    if (!link || link.closed) return;
    var kind = UTF8ToString(kindPtr), d = JSON.parse(UTF8ToString(jsonPtr));
    var myConn = UTF8ToString(myConnPtr), remoteConn = UTF8ToString(remoteConnPtr);
    // One message at a time, in order.
    link.queue = link.queue.then(function () {
      if (link.closed) return;
      if (kind === 'desc') return OSPEER.onDescription(link, d, myConn, remoteConn);
      if (kind === 'cand') {
        // A candidate can overtake the description it belongs to; hold it until that description is set.
        if (!link.pc.remoteDescription) { link.pending.push(d); return; }
        return link.pc.addIceCandidate(d).catch(function (e) { if (!link.ignoreOffer) throw e; });
      }
    }).catch(function (e) { OSPEER.error(link, e); });
  },

  OSPeer_Send: function (id, lane, ptr, len) {
    var link = OSPEER.links[id];
    if (!link || link.closed || !link.lanes) return 0;
    var dc = link.lanes[lane];
    if (!dc || dc.readyState !== 'open') return 0;
    dc.send(HEAPU8.slice(ptr, ptr + len));
    return 1;
  },

  OSPeer_IsConnected: function (id) {
    var link = OSPEER.links[id];
    return link && link.pc && link.pc.connectionState === 'connected' ? 1 : 0;
  },

  OSPeer_Restart: function (id) {
    var link = OSPEER.links[id];
    if (link && link.pc) OSPEER.restart(link);
  },

  OSPeer_Close: function (id) {
    var link = OSPEER.links[id];
    if (!link) return;
    link.closed = true;
    clearTimeout(link.disconnectTimer);
    OSPEER.stopStats(link);
    if (link.pc) {
      link.pc.onicecandidate = link.pc.onnegotiationneeded = link.pc.onconnectionstatechange = null;
      link.pc.close();
    }
    delete OSPEER.links[id];
  }
};

autoAddDeps(OddSocketsPeerLibrary, '$OSPEER');
mergeInto(LibraryManager.library, OddSocketsPeerLibrary);
