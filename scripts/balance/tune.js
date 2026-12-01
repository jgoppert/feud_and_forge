// SPDX-License-Identifier: Apache-2.0
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { economyTrial, tacticalTrials } from './experiments.js';

const run = promisify(execFile);

// Each candidate changes one or a small set of related values. The combat trials
// reject candidates that break faction symmetry or specialist counters.
const candidates = [
  ['reference', {}],
  ['crossbow-range', { reach: { 4: 11.5 }, power: { 4: 14 } }],
  ['crossbow-heavy', { reach: { 4: 11.5 }, power: { 4: 17 }, health: { 4: 78 } }],
  ['crossbow-fast', { reach: { 4: 11 }, power: { 4: 16 }, recharge: { 4: 10 } }],
  ['crossbow-fast-watch', { reach: { 4: 11 }, power: { 4: 16, 7: 15 }, recharge: { 4: 10 } }],
  ['wide-on-open-ground', { reach: { 4: 12.5 }, power: { 4: 16 }, health: { 4: 78 }, vision: { 4: 18 } }],
  ['longer-sieges', { reach: { 4: 11.5 }, power: { 4: 17, 7: 15, 9: 35 }, health: { 4: 78, 1: 560 } }],
  ['cavalry-commitment', { reach: { 4: 11.5 }, power: { 4: 17, 11: 20 }, health: { 4: 78, 11: 156 } }],
  ['strong-watch', { reach: { 4: 12.5 }, power: { 4: 16, 7: 15 }, health: { 4: 78, 7: 230 }, vision: { 4: 18 } }],
];

function candidateModel(source, adjustments) {
  let model = source;
  for (const [table, changes] of Object.entries(adjustments)) {
    const declaration = new RegExp(`(constant Real ${table}\\[\\d+\\] = \\{)([^}]+)(\\};)`);
    if (!declaration.test(model)) throw new Error(`Missing balance table ${table}`);
    model = model.replace(declaration, (_, prefix, values, suffix) => {
      const set = values.split(',').map(Number);
      for (const [item, value] of Object.entries(changes)) set[Number(item) - 1] = value;
      return prefix + set.join(',') + suffix;
    });
  }
  return model;
}

export async function tune(destination) {
  const source = await readFile('models/FeudForge.mo', 'utf8');
  const variants = [];
  for (const [name, adjustments] of candidates) {
    const workspace = resolve(destination, name);
    await mkdir(workspace, { recursive: true });
    const model = resolve(workspace, 'FeudForge.mo');
    const binary = resolve(workspace, 'candidate.wasm');
    await writeFile(model, candidateModel(source, adjustments));
    try {
      await run('bash', ['scripts/build-model.sh'], {
        env: { ...process.env, MODEL_SOURCE: model, MODEL_BUILD_DIR: workspace, WASM_OUTPUT: binary, FMI_OUTPUT: "" },
      });
    } catch (error) {
      throw new Error(`Could not build ${name}: ${error.stderr || error.message}`);
    }
    const wasm = await readFile(binary);
    const trials = await tacticalTrials(wasm);
    const economy = await economyTrial(wasm);
    const seatPenalty = (Math.abs(economy[0].silver - economy[1].silver) +
      Math.abs(economy[0].timber - economy[1].timber)) / 50;
    const score = trials.reduce((sum, trial) => sum + trial.penalty, seatPenalty);
    variants.push({ name, adjustments, score, model, binary, trials, economy });
    console.log(`${name}: ${score.toFixed(3)} weighted penalty`);
  }
  variants.sort((a, b) => a.score - b.score);
  await writeFile(resolve(destination, 'candidates.json'), JSON.stringify(variants, null, 2) + '\n');
  const best = variants[0];
  console.log(`Selected ${best.name}: ${best.model}`);
  return best;
}
