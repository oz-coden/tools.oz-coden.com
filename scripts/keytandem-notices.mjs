import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Include dependencies from both the editor and the worker, including nested installs.
export async function keyTandemNotices(root, metafile) {
    const packages = new Set();
    for (const input of Object.keys(metafile.inputs)) {
        const match = input.match(/^((?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+)\//);
        if (match) packages.add(match[1]);
    }
    if (!packages.has('node_modules/@keytandem/core')) throw Error('Missing @keytandem/core in browser build');
    const notices = [];
    for (const path of [...packages].sort()) {
        const dir = resolve(root, path);
        const { name, version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
        const files = (await readdir(dir)).filter(file => /^(?:licen[cs]e|copying|notice)(?:\.(?:md|txt))?$/i.test(file)).sort();
        if (!files.some(file => /^(licen[cs]e|copying)/i.test(file))) throw Error('Review license for ' + name);
        const contents = await Promise.all(files.map(file => readFile(join(dir, file), 'utf8')));
        notices.push(name + ' ' + version + '\n\n' + contents.map(text => text.trim().replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '')).join('\n\n'));
    }
    return notices.join('\n\n---\n\n') + '\n';
}
