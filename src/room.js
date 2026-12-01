// SPDX-License-Identifier: Apache-2.0
import { joinRoom } from '@trystero-p2p/nostr';

export function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(9)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const validRoom = value => typeof value === 'string' && /^[a-f0-9]{18}$/.test(value);

export function guestTicket(code) {
  const key = `feud-forge:seat:${code}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (validRoom(saved)) return saved;
    const claim = roomCode();
    sessionStorage.setItem(key, claim);
    return claim;
  } catch {
    return roomCode();
  }
}

let ice;
function turnServers() {
  const endpoint = import.meta.env.VITE_ICE_ENDPOINT;
  if (!endpoint) return Promise.resolve([]);
  const now = Date.now();
  if (ice?.expires > now) return ice.list;
  const list = fetch(endpoint, { signal: AbortSignal.timeout(3500) })
    .then(response => {
      if (!response.ok) return [];
      return response.json();
    })
    .then(data => Array.isArray(data?.iceServers) ? data.iceServers.filter(server => {
      const urls = [server.urls].flat();
      return urls.length > 0 && urls.every(url => typeof url === 'string' && /^turns?:/.test(url)) &&
        typeof server.username === 'string' && typeof server.credential === 'string';
    }).slice(0, 6) : [])
    .catch(() => []);
  ice = { list, expires: now + 10 * 60 * 1000 };
  return list;
}

export function openRoom(code, receive, diagnostic, peerJoined) {
  const self = roomCode();
  const routes = new Map();
  let local;
  let action;
  let network;
  let closed = false;
  let connecting = false;

  function accept(envelope, route) {
    if (closed || !envelope || !validRoom(envelope.from) || envelope.from === self ||
        (envelope.to && envelope.to !== self) || typeof envelope.data?.type !== 'string') return;
    const known = routes.get(envelope.from);
    if (!known || known.route !== 'local' || route === 'local' || performance.now() - known.seen > 4500) {
      routes.set(envelope.from, { route, seen: performance.now() });
    }
    receive(envelope.data, envelope.from);
  }

  try {
    local = new BroadcastChannel(`feud-forge-v2:${code}`);
    local.onmessage = event => accept(event.data, 'local');
  } catch { /* The WebRTC link can operate on its own. */ }

  async function reconnect() {
    if (closed || connecting) return;
    connecting = true;
    const previous = network;
    action = null;
    network = null;
    try {
      if (previous) await previous.leave();
      const turnConfig = await turnServers();
      if (closed) return;
      for (const [id, entry] of routes) if (entry.route !== 'local') routes.delete(id);
      const connection = joinRoom({ appId: 'feud-forge.rts.v2', turnConfig, maxUsers: 6, maxReceiveBytes: 2_000_000 }, code);
      network = connection;
      action = connection.makeAction('match-v2');
      action.onReceive(({ byteLength }) => byteLength <= 2_000_000);
      action.onMessage((envelope, context) => { if (network === connection) accept(envelope, context.peerId); });
      connection.onPeerJoin(() => { if (network === connection) peerJoined?.(); });
      connection.onPeerLeave(({ peerId }) => {
        if (network !== connection) return;
        for (const [id, entry] of routes) if (entry.route === peerId) routes.delete(id);
      });
      connection.onError(error => diagnostic(error.message ?? 'WebRTC signaling could not connect.'));
      void connection.ready.catch(error => diagnostic(error.message));
    } catch (error) {
      diagnostic(error.message);
    } finally {
      connecting = false;
    }
  }
  void reconnect();

  return {
    reconnect,
    send(data, to = null) {
      if (closed) return Promise.resolve();
      const envelope = { from: self, to, data };
      const link = routes.get(to);
      const route = link && performance.now() - link.seen < 5000 ? link.route : null;
      if (!route || route === 'local') local?.postMessage(envelope);
      if (action && route !== 'local') {
        return action.send(envelope, route ? { target: route } : undefined).catch(error => diagnostic(error.message));
      }
      return Promise.resolve();
    },
    close() {
      closed = true;
      local?.close();
      network?.leave().catch(() => {});
    },
  };
}
