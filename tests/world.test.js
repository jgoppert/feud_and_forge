// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { cleanOrder, createSimulation, decodeView, orders, readReplay, worldConfig } from '../src/simulation.js';

const wasm = await readFile(new URL('../public/world.wasm', import.meta.url));
const order = (kind, units, details, side = 1) => cleanOrder({ kind, units, ...details }, side);

async function match(bot = false) {
  const runner = await createSimulation(wasm);
  runner.reset(bot);
  return runner;
}

function wait(runner, ticks) {
  for (let i = 0; i < ticks && !runner.state[1]; i++) runner.step();
}

test('Opening and worker orders use both finite resources', async () => {
  const runner = await match();
  const initial = decodeView(runner.state, 1);
  const cfg = worldConfig(runner.state);
  assert.deepEqual([initial.coin, initial.wood, initial.used, initial.cap], [155, 130, 4, 8]);
  assert.equal(initial.units.length, 6);
  assert.equal(initial.nodes.length, 10);
  assert.equal(cfg.crossings.length, 3);
  runner.step(order(orders.gather, [3, 4], { target: 7 }));
  wait(runner, 135);
  const current = decodeView(runner.state, 1);
  assert.equal(current.coin, 155);
  assert.ok(current.wood > initial.wood);
  assert.ok(current.nodes[6].stock < initial.nodes[6].stock);
});

test('Base placement, research prerequisites, and mounted recruitment', async () => {
  const runner = await match();
  const play = (kind, units, details) => runner.step(order(kind, units, details));
  const read = () => decodeView(runner.state, 1);
  play(orders.build, [3], { item: 10, x: 32, z: 56 });
  assert.equal(read().status, 5);
  play(orders.build, [3], { item: 6, x: 60, z: 40 });
  assert.equal(read().status, 4);
  play(orders.build, [3], { item: 6, x: 31, z: 46 });
  assert.equal(read().status, 0);
  wait(runner, 37);
  const manor = read().units.find(unit => unit.kind === 6);
  assert.ok(manor && !manor.construction);
  assert.ok(read().cap > 8);
  play(orders.research, [manor.id], { item: 12 });
  wait(runner, 43);
  assert.equal(read().upgrades[0], true);
  wait(runner, 275);
  play(orders.build, [3], { item: 10, x: 33, z: 56 });
  assert.equal(read().status, 0);
  wait(runner, 56);
  const stable = read().units.find(unit => unit.kind === 10);
  assert.ok(stable && !stable.construction);
  wait(runner, 175);
  play(orders.train, [stable.id], { item: 11 });
  assert.equal(read().status, 0);
  wait(runner, 49);
  assert.ok(read().units.some(unit => unit.kind === 11));
});

test('Combat, fog of war, formations, and replay use one deterministic model', async () => {
  const runner = await match(true);
  const first = order(orders.formation, [6], { item: 1 });
  runner.step(first);
  assert.equal(decodeView(runner.state, 1).units.find(unit => unit.id === 6).formation, 1);
  runner.step(order(orders.advance, [6], { x: 83, z: 40 }));
  let sawOpponent = false;
  let lostStrength = false;
  for (let i = 0; i < 800 && !runner.state[1]; i++) {
    runner.step();
    const view = decodeView(runner.state, 1);
    const enemy = view.units.find(unit => unit.owner === 2);
    if (enemy) {
      sawOpponent = true;
      assert.equal(enemy.tx, undefined);
      assert.equal(enemy.queue, undefined);
    }
    const spears = view.units.find(unit => unit.id === 6);
    if (!spears || spears.hp < 115) lostStrength = true;
  }
  assert.ok(sawOpponent);
  assert.ok(lostStrength);
  const replay = readReplay(JSON.parse(JSON.stringify(runner.replay())));
  const repeat = await match(replay.bot);
  while (repeat.state[0] < replay.end) repeat.step(...(replay.log.get(repeat.state[0]) ?? []));
  assert.deepEqual(repeat.state, runner.state);
});

test('Orders cannot select an opponent’s units and replay commands must be ordered', async () => {
  const runner = await match();
  assert.equal(order(orders.move, [25], { x: 73, z: 40 }), null);
  runner.step(order(orders.advance, [6], { x: 83, z: 40 }));
  wait(runner, 10);
  const log = runner.replay();
  log.commands.push(log.commands[0]);
  assert.throws(() => readReplay(log), /invalid command/);
});

test('Identical production and movement mirror across both seats', async () => {
  const runner = await match();
  runner.step(order(orders.train, [1], { item: 2 }), order(orders.train, [25], { item: 2 }, 2));
  runner.step(order(orders.move, [6], { x: 48, z: 31 }), order(orders.move, [30], { x: 72, z: 49 }, 2));
  wait(runner, 170);
  const views = [1, 2].map(side => decodeView(runner.state, side));
  const owned = views.map((view, index) => view.units.filter(unit => unit.owner === index + 1));
  assert.equal(owned[0].length, 7);
  assert.equal(owned[1].length, owned[0].length);
  assert.equal(views[0].coin, views[1].coin);
  assert.equal(views[0].wood, views[1].wood);
  for (const [i, one] of owned[0].entries()) {
    const two = owned[1][i];
    assert.equal(one.kind, two.kind);
    assert.ok(Math.abs(one.x + two.x - 120) < 1e-7);
    assert.ok(Math.abs(one.z + two.z - 80) < 1e-7);
  }
});

test('Modelica terrain is symmetric and gives crossbows downhill reach', async () => {
  const runner = await match();
  const height = (x, z) => runner.terrain[z * 31 + x];
  assert.ok(height(7, 10) > height(10, 10) + 2);
  assert.equal(height(7, 10), height(23, 10));
  const initial = runner.state;
  const crossbows = 106 + 5 * 19;
  const target = 106 + 29 * 19;
  function strengthAfterShot(attackerX, targetX) {
    const checkpoint = initial.slice();
    checkpoint.set([4, 1, 100, attackerX, 41, attackerX, 41, 0, 0, 0], crossbows);
    checkpoint.set([2, 2, 100, targetX, 41, targetX, 41, 0, 0, 0], target);
    runner.reset(false, checkpoint);
    runner.step();
    return runner.state[target + 2];
  }
  assert.ok(strengthAfterShot(29, 42) < 84);
  assert.equal(strengthAfterShot(42, 29), 100);
});
