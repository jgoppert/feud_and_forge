// SPDX-License-Identifier: Apache-2.0
import { orders } from '../../src/simulation.js';

export const doctrines = ['spear pressure', 'estate cavalry', 'armory siege', 'crossbow screen', 'forward manor', 'watchtower economy'];

const fighters = [3, 4, 9, 11];
const sites = {
  5: [[9, 30], [28, 44], [29, 36]],
  6: [[32, 47], [40, 43], [39, 35], [49, 43], [24, 69], [8, 64], [30, 19]],
  7: [[38, 42], [41, 47], [45, 37], [26, 35], [33, 34], [46, 47]],
  8: [[16, 59], [31, 53], [40, 46], [12, 62]],
  10: [[29, 37], [30, 49], [23, 50], [18, 31]],
};

export function createChallenger(side, config, seed = 0) {
  const style = ((seed % doctrines.length) + doctrines.length) % doctrines.length;
  const mirror = (x, z) => side === 1 ? { x, z } : { x: config.width - x, z: config.depth - z };
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const cfgManorSpacing = (config.manorSetback || 6) + 0.1;
  let lastPush = -200;
  let lastTroops = 0;
  let scouting = false;

  return view => {
    if (view.tick % 4 !== 1) return null;
    const ours = view.units.filter(unit => unit.owner === side);
    const enemies = view.units.filter(unit => unit.owner !== side);
    const army = ours.filter(unit => fighters.includes(unit.kind) && unit.action !== 6);
    const labor = ours.filter(unit => unit.kind === 2);
    const keep = ours.find(unit => unit.kind === 1);
    if (!keep) return null;
    const count = kind => ours.filter(unit => unit.kind === kind || unit.queue === kind).length;
    const canPay = item => view.coin >= config.coin[item] && view.wood >= config.wood[item];
    const friend = kind => ours.find(unit => unit.kind === kind && !unit.construction && !unit.queue);
    const command = (kind, units, extra = {}) => ({ kind, units: units.map(unit => unit.id), ...extra });
    const train = (building, item) => {
      const producer = friend(building);
      return producer && view.used < view.cap && canPay(item) ? command(orders.train, [producer], { item }) : null;
    };
    const research = (building, item) => {
      const producer = friend(building);
      return producer && !ours.some(unit => unit.queue === item) && canPay(item) ?
        command(orders.research, [producer], { item }) : null;
    };
    const place = (item, forward = false) => {
      if (!canPay(item) || !labor.length) return null;
      const planned = sites[item];
      for (const [x, z] of forward ? planned.slice(1) : planned) {
        const point = mirror(x, z);
        const worker = [...labor].sort((a, b) => d(a, point) - d(b, point))[0];
        if (ours.some(unit => d(unit, point) < (unit.kind === 1 ? 7.1 : 4.15)) ||
            view.nodes.some(node => d(node, point) < (item === 6 ? cfgManorSpacing : 6.1))) continue;
        const hasAccess = ours.some(unit => [1, 6].includes(unit.kind) && !unit.construction && d(unit, point) < 22.8);
        if (hasAccess || (item === 6 && d(worker, point) <= 11.8)) return command(orders.build, [worker], { item, ...point });
      }
      return null;
    };

    const nearby = enemies.filter(enemy => fighters.includes(enemy.kind) && d(enemy, keep) < 23);
    const rams = nearby.filter(unit => unit.kind === 9);
    if (nearby.length && army.length && view.tick - lastPush >= 26) {
      lastPush = view.tick;
      const threat = [...(rams.length ? rams : nearby)].sort((a, b) => d(a, keep) - d(b, keep))[0];
      return command(orders.attack, army, { target: threat.id });
    }

    const pusher = army.filter(unit => unit.kind !== 4 || style !== 3);
    const enemyKeep = enemies.find(unit => unit.kind === 1);
    const active = army.length >= ([4, 4, 5, 4, 5, 6][style]) ||
      (view.tick > 680 && army.length >= 2);
    if (active && (view.tick - lastPush >= 68 || army.length > lastTroops + 2)) {
      lastPush = view.tick;
      lastTroops = army.length;
      if (enemyKeep && nearby.length === 0 && (army.some(unit => unit.kind === 9) || army.length >= 6)) {
        return command(orders.attack, army, { target: enemyKeep.id });
      }
      const adjacent = mirror(103, style === 1 ? 29 : style === 4 ? 47 : 38);
      return command(orders.advance, style === 3 && pusher.length ? pusher : army, adjacent);
    }

    if (style === 3 && view.tick % 24 === 1) {
      const archers = army.filter(unit => unit.kind === 4);
      const front = army.find(unit => unit.kind === 3 && unit.x !== keep.x);
      const threat = enemies.find(unit => fighters.includes(unit.kind) && archers.some(archer => d(archer, unit) < 5));
      if (threat && archers.length) {
        const group = archers[0];
        const delta = Math.max(0.5, d(group, threat));
        return command(orders.move, archers, {
          x: Math.max(2, Math.min(config.width - 2, group.x + (group.x - threat.x) / delta * 4.5)),
          z: Math.max(2, Math.min(config.depth - 2, group.z + (group.z - threat.z) / delta * 4.5)),
        });
      }
      if (archers.length && front && d(archers[0], front) > 12) {
        return command(orders.advance, archers, { x: front.x + (side === 1 ? -3 : 3), z: front.z });
      }
    }

    if (!scouting && army.length && view.tick >= 120 && style !== 0 && style !== 5) {
      scouting = true;
      return command(orders.move, [army[0]], mirror(50, style % 2 ? 20 : 60));
    }

    const workerGoal = style === 0 ? 3 : style === 4 ? 7 : 5;
    if (labor.length + Number(keep.queue === 2) < workerGoal) {
      const result = train(1, 2);
      if (result) return result;
    }

    if (labor.length > 3 && view.tick % 28 === 1) {
      const timber = labor.filter(unit => unit.target > 6 && unit.action === 2);
      const silvers = labor.filter(unit => unit.target <= 6 && unit.target > 0 && unit.action === 2);
      const many = style === 1 || style === 2 || style === 4 || style === 5;
      if (timber.length < (many ? Math.ceil(labor.length / 2) : 2) && silvers.length >= 3) {
        const timberNode = view.nodes.filter(node => node.type === 'timber' && node.stock > 0)
          .sort((a, b) => d(a, keep) - d(b, keep))[0];
        const available = silvers.find(unit => !unit.cargo);
        if (timberNode && available) return command(orders.gather, [available], { target: timberNode.id });
      }
    }

    if ((view.used >= view.cap - 1 || style === 1 && view.tick >= 110 || style === 4 && view.tick >= 105) && !count(6)) {
      const result = place(6, style === 4);
      if (result) return result;
    }

    if (style === 5 && !count(7) && view.tick >= 90 || nearby.length && !count(7)) {
      const result = place(7);
      if (result) return result;
    }

    if ([1, 4].includes(style) && count(6)) {
      if (!view.upgrades[0]) {
        const result = research(6, 12);
        if (result) return result;
      } else if (!count(10)) {
        const result = place(10);
        if (result) return result;
      } else if (count(11) < 5) {
        const result = train(10, 11);
        if (result) return result;
      }
    }

    if ([2, 3, 5].includes(style) || view.tick > 365) {
      if (!view.upgrades[1]) {
        const result = research(5, 13);
        if (result) return result;
      }
      if (view.upgrades[1] && [2, 5].includes(style)) {
        if (!count(8)) {
          const result = place(8);
          if (result) return result;
        } else if (count(9) < 2) {
          const result = train(8, 9);
          if (result) return result;
        }
      }
    }

    const cavalry = enemies.filter(unit => unit.kind === 11).length;
    const produceRanged = view.upgrades[1] && count(4) < count(3) + (style === 3 ? 4 : 0) && cavalry < count(3);
    const infantry = train(5, produceRanged ? 4 : 3);
    if (infantry) return infantry;

    if (view.used >= view.cap - 1 && view.cap < 18 && count(6) < 2 && view.tick >= 260) {
      const result = place(6, true);
      if (result) return result;
    }
    if (view.tick > 380 && count(5) === 1 && view.cap - view.used > 2) return place(5);
    return null;
  };
}
