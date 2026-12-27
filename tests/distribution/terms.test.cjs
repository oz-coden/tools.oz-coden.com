const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, readFile, readdir, mkdir, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

// Synthetic test inputs, not licenses applied to this repository.
const examples = [
    ['no license', {}],
    ['MIT', { LICENSE: 'SPDX-License-Identifier: MIT\r\n' }],
    ['GPL', { COPYING: 'SPDX-License-Identifier: GPL-3.0-only\n' }],
    ['separate notices', { 'LICENCE.md': '個別の利用条件\r\n', 'COPYING.LESSER': 'Example\n', 'NOTICE.txt': 'Attribution\n' }],
    ['third-party notices only', { 'vendor/example/LICENSE': 'Third party only.\n' }]
];
for (const [name, notices] of examples) {
    test('publish notices verbatim: ' + name, async t => {
        const { copyPublic } = await import('../../scripts/public-files.mjs');
        const dir = await mkdtemp(join(tmpdir(),'tool-terms-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const src=join(dir,'tool'), dest=join(dir,'build');
        const files = { 'index.html': '<main></main>', ...notices };
        for (const [file, contents] of Object.entries({ ...files, 'LICENSE.bak':'backup', 'README.md':'private' })) {
            await mkdir(join(src,file,'..'), { recursive: true });
            await writeFile(join(src,file), contents);
        }
        await copyPublic(src, dest);
        const published = await readdir(dest,{ recursive:true, withFileTypes:true });
        const names=published.filter(x=>x.isFile()).map(x=>join(x.parentPath,x.name));
        assert.deepEqual(names.sort(),Object.keys(files).map(name=>join(dest,name)).sort());
        for(const file of Object.keys(files))
            assert.deepEqual(await readFile(join(dest,file)), await readFile(join(src,file)));
    });
}
