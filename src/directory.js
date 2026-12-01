// SPDX-License-Identifier: Apache-2.0
import { etc, schnorr, utils } from '@noble/secp256k1';
import { validRoom } from './room.js';

const topic = 'feud-forge-lobbies-v2';
const kind = 20001;
const relays = ['wss://relay.primal.net', 'wss://relay.ditto.pub', 'wss://relay.snort.social',
  'wss://relay.wavlake.com', 'wss://nostr.azzamo.net'];
const ttl = 39_000;
const encoder = new TextEncoder();
const canonical = event => JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]);
const hash = async event => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(canonical(event))));
const hex = (text, len) => typeof text === 'string' && text.length === len && /^[a-f0-9]+$/.test(text);

export function roomName(name) {
  if (typeof name !== 'string') return '';
  return name.normalize('NFKC').trim().replace(/[^\p{L}\p{N} .,'’_-]/gu, '').slice(0, 34);
}

export function openDirectory(onList) {
  const key = utils.randomSecretKey();
  const pubkey = etc.bytesToHex(schnorr.getPublicKey(key));
  const rooms = new Map();
  const sockets = new Map();
  const acknowledged = new Set();
  const seen = new Set();
  const retries = new Set();
  let publishing = null;
  let lastAnswer = 0;
  let closed = false;
  let checking = 0;
  let bus;

  function update() {
    const now = Date.now();
    for (const [id, row] of rooms) if (row.expires < now) rooms.delete(id);
    onList([...rooms.values()].sort((a, b) => Number(b.open) - Number(a.open) || a.name.localeCompare(b.name)),
      [...sockets.values()].filter(socket => socket.readyState === WebSocket.OPEN).length);
  }

  async function send(payload, local = true) {
    if (closed) return;
    if (local) bus?.postMessage({ payload, sender: pubkey });
    const available = [...sockets.values()].filter(socket => socket.readyState === WebSocket.OPEN);
    if (!available.length || !crypto.subtle) return;
    const event = {
      pubkey, created_at: Math.floor(Date.now() / 1000), kind, tags: [['t', topic]], content: JSON.stringify(payload),
    };
    try {
      const digest = await hash(event);
      event.id = etc.bytesToHex(digest);
      event.sig = etc.bytesToHex(await schnorr.signAsync(digest, key));
      for (const socket of available) if (!closed && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(['EVENT', event]));
    } catch { /* Another relay or the local directory can still carry the announcement. */ }
  }

  function announce() {
    if (!publishing) return;
    lastAnswer = Date.now();
    void send({ ...publishing, v: 2, time: lastAnswer });
  }

  function accept(payload, sender) {
    if (!payload || typeof payload !== 'object' || payload.v !== 2 || sender === pubkey) return;
    if (payload.query === true) {
      if (Date.now() - lastAnswer > 1400) announce();
      return;
    }
    const { id, name, engine, open, time, removed } = payload;
    if (!validRoom(id) || !hex(engine, 8) || !Number.isSafeInteger(time) || Math.abs(Date.now() - time) > ttl ||
        (rooms.has(id) && rooms.get(id).sender !== sender)) return;
    const previous = rooms.get(id);
    if (previous && previous.time >= time) return;
    if (removed) {
      if (!previous) return;
      rooms.set(id, { ...previous, open: false, time, expires: Date.now() + 300, removed: true });
    } else if (typeof open === 'boolean' && name && name === roomName(name) && (rooms.size < 64 || previous)) {
      rooms.set(id, { id, name, engine, open, time, sender, expires: time + ttl });
    }
    update();
  }

  async function receive(event) {
    if (!event || event.kind !== kind || typeof event.content !== 'string' || event.content.length > 550 ||
        !hex(event.pubkey, 64) || !hex(event.id, 64) || !hex(event.sig, 128) ||
        !Number.isSafeInteger(event.created_at) || Math.abs(Date.now()/1000 - event.created_at) > 45 ||
        JSON.stringify(event.tags) !== JSON.stringify([['t', topic]]) || seen.has(event.id) || checking >= 8) return;
    checking++;
    try {
      const digest = await hash(event);
      if (etc.bytesToHex(digest) !== event.id ||
          !await schnorr.verifyAsync(etc.hexToBytes(event.sig), digest, etc.hexToBytes(event.pubkey))) return;
      if (seen.size >= 196) seen.delete(seen.values().next().value);
      seen.add(event.id);
      accept(JSON.parse(event.content), event.pubkey);
    } catch { /* Ignore malformed listings. */ }
    finally { checking--; }
  }

  try {
    bus = new BroadcastChannel(topic);
    bus.onmessage = ({ data }) => { if (hex(data?.sender, 64)) accept(data.payload, data.sender); };
  } catch { /* Older browsers can use the relay directory. */ }

  const refresh = () => {
    update();
    void send({ v: 2, query: true, nonce: crypto.randomUUID() });
    announce();
  };

  function connect(url) {
    if (closed || typeof WebSocket === 'undefined' || sockets.has(url)) return;
    const socket = new WebSocket(url);
    sockets.set(url, socket);
    socket.onopen = () => {
      if (closed) return;
      socket.send(JSON.stringify(['REQ', 'feud-lobbies', { kinds: [kind], '#t': [topic],
        since: Math.floor((Date.now() - ttl) / 1000), limit: 72 }]));
      if (!acknowledged.has(url)) refresh();
      acknowledged.add(url);
      update();
    };
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 2800 || closed) return;
      try {
        const [name, sub, event] = JSON.parse(data);
        if (name === 'EVENT' && sub === 'feud-lobbies') void receive(event);
      } catch { /* Non-listing relay message. */ }
    };
    socket.onclose = () => {
      sockets.delete(url);
      if (closed) return;
      update();
      const timer = setTimeout(() => { retries.delete(timer); connect(url); }, 5000 + Math.random() * 4500);
      retries.add(timer);
    };
  }

  for (const relay of relays) connect(relay);
  const timer = setInterval(() => { update(); announce(); }, 10_000);
  refresh();

  return {
    setHost(row) {
      if (!row && publishing) void send({ id: publishing.id, engine: publishing.engine, v: 2, removed: true, time: Date.now() });
      publishing = row;
      announce();
    },
    refresh,
    close() {
      if (publishing) bus?.postMessage({ sender: pubkey, payload: {
        id: publishing.id, engine: publishing.engine, v: 2, removed: true, time: Date.now(),
      } });
      closed = true;
      for (const timer of retries) clearTimeout(timer);
      clearInterval(timer);
      for (const socket of sockets.values()) socket.close();
      bus?.close();
    },
  };
}
