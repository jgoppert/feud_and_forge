// SPDX-License-Identifier: Apache-2.0
import { cleanOrder, createSimulation, decodeView, orders, worldConfig } from '../../src/simulation.js';

const firstSeat = 24;
const header = 106;
const stride = 19;
const fighterKinds = [3, 4, 9, 11];
const names = { 2: 'laborers', 3: 'spears', 4: 'crossbows', 5: 'muster yards', 6: 'manors', 7: 'watchtowers', 8: 'siege yards', 9: 'covered rams', 10: 'stables', 11: 'mounted retinues' };

export async function match(binary, constructors, seeds, maxTicks = 2600) {
  const sim = await createSimulation(binary);
  sim.reset(false);
  const cfg = worldConfig(sim.state);
  const policies = constructors.map((build, i) => build(i + 1, cfg, seeds[i]));
  const appeared = [new Set(), new Set()];
  const tech = [new Set(), new Set()];
  const rejected = [0, 0];
  const before = [0, 0];
  while (!sim.state[1] && sim.state[0] <= maxTicks) {
    const actions = policies.map((choose, i) => {
      const view = decodeView(sim.state, i + 1);
      for (const unit of view.units) {
        if (unit.owner === i + 1 && !unit.construction) appeared[i].add(unit.kind);
      }
      for (const [j, reached] of view.upgrades.entries()) {
        if (reached) tech[i].add(j === 0 ? 'Estate accounts' : 'Armory');
      }
      if (before[i] && view.status) rejected[i]++;
      before[i] = 0;
      const order = choose(view);
      if (!order) return null;
      const clean = cleanOrder(order, i + 1);
      if (clean) before[i] = clean.kind;
      else rejected[i]++;
      return clean;
    });
    sim.step(...actions);
  }
  const latest = decodeView(sim.state, 1, true);
  const strength = [1, 2].map(side => {
    const pieces = latest.units.filter(unit => unit.owner === side);
    const keep = pieces.find(unit => unit.kind === 1);
    const army = pieces.filter(unit => fighterKinds.includes(unit.kind));
    return { keep: keep?.hp ?? 0, fighters: army.length, power: Math.round(army.reduce((sum, unit) => sum + unit.hp, 0)) };
  });
  return {
    ticks: sim.state[0] - 1,
    winner: sim.state[1],
    strength,
    used: appeared.map(kinds => [...kinds].sort((a, b) => a - b).map(kind => names[kind] ?? 'keeps')),
    tech: tech.map(upgrades => [...upgrades]),
    rejected,
    replay: sim.replay(),
  };
}

const scenarios = [
  { id: 'spear_line', name: 'Spears receive a mounted charge', a: 3, b: 11, expected: 'A', count: [4, 4], gap: 9, ranks: true, weight: 3 },
  { id: 'crossbow_range', name: 'Crossbows fire from range into advancing spears', a: 4, b: 3, expected: 'A', count: [4, 4], gap: 15, weight: 2 },
  { id: 'crossbow_close', name: 'Spears close on an unprotected crossbow unit', a: 4, b: 3, expected: 'B', count: [4, 4], gap: 3, weight: 2 },
  { id: 'mounted_flank', name: 'Mounted retinues flank crossbows', a: 11, b: 4, expected: 'A', count: [4, 4], gap: 10, flank: true, weight: 3 },
  { id: 'ram_siege', name: 'Covered rams reach defended watchtowers', a: 9, b: 7, expected: 'A', count: [3, 3], gap: 11, weight: 3 },
  { id: 'ram_escort', name: 'Spears intercept unescorted rams', a: 3, b: 9, expected: 'A', count: [4, 4], gap: 10, weight: 3 },
  { id: 'tower_screen', name: 'A watchtower delays an infantry raid', a: 7, b: 3, expected: 'delay', count: [1, 3], gap: 10, weight: 1 },
  { id: 'unarmed', name: 'Laborers need an escort against spears', a: 2, b: 3, expected: 'B', count: [4, 2], gap: 8, weight: 1 },
  { id: 'mirror_spears', name: 'Identical spear companies meet head-on', a: 3, b: 3, expected: 'even', count: [4, 4], gap: 10, weight: 2 },
  { id: 'mirror_bows', name: 'Identical crossbow companies exchange fire', a: 4, b: 4, expected: 'even', count: [4, 4], gap: 13, weight: 2 },
  { id: 'mirror_lancers', name: 'Identical mounted retinues charge', a: 11, b: 11, expected: 'even', count: [4, 4], gap: 12, weight: 2 },
];

function inject(state, id, kind, seat, x, z, cfg, facing, ranks) {
  const index = header + (id - 1) * stride;
  state.set([kind, seat, cfg.health[kind], x, z, x, z, 0, 0, 0, 0, 0, 0, 0, 1, 100, ranks, facing, 0], index);
}

function combatOrder(view, own, target, gap, tick) {
  if (!own.length || tick % 12 !== 1 || own[0].kind === 7 || own[0].kind === 2) return null;
  const units = own.map(unit => unit.id);
  if (target && view.units.some(unit => unit.id === target.id)) {
    return { kind: orders.attack, units, target: target.id };
  }
  return { kind: orders.advance, units, x: gap.x, z: gap.z };
}

async function fight(binary, scenario, aSeat) {
  const sim = await createSimulation(binary);
  sim.reset(false);
  const cfg = worldConfig(sim.state);
  sim.state.fill(0, header);
  if (scenario.a === 4 || scenario.b === 4) {
    sim.state[53] = 1;
    sim.state[54] = 1;
  }
  const bSeat = 3 - aSeat;
  const own = [scenario.a, scenario.b];
  // A range mirror uses level ground so neither starting line owns the ridge.
  const level = scenario.id === 'mirror_bows';
  const aX = level ? 5 : 27;
  const bX = aX + scenario.gap;
  const middle = level ? 19 : 36;
  const starts = [{ x: aX, z: middle }, { x: bX, z: middle }];
  for (const [i, seat] of [aSeat, bSeat].entries()) {
    const x = starts[i].x;
    const other = starts[1 - i].x;
    for (let j = 0; j < scenario.count[i]; j++) {
      const z = middle + (j - (scenario.count[i] - 1) / 2) * 2.1;
      inject(sim.state, (seat - 1) * firstSeat + j + 1, own[i], seat, x, z, cfg,
        scenario.flank && i === 1 ? 1 : Math.sign(other - x), i === 0 && scenario.ranks ? 1 : 0);
    }
  }
  sim.reset(false, sim.state.slice());
  const maxTicks = 290;
  const full = () => decodeView(sim.state, 1, true).units;
  let combatants = [[], []];
  for (let tick = 1; tick <= maxTicks; tick++) {
    const actual = full();
    combatants = [aSeat, bSeat].map(side => actual.filter(unit => unit.owner === side && unit.action !== 6));
    if (combatants.some(units => !units.length)) break;
    const commands = [aSeat, bSeat].map((seat, i) => {
      const view = decodeView(sim.state, seat);
      return cleanOrder(combatOrder(view, combatants[i], combatants[1 - i][0], starts[1 - i], tick), seat);
    });
    if (aSeat === 1) sim.step(...commands);
    else sim.step(...commands.reverse());
  }
  const remaining = combatants.map((units, i) => units.reduce((sum, unit) => sum + unit.hp, 0) /
    (cfg.health[own[i]] * scenario.count[i]));
  return {
    victory: remaining[0] === 0 && remaining[1] === 0 ? 'draw' :
      remaining[0] === 0 ? 'B' : remaining[1] === 0 ? 'A' : 'open',
    margin: Number((remaining[0] - remaining[1]).toFixed(3)),
    remaining: remaining.map(value => Number(value.toFixed(3))),
    ticks: sim.state[0] - 1,
  };
}

export async function tacticalTrials(binary) {
  const results = [];
  for (const scenario of scenarios) {
    const left = await fight(binary, scenario, 1);
    const right = await fight(binary, scenario, 2);
    const mean = (left.margin + right.margin) / 2;
    const seatDelta = Math.abs(left.margin - right.margin);
    let penalty;
    if (scenario.expected === 'even') {
      penalty = Math.abs(mean) + seatDelta;
    } else if (scenario.expected === 'delay') {
      const damage = 1 - (left.remaining[1] + right.remaining[1]) / 2;
      penalty = Math.max(0, 0.22 - damage) + Math.max(0, damage - 0.75);
    } else {
      const signed = scenario.expected === 'A' ? mean : -mean;
      const maximum = ['ram_escort', 'unarmed'].includes(scenario.id) ? 1 : 0.83;
      penalty = Math.max(0, 0.16 - signed) + Math.max(0, signed - maximum) + seatDelta * 0.35;
    }
    results.push({ ...scenario, left, right, mean, seatDelta, penalty: penalty * scenario.weight });
  }
  return results;
}

export async function economyTrial(binary) {
  const sim = await createSimulation(binary);
  sim.reset(false);
  const cfg = worldConfig(sim.state);
  const route = [[1, [3, 4], 1], [2, [27, 28], 2]];
  const initial = [1, 2].map(side => decodeView(sim.state, side));
  for (const [side, units, node] of route) {
    const cmd = cleanOrder({ kind: orders.gather, units, target: node }, side);
    if (side === 1) sim.step(cmd);
    else sim.step(null, cmd);
  }
  for (let i = 0; i < 480; i++) sim.step();
  const final = [1, 2].map(side => decodeView(sim.state, side));
  return final.map((view, i) => ({
    silver: view.coin - initial[i].coin,
    timber: view.wood - initial[i].wood,
    capacity: view.cap,
    cost: cfg.coin[2],
  }));
}
