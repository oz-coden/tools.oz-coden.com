const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');
const { siteServer } = require('../site-server.cjs');
const server = siteServer();
const file = (name, object) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(object)),
});
(async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser;
    try {
        const exe = process.env.BROWSER_EXECUTABLE_PATH;
        browser = await chromium.launch(
            exe ? { executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {},
        );
        const p = await browser.newPage();
        p.setDefaultTimeout(15000);
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto('http://127.0.0.1:' + server.address().port + '/keytandem/');
        const button = (name) => p.getByRole('button', { name, exact: true });
        const load = async (...files) => {
            await p.locator('#files input[type=file]').first().setInputFiles(files);
            for (const [i, file] of files.entries())
                await p.locator('.filename').nth(i).filter({ hasText: file.name }).waitFor();
        };
        const download = async (name) => {
            const [d] = await Promise.all([p.waitForEvent('download'), p.click('#download')]);
            assert.equal(d.suggestedFilename(), name);
            return JSON.parse(await readFile(await d.path(), 'utf8'));
        };
        const apply = () => p.click('#op-apply');
        const keys = () => p.locator('#rows code').allTextContents();
        const en = { a: '%s %d', b: '%1$s', nest: { start: 'Start', stop: 'Stop' }, 'a.b': 'Dotted' };
        const ja = { a: '%2$d %1$s', b: 'なし', extra: '残す' };
        await load(file('en.json', en), file('ja.json', ja));
        await p.selectOption('#filter', 'placeholders');
        assert.deepEqual(await keys(), ['b']);
        assert.equal(await p.innerText('.argument-diff'), '不足 %1$s');
        await p.click('#sync');
        assert.match(await p.innerText('#op-body'), /左 · en.json → 右 · ja.json/);
        assert.equal(await p.innerText('.op-list'), 'nest.start\nnest.stop\n["a.b"]');
        await apply();
        await p.selectOption('#filter', 'empty');
        assert.deepEqual(await keys(), ['nest.start', 'nest.stop', '["a.b"]']);
        await p.click('#undo');
        assert.deepEqual(await keys(), []);
        await p.click('#redo');
        assert.equal((await keys()).length, 3);
        await p.click('#undo');
        await p.click('#sync');
        await p.selectOption('#op-fill', 'copy');
        await apply();
        await button('右の保存・変換').click();
        const synced = { ...en, ...ja };
        assert.deepEqual(await download('ja.json'), synced);
        await p.click('#template');
        await p.fill('#op-name', 'template.json');
        await apply();
        assert.deepEqual(await download('template.json'), {
            a: '',
            b: '',
            nest: { start: '', stop: '' },
            'a.b': '',
        });
        assert.match(await p.innerText('#names'), /ja.json/);
        await p.selectOption('#filter', 'all');
        await p.click('#add-key');
        await p.getByLabel('キー名 1').fill('nested');
        await button('＋ 階層を追加').click();
        await p.getByLabel('キー名 2').fill('a.b');
        await p.fill('#op-value', '値');
        await apply();
        await button('nested["a.b"] のキー操作').click();
        await p.fill('#op-name', 'label');
        await apply();
        await button('nested.label のキー操作').click();
        await p.selectOption('#op-path', '1');
        await p.fill('#op-name', 'extra');
        await apply();
        assert.match(await p.innerText('#op-error'), /同名/);
        await p.selectOption('#op-type', 'delete');
        await p.click('#op-cancel');
        assert.ok((await keys()).includes('nested.label'));
        await button('nested.label のキー操作').click();
        await p.selectOption('#op-path', '1');
        await p.selectOption('#op-type', 'delete');
        await apply();
        assert.ok(!(await keys()).includes('nested.label'));
        await p.click('#undo');
        assert.equal(await button('nested.label 右 編集').innerText(), '値');
        await p.click('#redo');
        await button('右の保存・変換').click();
        const saved = await download('ja.json');
        assert.deepEqual(saved, synced);
        await load(file('source.json', en), file('saved.json', saved));
        assert.ok(await p.isDisabled('#sync'));
        assert.equal(await button('nest.start 右 編集').innerText(), 'Start');
        await load(file('left.json', { item: 'Title' }), file('right.json', { item: { title: '表題' } }));
        await button('item のキー操作').click();
        await p.selectOption('#op-type', 'delete');
        assert.match(await p.innerText('#op-body'), /配下のキーすべて/);
        await p.selectOption('#op-side', '0');
        assert.doesNotMatch(await p.innerText('#op-body'), /配下のキーすべて/);
        await p.click('#op-cancel');
        await p.click('#reset');
        await p.setViewportSize({ width: 320, height: 720 });
        await load(file('source.json', en));
        await p.click('#template');
        await p.fill('#op-name', 'translated.properties');
        await apply();
        assert.match(await p.innerText('#op-error'), /flat string/);
        await p.fill('#op-name', 'translated.json');
        await apply();
        assert.match(await p.innerText('#files'), /未保存/);
        await button('nest.start 右 編集').click();
        await p.fill('.edit textarea', '開始');
        await button('確定').click();
        await button('右の保存・変換').click();
        assert.equal((await download('translated.json')).nest.start, '開始');
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await load(file('labels.json', {}), file('labels.json', { first: 'One', second: 'Two' }));
        await button('基準にする').click();
        await p.click('#sync');
        assert.match(await p.innerText('#op-body'), /右 · labels.json → 左 · labels.json/);
        await p.click('#op-cancel');
        await p.selectOption('#filter', 'missing');
        await button('first 左 追加').click();
        await p.fill('.edit textarea', '一');
        await p.keyboard.press('Control+Enter');
        assert.deepEqual(await keys(), ['second']);
        assert.ok(await button('second 左 追加').evaluate((b) => document.activeElement === b));
        assert.deepEqual(errors, []);
        console.log('PASS KeyTandem placeholders, sync, templates, path actions and undo');
    } finally {
        await browser?.close();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
