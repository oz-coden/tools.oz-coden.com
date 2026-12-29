// Pin a local checkout of the reviewed Core revision until npm distribution is available.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [checkout, revision] = process.argv.slice(2);
if (!checkout || !/^[\da-f]{40}$/.test(revision))
    throw Error('Expected KeyTandem directory and full commit ID');
const source = resolve(checkout, 'packages/core');
const manifest = JSON.parse(await readFile(resolve(source, 'package.json'), 'utf8'));
const local = JSON.parse(await readFile('package.json', 'utf8'));
for (const [name, version] of Object.entries(manifest.dependencies)) {
    if (local.dependencies[name] !== version) throw Error('Check dependency version: ' + name);
}
await build({
    absWorkingDir: source,
    entryPoints: ['src/index.ts'],
    format: 'esm',
    packages: 'external',
    bundle: true,
    target: 'es2022',
    outfile: resolve('vendor/keytandem.mjs'),
    banner: {
        js: '// Generated from https://github.com/oz-coden/KeyTandem/tree/' + revision + '/packages/core',
    },
});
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
