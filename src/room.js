// SPDX-License-Identifier: Apache-2.0
import { joinRoom } from '@trystero-p2p/nostr';

export function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(9)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const validRoom = value => typeof value === 'string' && /^[a-f0-9]{18}$/.test(value);

export function openRoom(code, receive, diagnostic) {
  const self = roomCode();
  const local = new BroadcastChannel(`feud-forge:${code}`);
  const routes = new Map();
  let action;
  let network;
  let closed = false;

  function accept(envelope, route) {
    if (closed || !envelope || !validRoom(envelope.from) || envelope.from === self ||
        (envelope.to && envelope.to !== self) || !envelope.data ||
        typeof envelope.data.type !== 'string') return;
    if (routes.get(envelope.from) !== 'local' || route === 'local') routes.set(envelope.from, route);
    receive(envelope.data, envelope.from);
  }

  local.onmessage = event => accept(event.data, 'local');
  try {
    network = joinRoom({ appId: 'feud-forge.rts.v1' }, code);
    action = network.makeAction('match-v1');
    action.onReceive(({ byteLength }) => byteLength <= 2_000_000);
    action.onMessage((envelope, context) => accept(envelope, context.peerId));
    network.onError(error => diagnostic(error.message ?? 'WebRTC signaling could not connect.'));
    network.ready.catch(error => diagnostic(error.message));
  } catch (error) {
    diagnostic(error.message);
  }

  return {
    send(data, to = null) {
      if (closed) return Promise.resolve();
      const envelope = { from: self, to, data };
      const route = routes.get(to);
      if (!route || route === 'local') local.postMessage(envelope);
      if (action && route !== 'local') {
        return action.send(envelope, route ? { target: route } : undefined).catch(error => diagnostic(error.message));
      }
      return Promise.resolve();
    },
    close() {
      closed = true;
      local.close();
      network?.leave().catch(() => {});
    },
  };
}
