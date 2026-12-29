// Use tracked Core sources so the browser build and type checker use the same revision.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const [checkout] = process.argv.slice(2);
if (!checkout) throw Error('Expected KeyTandem directory');
const git = (...args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' });
const revision = git('rev-parse', 'HEAD').trim();
const read = (path) => git('show', revision + ':packages/core/' + path);
const manifest = JSON.parse(read('package.json'));
if (manifest.name !== '@keytandem/core') throw Error('Unexpected package');
const local = JSON.parse(await readFile('package.json', 'utf8'));
for (const [name, version] of Object.entries(manifest.dependencies)) {
    if (local.dependencies[name] !== version) throw Error('Check dependency version: ' + name);
}
const dir = resolve('vendor/keytandem');
const files = git('ls-tree', '--name-only', '-r', revision + ':packages/core/src')
    .trim()
    .split('\n');
if (!files.includes('index.ts') || files.some((f) => !/^(?:[\w-]+\/)*[\w-]+\.ts$/.test(f)))
    throw Error('Review the Core source layout');
const sources = files.map((path) => [resolve(dir, path), read('src/' + path)]);
await rm(dir, { recursive: true, force: true });
for (const [file, contents] of sources) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
}
await writeFile(
    resolve(dir, 'README.md'),
    'Generated from [KeyTandem Core](https://github.com/oz-coden/KeyTandem/tree/' +
        revision +
        '/packages/core/src). Edit upstream and run `node scripts/vendor-keytandem.mjs ../KeyTandem` to refresh.\n',
);
const notices = [];
for (const name of [...Object.keys(manifest.dependencies), 'eslint-visitor-keys']) {
    const root = resolve('node_modules', name);
    const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
    const license = await readFile(resolve(root, name === 'jsonc-parser' ? 'LICENSE.md' : 'LICENSE'), 'utf8');
    notices.push(
        name +
            ' ' +
            version +
            '\n\n' +
            license
                .trim()
                .replace(/\r\n/g, '\n')
                .replace(/[ \t]+$/gm, ''),
    );
}
await writeFile('tools/keytandem/NOTICE.txt', notices.join('\n\n---\n\n') + '\n');
