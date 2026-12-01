// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from 'node:fs';

const [file, header] = process.argv.slice(2);
const source = readFileSync(file, 'utf8');
const size = Number(readFileSync(header, 'utf8').match(/WORLD_SIZE (\d+)/)[1]);

// Rumoca 0.10.4 lowers a conditional vector call to one identical call per
// selected scalar. Coalesce only when every scalar block is equivalent and
// adjacent. The original generated FMU remains usable if this shape changes.
const scalar = /    \{\n        double \*const fc_outer = r;\n        const double \*const fc_captures = r \+ (\d+);\n        double fc_out\[1\];\n(?:(?!double \*const fc_outer = r;)[\s\S])*?    r\[0\] = m->p\[(\d+)\];\n    fc_out\[0\] = r\[0\];\n            \}\n        \}\n        if \(!fc_taken\) \{\n(?:(?!double \*const fc_outer = r;)[\s\S])*?int status=rumoca_scalar_pure_\d+\([^\n]+\n(?:(?!double \*const fc_outer = r;)[\s\S])*?    fc_out\[0\] = r\[(\d+)\];\n        \}\n        for \(size_t k=0; k<1; \+\+k\) fc_outer\[(\d+)\+k\] = fc_out\[k\];\n    \}\n/g;

const blocks = [...source.matchAll(scalar)];
const normalized = ([block, capture, seed, result, destination]) => block
  .replace(`const double *const fc_captures = r + ${capture};`, 'const double *const fc_captures = r;')
  .replace(`r[0] = m->p[${seed}];\n    fc_out[0] = r[0];`, 'SEED')
  .replace(`fc_out[0] = r[${result}];`, 'RESULT')
  .replace(`fc_outer[${destination}+k]`, 'fc_outer[k]');

if (blocks.length !== size) {
  console.warn('Rumoca did not emit the known scalar expansion. Using the compiler output as generated.');
} else {
  const first = blocks[0];
  const seed = Number(first[2]);
  const result = Number(first[3]);
  const signature = normalized(first);
  if (!blocks.every((block, i) =>
    (!i || block.index === blocks[i - 1].index + blocks[i - 1][0].length) &&
    Number(block[1]) === i && Number(block[2]) === seed + i &&
    Number(block[3]) === result + i && Number(block[4]) === i && normalized(block) === signature)) {
    throw new Error('Rumoca vector expansion changed. Check the generated FMI state update.');
  }
  const last = blocks.at(-1);
  const vector = first[0]
    .replace('double fc_out[1];', `double fc_out[${size}];`)
    .replace(`                double r[1];\n                fc_taken = 1;\n    r[0] = m->p[${seed}];\n    fc_out[0] = r[0];`,
      `                fc_taken = 1;\n                memcpy(fc_out, &m->p[${seed}], sizeof(fc_out));`)
    .replace(`fc_out[0] = r[${result}];`, `memcpy(fc_out, &r[${result}], sizeof(fc_out));`)
    .replace('for (size_t k=0; k<1; ++k) fc_outer[0+k] = fc_out[k];', 'memcpy(fc_outer, fc_out, sizeof(fc_out));');
  if ((vector.match(/memcpy/g) ?? []).length !== 3) throw new Error('Failed to coalesce the generated FMI state update.');
  writeFileSync(file, source.slice(0, first.index) + vector + source.slice(last.index + last[0].length));
}
