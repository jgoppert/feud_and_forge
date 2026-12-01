// SPDX-License-Identifier: Apache-2.0
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const [source, output, header] = process.argv.slice(2);
const identifier = readFileSync(header, 'utf8').match(/MODEL_IDENTIFIER "([^"]+)"/)[1];
const sources = join(source, 'sources');
cpSync('scripts/fmi3', sources, { recursive: true });
const modelHeader = join(sources, 'model.h');
writeFileSync(modelHeader, readFileSync(modelHeader, 'utf8').replace(/^#define FMI3_FUNCTION_PREFIX .*\n/m, ''));
const binaries = join(source, 'binaries', 'x86_64-linux');
mkdirSync(binaries, { recursive: true });
const cfiles = readdirSync(sources).filter(name => name.endsWith('.c')).map(name => join(sources, name));
execFileSync(process.env.NATIVE_CC ?? 'cc', ['-O2', '-shared', '-fPIC', ...cfiles, '-lm', '-o', join(binaries, `${identifier}.so`)], { stdio: 'inherit' });
execFileSync(process.env.PYTHON ?? 'python3', ['-c', `
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import sys
root = Path(sys.argv[1])
with ZipFile(sys.argv[2], "w", ZIP_DEFLATED) as result:
    for file in sorted(root.rglob("*")):
        if file.is_file():
            result.write(file, file.relative_to(root).as_posix())
`, source, output], { stdio: 'inherit' });
