// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

const [source, output] = process.argv.slice(2);
let xml = readFileSync(source, 'utf8');
const previousToken = xml.match(/instantiationToken="([^"]+)"/)?.[1];
const previousIdentifier = xml.match(/<CoSimulation\b[^>]*modelIdentifier="([^"]+)"/)?.[1];
if (!previousToken || !previousIdentifier) throw new Error('The FMI 3 Co-Simulation metadata is missing');

// A generated random token would change the browser replay fingerprint on
// every rebuild. Derive the token from the generated kernel and metadata.
const sources = join(dirname(source), 'sources');
const generatedFiles = ['model.c', 'model.h', 'rmc_assign.c', 'rmc_functions.c', 'rmc_isolators.c', 'rmc_jacobian.c', 'rmc_rows.c'];
const generated = generatedFiles.map(name => [join(sources, name), readFileSync(join(sources, name), 'utf8')]);
const stable = createHash('sha256').update([xml, ...generated.map(([, content]) => content)]
  .map(content => content.replaceAll(previousToken, 'TOKEN').replaceAll(previousIdentifier, 'IDENTIFIER')).join('\n'))
  .digest('hex').slice(0, 32);
const token = [stable.slice(0, 8), stable.slice(8, 12), stable.slice(12, 16), stable.slice(16, 20), stable.slice(20)].join('-');
const modelIdentifier = `Rumoca_${token.replaceAll('-', '_')}`;
const replaceToken = content => content.replaceAll(previousToken, token).replaceAll(previousIdentifier, modelIdentifier);

// FMI arrays carry one start value per element. Some importers reject the
// scalar shorthand used in the generated metadata for a uniform array.
xml = replaceToken(xml).replace(/<Float64\b[^>]*\bstart="([^"]+)"[^>]*>\s*<Dimension start="(\d+)"\/>\s*<\/Float64>/g,
  (variable, start, size) => !start.includes(' ') && Number(size) > 1
    ? variable.replace(`start="${start}"`, `start="${Array(Number(size)).fill(start).join(' ')}"`)
    : variable);
writeFileSync(source, xml);
for (const [file, content] of generated) {
  const fixed = replaceToken(content);
  if (fixed !== content) writeFileSync(file, fixed);
}
const buildDescription = join(sources, 'buildDescription.xml');
writeFileSync(buildDescription, replaceToken(readFileSync(buildDescription, 'utf8')));

const variables = Object.fromEntries(
  [...xml.matchAll(/<Float64\b([^>]*?)(?:\/>|>(\s*(?:<Dimension[^>]+>\s*)*)<\/Float64>)/g)]
    .map(([, attrs, dimension = '']) => [
      attrs.match(/name="([^"]+)"/)[1],
      [attrs.match(/valueReference="(\d+)"/)[1], dimension.match(/start="(\d+)"/)?.[1] ?? '1'],
    ]),
);
const { state, westOrder, eastOrder, seedState, soloRival, terrain } = variables;
if (!state || !westOrder || !eastOrder || !seedState || !soloRival || !terrain ||
    state[1] !== seedState[1] || westOrder[1] !== eastOrder[1]) {
  throw new Error('The FMI input and output arrays do not match the game ABI');
}
writeFileSync(output, [
  `#define MODEL_TOKEN "${token}"`,
  `#define MODEL_IDENTIFIER "${modelIdentifier}"`,
  `#define WORLD_SIZE ${state[1]}`,
  `#define ORDER_SIZE ${westOrder[1]}`,
  `#define TERRAIN_SIZE ${terrain[1]}`,
  `#define STATE_REFERENCE ${state[0]}`,
  `#define WEST_REFERENCE ${westOrder[0]}`,
  `#define EAST_REFERENCE ${eastOrder[0]}`,
  `#define SEED_REFERENCE ${seedState[0]}`,
  `#define SOLO_REFERENCE ${soloRival[0]}`,
  `#define TERRAIN_REFERENCE ${terrain[0]}`,
].join('\n') + '\n');
