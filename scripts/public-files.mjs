import { cp, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

// Copy only conventional public notices. Never infer a license from the catalog or add a default.
export const isTermsFile = name => /^(?:LICEN[CS]E|COPYING(?:\.LESSER)?|NOTICE)(?:\.(?:md|txt))?$/i.test(name);

const excluded = new Set(['node_modules', 'tests', 'scripts', 'package.json', 'package-lock.json', 'README.md', 'CNAME']);
export async function copyPublic(from, to) {
    await mkdir(to, { recursive: true });
    for (const entry of await readdir(from, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || excluded.has(entry.name)) continue;
        if (entry.isDirectory()) await copyPublic(join(from, entry.name), join(to, entry.name));
        else if (entry.isFile() && (isTermsFile(entry.name) || /\.(?:html|css|js|json|txt|svg|png|jpe?g|webp|ico|woff2?)$/i.test(entry.name))) await cp(join(from, entry.name), join(to, entry.name));
    }
}
