// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from 'node:fs';

const [source, output] = process.argv.slice(2);
const xml = readFileSync(source, 'utf8');
const token = xml.match(/instantiationToken="([^"]+)"/)?.[1];
if (!token) throw new Error('The FMI instantiation token is missing');

const variables = Object.fromEntries(
  [...xml.matchAll(/<Float64\b([^>]*?)>(\s*<Dimension[^>]+>\s*)<\/Float64>/g)]
    .map(([, attrs, dimension]) => [
      attrs.match(/name="([^"]+)"/)[1],
      [attrs.match(/valueReference="(\d+)"/)[1], dimension.match(/start="(\d+)"/)[1]],
    ]),
);
const { state, commands, next } = variables;
if (!state || !commands || !next || state[1] !== next[1]) {
  throw new Error('The FMI input and output arrays do not match the game ABI');
}
writeFileSync(output, [
  `#define MODEL_TOKEN "${token}"`,
  `#define WORLD_SIZE ${state[1]}`,
  `#define COMMAND_SIZE ${commands[1]}`,
  `#define STATE_REFERENCE ${state[0]}`,
  `#define COMMAND_REFERENCE ${commands[0]}`,
  `#define NEXT_REFERENCE ${next[0]}`,
].join('\n') + '\n');
