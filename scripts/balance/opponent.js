// SPDX-License-Identifier: Apache-2.0
import { cleanOrder, orders, perSide } from '../../src/simulation.js';

const soldierKinds = new Set([3, 4, 9, 11]);
const militaryKinds = new Set([3, 4, 7, 9, 11]);
const buildingKinds = new Set([1, 5, 6, 7, 8, 10]);
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const plans = [
  { name: 'Armory siege', workers: 7, push: 5, branch: 'siege', bridge: 1 },
  { name: 'Spear pressure', workers: 5, push: 3, branch: 'spears', bridge: 0 },
  { name: 'Mounted raids', workers: 7, push: 5, branch: 'cavalry', bridge: 2 },
  { name: 'Crossbow strongpoint', workers: 6, push: 5, branch: 'tower', bridge: 1 },
];

export function createOpponent(side, config, seed = 0) {
  const plan = plans[((seed % plans.length) + plans.length) % plans.length];
  const dir = side === 1 ? 1 : -1;
  const mirror = (x, z) => side === 1 ? { x, z } : { x: config.width - x, z: config.depth - z };
  const home = mirror(16, 43);
  const rival = mirror(104, 37);
  const bridgeZ = mirror(60, config.crossings[plan.bridge]).z;
  const muster = mirror(44, config.crossings[plan.bridge]);
  const manorSetback = config.manorSetback ?? 6;
  const bridgeWaypoints = [
    { x: side === 1 ? config.riverLeft - 2 : config.riverRight + 2, z: bridgeZ },
    { x: side === 1 ? config.riverRight + 3 : config.riverLeft - 3, z: bridgeZ },
  ];
  let lastPush = 0;
  let reachedFarBank = false;
  let lastGather = 0;
  let lastBuild = null;
  let lastBuildTick = -100;
  let lastTower = -100;
  let holdSilver = false;
  let knownKeep = null;
  const placements = new Map();

  function command(kind, units, args = {}) {
    return cleanOrder({ kind, units: units.map(unit => unit.id), ...args }, side);
  }

  function canPay(view, item) {
    return view.coin >= config.coin[item] && view.wood >= config.wood[item];
  }

  function send(unit, position, mode = orders.move) {
    return command(mode, [unit], {
      x: Math.min(config.width - 1, Math.max(1, position.x)),
      z: Math.min(config.depth - 1, Math.max(1, position.z)),
    });
  }

  function deploymentLocations(view, item, allies, workers) {
    const camps = allies.filter(u => !u.construction && (u.kind === 1 || u.kind === 6));
    const silver = view.nodes[side - 1];
    const timber = view.nodes[side + 5];
    const nearNode = node => ({ x: node.x + dir * (manorSetback + 0.08), z: node.z });
    const preferences = {
      5: [mirror(29, 49), mirror(34, 36), mirror(31, 42)],
      6: manorSetback > 6 ? [nearNode(silver), nearNode(timber), mirror(39, 44), mirror(35, 20), mirror(34, 62)]
        : [mirror(29, 27), mirror(29, 60), mirror(37, 49), mirror(35, 20), mirror(34, 62)],
      7: [mirror(37, 42), mirror(46, 42), mirror(40, 28), mirror(38, 52), mirror(28, 35)],
      8: [mirror(30, 51), mirror(35, 44), mirror(31, 30), mirror(28, 54)],
      10: [mirror(27, 49), mirror(28, 38), mirror(31, 52), mirror(39, 41)],
    }[item];
    const positions = [...preferences];
    for (const camp of camps) {
      for (const deltaX of [10, 15, 20, -7]) {
        for (const deltaZ of [0, -8, 8, -14, 14]) positions.push({ x: camp.x + dir * deltaX, z: camp.z + dir * deltaZ });
      }
    }
    return positions.filter(pos => {
      if (pos.x < 4 || pos.z < 4 || pos.x > config.width - 4 || pos.z > config.depth - 4 ||
          (pos.x > config.riverLeft - 3 && pos.x < config.riverRight + 3)) return false;
      if (side === 1 ? pos.x > config.riverLeft - 3 : pos.x < config.riverRight + 3) return false;
      if (view.units.some(u => near(u, pos) < (u.kind === 1 ? 7.08 : 4.08))) return false;
      if (view.nodes.some(node => near(node, pos) < (item === 6 ? manorSetback : 6) + 0.02)) return false;
      if ((placements.get(`${item}:${pos.x},${pos.z}`) ?? 0) > view.tick) return false;
      return camps.some(u => near(u, pos) <= 22.9) || (item === 6 && workers.some(u => near(u, pos) <= 11.9));
    });
  }

  function construct(view, item, allies, workers) {
    if (!workers.length || !canPay(view, item) || allies.length >= perSide - 1 || view.tick - lastBuildTick < 4) return null;
    if (lastBuild && view.status === 4 && view.tick - lastBuildTick < 12) {
      placements.set(`${lastBuild.item}:${lastBuild.x},${lastBuild.z}`, view.tick + 100);
    }
    const location = deploymentLocations(view, item, allies, workers)[0];
    if (!location) return null;
    lastBuildTick = view.tick;
    lastBuild = { item, ...location };
    return command(orders.build, [workers[0]], lastBuild);
  }

  function pursue(units, enemies, preferred, radius = 15) {
    if (!units.length) return null;
    const candidates = enemies.filter(enemy => units.some(u => near(u, enemy) <= radius));
    let best;
    let bestScore = -Infinity;
    for (const enemy of candidates) {
      const distances = units.map(u => near(u, enemy));
      const closest = Math.min(...distances);
      const count = distances.filter(distance => distance <= Math.min(radius, 10)).length;
      const score = preferred(enemy) + count * 3 - closest * 1.9 + (1 - enemy.hp / config.health[enemy.kind]) * 9;
      if (score > bestScore) {
        best = enemy;
        bestScore = score;
      }
    }
    if (!best) return null;
    const available = units.filter(unit => near(unit, best) <= radius && (unit.action !== 3 || unit.target !== best.id));
    return available.length ? command(orders.attack, available, { target: best.id }) : null;
  }

  function tactical(view, army, enemy, homeThreat) {
    if (!army.length || !enemy.length) return null;
    const archers = army.filter(u => u.kind === 4);
    const horse = army.filter(u => u.kind === 11);
    const spears = army.filter(u => u.kind === 3);
    const rams = army.filter(u => u.kind === 9);
    if (view.tick % 4 === 0) {
      const retreating = archers.find(u => u.reload >= 5 && u.action !== 1 &&
        enemy.some(v => (v.kind === 3 || v.kind === 11) && v.action !== 6 && near(u, v) < 5));
      if (retreating) {
        const nearest = enemy.filter(u => u.kind === 3 || u.kind === 11).sort((a, b) => near(a, retreating) - near(b, retreating))[0];
        const length = Math.max(0.2, near(nearest, retreating));
        return send(retreating, {
          x: retreating.x + (retreating.x - nearest.x) * 3.5 / length,
          z: retreating.z + (retreating.z - nearest.z) * 3.5 / length,
        });
      }
      const aim = pursue(rams, enemy.filter(u => buildingKinds.has(u.kind)), u => u.kind === 1 ? 65 : u.kind === 7 ? 35 : 10, 13);
      if (aim) return aim;
    }
    if (view.tick % 4 === 1) {
      const aim = pursue(archers.filter(u => u.action !== 1 || u.reload <= 2), enemy,
        u => militaryKinds.has(u.kind) ? (u.kind === 11 ? 37 : u.kind === 7 ? 18 : 29) : u.kind === 1 ? 8 : 3, 10.2);
      if (aim) return aim;
    }
    if (view.tick % 4 === 2) {
      const aim = pursue(horse, enemy, u => u.kind === 4 ? 43 : u.kind === 2 ? 30 : u.kind === 3 ? -25 : u.kind === 1 ? 13 : 5, 15);
      if (aim) return aim;
    }
    if (view.tick % 4 === 3 || homeThreat) {
      const aim = pursue(spears, enemy, u => u.kind === 11 ? 33 : u.kind === 4 ? 23 : u.kind === 1 ? 12 :
        u.kind === 9 ? 31 : militaryKinds.has(u.kind) ? 18 : 4, homeThreat ? 17 : 12);
      if (aim) return aim;
    }
    return null;
  }

  function moveArmy(view, army, enemies, homeThreat) {
    if (!army.length) return null;
    const activeFront = army.filter(u => u.kind !== 9);
    const idle = army.filter(u => u.action === 0 || (u.action === 1 && u.kind === 4 && u.reload <= 2));
    const scout = army.find(u => u.kind === 11) || army.find(u => u.kind === 3);
    const threats = enemies.filter(u => militaryKinds.has(u.kind) && u.action !== 6);
    if (homeThreat) {
      const candidates = army.filter(u => u.action !== 3 && (!u.target || u.kind === 9) &&
        Math.hypot(u.tx - homeThreat.x, u.tz - homeThreat.z) > 7);
      if (candidates.length) return command(orders.advance, candidates, homeThreat);
      return null;
    }
    if (plan.branch === 'spears' && army.length >= plan.push) holdSilver = true;
    if (plan.branch === 'siege' && (army.some(u => u.kind === 9) || view.tick >= 1100)) holdSilver = army.length >= plan.push;
    if (plan.branch === 'cavalry' && (army.some(u => u.kind === 11) || view.tick >= 1150)) holdSilver = army.length >= plan.push;
    if (plan.branch === 'tower' && view.tick >= 540 && army.length >= plan.push) holdSilver = true;
    if (view.tick >= 650 && threats.length === 0 && army.length >= plan.push + 1) holdSilver = true;
    if (view.tick >= 1200 && army.length >= 2) holdSilver = true;
    if (scout && army.length >= 3 && view.tick >= 215 && !holdSilver && scout.action === 0 && near(scout, bridgeWaypoints[0]) > 7) {
      return send(scout, bridgeWaypoints[0], orders.advance);
    }
    if (!holdSilver) return null;
    if (view.tick - lastPush < 14) return null;
    if (activeFront.some(u => dir * (u.x - 60) > 6)) reachedFarBank = true;
    const mostlyAtMuster = activeFront.length > 0 && activeFront.filter(u => near(u, muster) <= 12).length >= Math.ceil(activeFront.length * 0.55);
    const position = reachedFarBank ? (knownKeep || rival) : mostlyAtMuster ? bridgeWaypoints[1] : muster;
    const usable = activeFront.filter(u => u.action !== 3 &&
      (u.action === 0 || Math.hypot(u.tx - position.x, u.tz - position.z) > 7));
    if (usable.length > 0) {
      lastPush = view.tick;
      return command(orders.advance, usable, position);
    }
    if (reachedFarBank) {
      const rams = idle.filter(u => u.kind === 9);
      if (rams.length) {
        lastPush = view.tick;
        return command(orders.advance, rams, knownKeep || rival);
      }
    }
    return null;
  }

  const decide = view => {
    if (view.winner || view.side !== side || (view.tick + seed) % 2 === 0 && view.tick > 5 && view.units.length < 4) return null;
    const allies = view.units.filter(u => u.owner === side);
    const enemies = view.units.filter(u => u.owner !== side);
    const workers = allies.filter(u => u.kind === 2);
    const army = allies.filter(u => soldierKinds.has(u.kind) && u.action !== 6);
    const buildings = allies.filter(u => buildingKinds.has(u.kind));
    const available = kind => buildings.filter(u => u.kind === kind && !u.construction && u.queue === 0);
    const number = kind => allies.filter(u => u.kind === kind).length + allies.filter(u => u.queue === kind).length;
    const building = kind => buildings.filter(u => u.kind === kind).length;
    const train = (kind, producer) => {
      if (!available(producer).length || view.used >= view.cap || allies.length >= perSide || !canPay(view, kind)) return null;
      return command(orders.train, available(producer), { item: kind });
    };
    const research = (kind, producer) => {
      if (!canPay(view, kind) || allies.some(unit => unit.queue === kind) || !available(producer).length) return null;
      return command(orders.research, available(producer), { item: kind });
    };
    const castle = enemies.find(e => e.kind === 1);
    if (castle) knownKeep = { x: castle.x, z: castle.z };
    const homeThreat = enemies.filter(u => u.action !== 6 && militaryKinds.has(u.kind) &&
      buildings.some(v => (v.kind === 1 || v.kind === 6) && near(u, v) < 15))
      .sort((a, b) => near(a, home) - near(b, home))[0];

    const fight = tactical(view, army, enemies, homeThreat);
    if (fight) return fight;
    if (view.tick === 1 || (building(6) === 0 && !homeThreat)) {
      const order = construct(view, 6, allies, workers);
      if (order) return order;
    }
    if (view.tick <= 120 && number(2) < Math.min(5, plan.workers)) {
      const order = train(2, 1);
      if (order) return order;
    }
    if (homeThreat && building(7) < 2 && view.tick - lastTower > 75) {
      const order = construct(view, 7, allies, workers);
      if (order) { lastTower = view.tick; return order; }
    }
    if (plan.branch === 'spears' && view.tick < 180 && number(3) < 4) {
      const order = train(3, 5);
      if (order) return order;
    }
    if ((view.used + 1 >= view.cap || (view.tick >= 106 && workers.length >= 4 && (plan.branch === 'cavalry' || plan.branch === 'siege'))) &&
        building(6) < (view.tick > 650 ? 3 : 2) && !homeThreat) {
      const order = construct(view, 6, allies, workers);
      if (order) return order;
    }
    if (workers.length < plan.workers && (view.tick < 400 || workers.length < 4) && !homeThreat) {
      const order = train(2, 1);
      if (order) return order;
    }
    if (view.tick - lastGather >= 10 && workers.length >= 2) {
      const deposit = view.nodes[side - 1];
      const woods = view.nodes[6 + side - 1];
      const forestCount = workers.filter(u => u.action === 2 && u.target > 6).length;
      const demand = Math.max(1, Math.min(workers.length - 1, Math.floor(workers.length / (view.wood > 160 ? 4 : 2.7))));
      const gatherKind = id => view.nodes.filter(node => node.stock > 0 && (node.id <= 6) === (id <= 6) &&
        (side === 1 ? node.x < config.riverLeft : node.x > config.riverRight))
        .sort((a, b) => near(a, id <= 6 ? deposit : woods) - near(b, id <= 6 ? deposit : woods))[0];
      const free = workers.find(u => u.action !== 2 || u.target === 0);
      const needed = forestCount < demand ? woods.id : deposit.id;
      const worker = free || (!homeThreat && forestCount !== demand ?
        workers.filter(u => u.cargo === 0 && (forestCount < demand ? u.target <= 6 : u.target > 6))
          .sort((a, b) => near(a, forestCount < demand ? woods : deposit) - near(b, forestCount < demand ? woods : deposit))[0] : null);
      if (worker) {
        const target = gatherKind(free ? needed : forestCount < demand ? woods.id : deposit.id);
        if (target) {
          lastGather = view.tick;
          return command(orders.gather, [worker], { target: target.id });
        }
      }
    }
    if (building(5) === 0 || (plan.branch === 'spears' && army.length >= 3 && building(5) === 1 && view.tick > 150)) {
      const order = construct(view, 5, allies, workers);
      if (order) return order;
    }
    if (plan.branch === 'tower' && building(7) < (view.tick > 330 ? 2 : 1)) {
      const order = construct(view, 7, allies, workers);
      if (order) return order;
    }
    if (!view.upgrades[0] && (plan.branch === 'cavalry' || view.tick > 290) && workers.length >= 4 && !homeThreat) {
      const order = research(12, 6);
      if (order) return order;
    }
    if (!view.upgrades[1] && (plan.branch !== 'cavalry' || view.upgrades[0] || view.tick > 340) &&
        (plan.branch !== 'spears' || view.tick > 200) && !homeThreat) {
      const order = research(13, 5);
      if (order) return order;
    }
    if (view.upgrades[0] && building(10) === 0 && (plan.branch === 'cavalry' || view.tick > 500) && !homeThreat) {
      const order = construct(view, 10, allies, workers);
      if (order) return order;
    }
    if (view.upgrades[1] && building(8) === 0 && (plan.branch === 'siege' || view.tick > 700) && !homeThreat) {
      const order = construct(view, 8, allies, workers);
      if (order) return order;
    }
    const maneuver = moveArmy(view, army, enemies, homeThreat);
    if (maneuver) return maneuver;
    if (building(8) && number(9) < (plan.branch === 'siege' ? 2 : 1) && !homeThreat) {
      const order = train(9, 8);
      if (order) return order;
    }
    if (building(10) && number(11) < (plan.branch === 'cavalry' ? 5 : 2) &&
        (enemies.filter(u => u.kind === 3).length < 4 || number(4) >= 3)) {
      const order = train(11, 10);
      if (order) return order;
    }
    const excessiveHorse = enemies.filter(u => u.kind === 11).length > number(3) / 2;
    const preferBows = view.upgrades[1] && !excessiveHorse && (plan.branch === 'tower' || plan.branch === 'siege' ?
      number(4) <= number(3) + 1 : number(4) * 2 < number(3));
    const recruit = preferBows ? 4 : 3;
    if (army.length < 14 && (homeThreat || plan.branch === 'spears' || view.tick > 110 || number(3) < 2)) {
      if (plan.branch === 'cavalry' && view.tick < 420 && !building(10) && army.length >= 3 && !homeThreat) return null;
      if (plan.branch === 'siege' && view.tick < 420 && !building(8) && army.length >= 3 && !homeThreat) return null;
      const order = train(recruit, 5) || (recruit === 4 ? train(3, 5) : null);
      if (order) return order;
    }
    return null;
  };
  decide.strategy = plan.name;
  return decide;
}
