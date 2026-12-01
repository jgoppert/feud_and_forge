// SPDX-License-Identifier: Apache-2.0
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createChallenger, doctrines } from './balance/challenger.js';
import { createOpponent } from './balance/opponent.js';
import { economyTrial, match, tacticalTrials } from './balance/experiments.js';
import { tune } from './balance/tune.js';

const output = resolve(process.env.BALANCE_OUTPUT ?? '.build/balance');
await mkdir(output, { recursive: true });
const candidate = process.argv.includes('--tune') ? await tune(output) : null;
const binaryPath = candidate?.binary ?? process.env.BALANCE_WASM ?? 'public/world.wasm';
const wasm = await readFile(binaryPath);
const results = await tacticalTrials(wasm);
const economy = await economyTrial(wasm);
console.log('Counter and seat-swapped trials');
console.table(results.map(({ name, expected, left, right, penalty }) => ({
  case: name, desired: expected, seat1: left.victory, seat2: right.victory,
  margin1: left.margin, margin2: right.margin, penalty: penalty.toFixed(2),
})));
console.log('Opening revenue by seat after 60 seconds:', economy);
console.log('Weighted penalty:', results.reduce((sum, result) => sum + result.penalty, 0).toFixed(3));

let matches = [];
if (!process.argv.includes('--tactics-only')) {
  const slot = process.env.BALANCE_OPPONENT;
  const guest = slot ? (await import(pathToFileURL(resolve(slot)))).createOpponent : createOpponent;
  const pairs = process.argv.includes('--full')
    ? doctrines.flatMap((_, seed) => [0, 1, 2].map(second => [seed, second]))
    : [[0, 0], [1, 1], [2, 2], [3, 0], [4, 1], [5, 2]];
  for (const [ours, theirs] of pairs) {
    for (const swap of [false, true]) {
      const constructors = swap ? [guest, createChallenger] : [createChallenger, guest];
      const seeds = swap ? [theirs, ours] : [ours, theirs];
      const result = await match(wasm, constructors, seeds);
      const replay = `${ours}-${theirs}-${swap ? 'east' : 'west'}-replay.json`;
      await writeFile(resolve(output, replay), JSON.stringify(result.replay) + '\n');
      const { replay: _, ...metrics } = result;
      const challengerSeat = swap ? 2 : 1;
      matches.push({ doctrine: doctrines[ours], opponent: theirs, challengerSeat,
        winner: result.winner === 0 ? 'timeout' : result.winner === 3 ? 'draw' :
          result.winner === challengerSeat ? 'challenger' : 'opponent',
        replay, ...Object.fromEntries(Object.entries(metrics).filter(([key]) => key !== 'winner')) });
      console.log(doctrines[ours], 'challenger seat', challengerSeat, 'result', matches.at(-1).winner, 'ticks', result.ticks);
    }
  }
}
await writeFile(resolve(output, 'balance.json'), JSON.stringify({ results, economy, matches }, null, 2) + '\n');
