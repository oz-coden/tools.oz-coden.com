import { build } from 'esbuild';
import { basename, join } from 'node:path';
import { copyFile } from 'node:fs/promises';

export async function buildEditors(root, output) {
    const source = join(root, 'node_modules/monaco-editor');
    const outdir = join(output, 'vendor/monaco');
    const options = {
        absWorkingDir: root, outdir, bundle: true, minify: true, target: 'es2020',
        format: 'esm', splitting: true, chunkNames: '[name]-[hash]',
        loader: { '.ttf': 'file' }, legalComments: 'external'
    };
    // Worker scripts run in their own contexts and must not import the DOM editor.
    const workers = await build({
        ...options, metafile: true, entryNames: '[name]-[hash]',
        entryPoints: ['editor/editor', 'language/html/html', 'language/css/css', 'language/typescript/ts']
            .map(name => join(source, 'esm/vs', name + '.worker.js'))
    });
    const urls = {};
    for (const [file, entry] of Object.entries(workers.metafile.outputs)) {
        if (entry.entryPoint) urls[basename(entry.entryPoint, '.worker.js')] = basename(file);
    }
    // A single build shares the editor core, font and language chunks across both pages.
    await build({
        ...options,
        entryPoints: ['scripts/monaco/diff.js', 'scripts/monaco/ide.js'],
        define: { MONACO_WORKERS: JSON.stringify(urls) }
    });
    for (const name of ['LICENSE', 'ThirdPartyNotices.txt']) {
        await copyFile(join(source, name), join(outdir, name));
    }
}
