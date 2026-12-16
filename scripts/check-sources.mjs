import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const { tools } = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
assert.deepEqual((await readdir(join(root, 'tools'))).sort(), tools.map(t => t.slug).sort());
const tests = join(root, 'tests');
for (const { slug } of tools) {
    for (const file of await readdir(join(root, 'tools', slug))) {
        if (file.endsWith('.js')) execFileSync(process.execPath, ['--check', join(root, 'tools', slug, file)]);
    }
}
for (const dir of await readdir(tests, {withFileTypes:true})) {
    if (!dir.isDirectory()) continue;
    for (const name of (await readdir(join(tests, dir.name))).sort()) {
        if (!name.endsWith('.cjs')) continue;
        const file = join(tests, dir.name, name);
        console.log('Checking', file);
        execFileSync(process.execPath, name.endsWith('.test.cjs') ? ['--test', file] : [file], {cwd:root,stdio:'inherit'});
    }
}
