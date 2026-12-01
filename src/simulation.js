// SPDX-License-Identifier: Apache-2.0
export const perSide = 24;
const header = 106;
const stride = 19;
const slots = 2 * perSide;
const commandStride = 30;
const words = header + slots * stride;
export const commandsSize = commandStride * 2;
export const orders = Object.freeze({
  move: 1, gather: 2, attack: 3, advance: 4, train: 5, build: 6, halt: 7, research: 8, formation: 9,
});
export const pieces = [
  null,
  { name: 'Keep', label: 'Seat of your lordship', icon: 'keep', trains: [2] },
  { name: 'Laborers', label: 'Gather timber and collect dues', icon: 'axe', mobile: true },
  { name: 'Spears', label: 'Reliable infantry. Strong against horse', icon: 'spear', mobile: true },
  { name: 'Crossbows', label: 'Ranged foot. Keep them behind spears', icon: 'bow', mobile: true },
  { name: 'Muster yard', label: 'Raises infantry and researches Armory', icon: 'yard', trains: [3, 4], research: 13 },
  { name: 'Manor', label: 'Accepts both resources and raises capacity', icon: 'house', research: 12 },
  { name: 'Watchtower', label: 'Extends sight and fires on nearby troops', icon: 'tower' },
  { name: 'Siege yard', label: 'Builds covered rams', icon: 'siege', trains: [9], requires: 13 },
  { name: 'Covered ram', label: 'Slow engine for breaking fortifications', icon: 'ram', mobile: true },
  { name: 'Stables', label: 'Raises mounted retinues', icon: 'stable', trains: [11], requires: 12 },
  { name: 'Mounted retinue', label: 'Fast cavalry. Strong against crossbows', icon: 'horse', mobile: true },
  { name: 'Estate accounts', label: 'Increases carrying capacity and unlocks Stables', icon: 'house' },
  { name: 'Armory', label: 'Improves infantry and unlocks Crossbows and Siege yards', icon: 'spear' },
];
export const statuses = [
  '', 'Select an available building of the right type.', 'Build a manor for more capacity, or free a slot.',
  'You need more silver or timber.', 'Choose clear ground near your keep or manor. Leave space between manors and resource sites.',
  'That requires research, or it is already underway.',
];
export const replayFormat = 'feud-forge/replay/v1';

export function cleanOrder(order, side) {
  if (!order || !Number.isInteger(order.kind) || order.kind < 1 || order.kind > 9 ||
      !Array.isArray(order.units) || order.units.length === 0 || order.units.length > perSide) return null;
  const first = (side - 1) * perSide + 1;
  if (!order.units.every(id => Number.isInteger(id) && id >= first && id < first + perSide)) return null;
  const x = order.x ?? 0;
  const z = order.z ?? 0;
  const item = order.item ?? 0;
  const target = order.target ?? 0;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 240 || Math.abs(z) > 160 ||
      !Number.isInteger(item) || item < 0 || item > 13 ||
      !Number.isInteger(target) || target < 0 || target > slots) return null;
  return { kind: order.kind, units: [...new Set(order.units)], x, z, item, target };
}

function encode(buffer, order, side) {
  if (!order) return;
  const offset = (side - 1) * commandStride;
  buffer.set([order.kind, order.x, order.z, order.target, order.item], offset);
  for (const id of order.units) buffer[offset + 4 + id - (side - 1) * perSide] = 1;
}

export async function createSimulation(bytes) {
  const binary = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let fingerprint = 2166136261;
  for (const byte of binary) fingerprint = Math.imul(fingerprint ^ byte, 16777619);
  const engine = (fingerprint >>> 0).toString(16).padStart(8, '0');
  const wasi = {
    fd_write: () => 8, fd_close: () => 8, fd_seek: () => 8,
    proc_exit(code) { throw new Error(`The Modelica runtime exited with status ${code}`); },
  };
  const { instance } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: wasi });
  const api = instance.exports;
  api._initialize();
  if (api.world_size() !== words || api.command_size() !== commandsSize || api.terrain_size() !== 651) {
    throw new Error('The FMI 3 model does not match the browser interface.');
  }
  const exchange = (pointer, size) => new Float64Array(api.memory.buffer, api[pointer](), size);
  let state = new Float64Array(words);
  let bot = false;
  let terrain = new Float64Array(651);
  let log = [];
  function step(first = null, second = null) {
    const buffer = exchange('world_commands', commandsSize);
    buffer.fill(0);
    encode(buffer, first, 1);
    encode(buffer, second, 2);
    const previousTick = state[0];
    const stepStatus = api.world_step();
    if (stepStatus) throw new Error(`The Modelica simulation failed at tick ${previousTick} (${stepStatus})`);
    state = exchange('world_state', words).slice();
    if (first || second) log.push([previousTick, first, second]);
  }
  return {
    reset(withBot, checkpoint) {
      const seed = exchange('world_seed', words);
      seed.fill(0);
      if (checkpoint) {
        if (checkpoint.length !== words) throw new Error('Invalid FMI starting checkpoint.');
        seed.set(checkpoint);
      }
      const status = api.world_reset(withBot ? 1 : 0);
      if (status) throw new Error(`The FMI 3 game could not initialize (${status}).`);
      bot = withBot;
      log = [];
      state = exchange('world_state', words).slice();
      terrain = exchange('world_terrain', 651).slice();
      if (state[0] < 1) throw new Error('The FMI 3 game did not execute its initial tick.');
    },
    step,
    engine,
    get state() { return state; },
    get terrain() { return terrain; },
    replay() { return { format: replayFormat, engine, bot, end: state[0], commands: log }; },
  };
}

export function decodeView(state, side, omniscient = false) {
  const units = [];
  for (let id = 1; id <= slots; id++) {
    const index = header + (id - 1) * stride;
    const [kind, owner, hp, x, z, tx, tz, action, target, reload, construction, queue, remaining, cargo, visible, morale, formation, fx, fz] =
      state.subarray(index, index + stride);
    if (kind && (owner === side || visible || omniscient)) {
      const publicView = { id, kind, owner, hp, x, z, construction, morale, formation, fx, fz };
      if (owner === side || omniscient) {
        units.push({ ...publicView, tx, tz, action, target, reload, queue, remaining, cargo });
      } else {
        units.push({ ...publicView, action: action === 6 ? 6 : 0 });
      }
    }
  }
  return {
    tick: state[0], winner: state[1], side, units,
    coin: state[1 + side], wood: state[48 + side], cap: state[3 + side], used: state[5 + side],
    status: state[7 + side], upgrades: [!!state[50 + side], !!state[52 + side]],
    toll: [state[55], state[56]],
    nodes: Array.from({ length: 10 }, (_, i) => ({
      id: i + 1, type: i < 6 ? 'silver' : 'timber', stock: state[10 + i], x: state[20 + i], z: state[30 + i],
    })),
  };
}

export function worldConfig(state) {
  return {
    width: state[40], depth: state[41], riverLeft: state[42], riverRight: state[43],
    crossings: [...state.subarray(44, 47)], crossingHalf: state[47], seconds: state[48],
    manorSetback: state[105],
    coin: [0, ...state.subarray(57, 68), ...state.subarray(79, 81)],
    wood: [0, ...state.subarray(68, 79), ...state.subarray(81, 83)],
    health: [0, ...state.subarray(83, 94)], vision: [0, ...state.subarray(94, 105)],
  };
}

export function readReplay(raw, engine = null) {
  if (!raw || raw.format !== replayFormat || typeof raw.engine !== 'string' || !/^[0-9a-f]{8}$/.test(raw.engine) ||
      typeof raw.bot !== 'boolean' ||
      !Number.isInteger(raw.end) || raw.end < 1 || raw.end > 60000 || !Array.isArray(raw.commands) ||
      raw.commands.length > raw.end) throw new Error('This is not a compatible Feud & Forge replay.');
  if (engine && raw.engine !== engine) throw new Error('This replay was made with a different simulation build.');
  let previous = 0;
  const log = new Map();
  for (const row of raw.commands) {
    if (!Array.isArray(row) || row.length !== 3) throw new Error('The replay contains an invalid entry.');
    const [tick, first, second] = row;
    const left = first === null ? null : cleanOrder(first, 1);
    const right = second === null ? null : cleanOrder(second, 2);
    if (!Number.isInteger(tick) || tick <= previous || tick >= raw.end ||
        (first !== null && !left) || (second !== null && !right)) throw new Error('The replay contains an invalid command.');
    previous = tick;
    log.set(tick, [left, right]);
  }
  return { log, end: raw.end, bot: raw.bot };
}
