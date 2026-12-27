const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {chromium} = require('playwright');
const {siteServer, trackMonaco} = require('../site-server.cjs');

(async () => {
    const server = siteServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch({executablePath: process.env.BROWSER_EXECUTABLE_PATH});
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
        // Hold a real comparison reply until a shorter file has replaced
        // its input. Releasing it must not apply out-of-range line numbers.
        await page.addInitScript(() => {
            window.Worker = class extends Worker {
                constructor(...args) {
                    super(...args);
                    this.addEventListener('message', event => {
                        if (!window.holdDiff || !Array.isArray(event.data?.res?.changes)) return;
                        window.holdDiff = false;
                        event.stopImmediatePropagation();
                        window.releaseDiff = () => this.dispatchEvent(new MessageEvent('message', {data:event.data}));
                    });
                }
            };
        });
        const assets = trackMonaco(server);
        await page.goto('http://127.0.0.1:' + server.address().port + '/diff-merge/');
        const named = side => page.getByRole('textbox', {name:side+'のテキスト', exact:true});
        await named('左').focus();
        assert(await named('右').count() === 1);
        assets.report('diff');
        assets.stop();
        const actions = await page.evaluate(async () => {
            const monaco = await editorReady;
            return monaco.editor.getDiffEditors()[0].getOriginalEditor().getSupportedActions().map(action => action.id);
        });
        for (const id of ['actions.find', 'editor.action.quickCommand', 'editor.action.toggleHighContrast']) {
            assert.ok(actions.includes(id), id);
        }
        await page.keyboard.press('Control+f');
        await page.locator('.original .find-widget.visible').waitFor();
        assert.ok(await page.evaluate(() => Array.from(document.fonts).some(font => font.family === 'codicon')));
        await page.keyboard.press('Escape');
        await named('左').focus();
        await page.keyboard.insertText('日本語');
        await page.locator('#editor').evaluate(el => {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['日本語 '], 'example.txt'));
            el.dispatchEvent(new DragEvent('drop', {bubbles:true, dataTransfer, clientX:el.getBoundingClientRect().right - 20}));
        });
        await page.getByText('差分 1 か所').waitFor();
        await page.locator('.char-insert').first().waitFor();
        await page.click('#next');
        const download = page.waitForEvent('download');
        await page.getByLabel('右を保存').click();
        const file = await download;
        assert.equal(file.suggestedFilename(), 'example.txt');
        assert.equal(await readFile(await file.path(), 'utf8'), '日本語 ');
        await page.locator('.modified textarea').first().focus();
        await page.keyboard.press('Control+a');
        await page.keyboard.insertText('日本語');
        await page.getByText('一致しています').waitFor();
        // Compare text, but download untouched UTF-8 files byte for byte.
        page.on('dialog', dialog => dialog.accept());
        const values = () => page.evaluate(async () => (await editorReady).editor.getModels().map(model => model.getValue()));
        let serial = 0;
        async function openText(side, text) {
            const path = 'roundtrip-' + (++serial) + '.txt';
            const pane = page.locator('#panes .pane').nth(side);
            await pane.locator('input').setInputFiles({name:path, mimeType:'text/plain', buffer:Buffer.from(text)});
            await pane.getByText(path, {exact:true}).waitFor();
        }
        async function expectDownload(side, text) {
            const event = page.waitForEvent('download');
            await page.getByLabel(side + 'を保存').click();
            assert.deepEqual(await readFile(await (await event).path()), Buffer.from(text));
        }
        const mixed = '甲\r\n乙\n😀\r\n';
        await openText(0, mixed);
        assert.doesNotMatch(await page.locator('#left-count').innerText(), /LF/);
        await expectDownload('左', mixed);
        await openText(1, '甲\n乙\n😀\n');
        await page.locator('#status').filter({hasText:'保存形式'}).waitFor();
        await page.evaluate(() => { window.holdDiff = true; });
        await openText(1, '甲\n乙\n😀.\n');
        await page.waitForFunction(() => typeof window.releaseDiff === 'function');
        await openText(1, 'x');
        await page.evaluate(() => window.releaseDiff());
        await page.getByText('差分 1 か所').waitFor();
        assert.equal((await values())[1], 'x');
        await openText(1, '甲\n乙\n😀\n');
        await page.locator('#status').filter({hasText:'保存形式'}).waitFor();
        await page.locator('.original textarea').first().focus();
        await page.keyboard.press('Control+Home');
        await page.keyboard.insertText('追記');
        assert.match(await page.locator('#left-count').innerText(), /CRLF$/);
        await expectDownload('左', '追記甲\r\n乙\r\n😀\r\n');
        await page.locator('.original textarea').first().focus();
        await page.keyboard.press('Control+z');
        await page.waitForFunction(async () => (await editorReady).editor.getModels()[0].getValue().startsWith('甲'));
        assert.doesNotMatch(await page.locator('#left-count').innerText(), /LF/);
        await expectDownload('左', mixed);
        // Exercise the format matrix in a fresh document to keep repeated
        // downloads independent of the previous editing and undo sequence.
        await page.reload();
        await page.locator('#panes .pane').first().waitFor();
        for (const text of ['\uFEFF' + mixed, 'a\nb', 'a\r\nb\r\n', 'a\rb\r', '', '\uFEFFa\nb\n']) {
            await openText(1, text);
            await expectDownload('右', text);
        }
        await openText(0, 'a\nb\n');
        await page.locator('#status').filter({hasText:'保存形式'}).waitFor();
        await openText(0, '\uFEFFa\nb\n');
        await page.locator('#status').filter({hasText:'一致しています'}).waitFor();

        await page.setViewportSize({width:320, height:800});
        await page.reload();
        await page.locator('#panes .pane').first().waitFor();
        const view = name => page.locator('button[data-view="' + name + '"]');
        await page.locator('[data-oz-theme]').selectOption('dark');
        await page.locator('#editor .monaco-editor.vs-dark').first().waitFor();
        await view('right').click();
        assert.equal(await page.locator('#single-editor .monaco-editor.vs-dark').isVisible(), true);
        await page.locator('#single-editor').evaluate(el => {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['right'], 'right.txt'));
            el.dispatchEvent(new DragEvent('drop', {bubbles:true, dataTransfer, clientX:el.getBoundingClientRect().left + 10}));
        });
        await page.getByText('差分 1 か所').waitFor();
        assert.deepEqual(await values(), ['', 'right']);
        assert.equal(await page.locator('#right-count').innerText(), '右 1 行');
        await page.locator('[data-oz-theme]').selectOption('light');
        await page.locator('#single-editor .monaco-editor.vs').waitFor();
        await page.check('#wrap-lines');
        assert.equal(await named('右').count(),1);
        await view('left').click();
        const input = page.locator('#single-editor textarea').first();
        await input.focus();
        await page.keyboard.insertText('left');
        await view('split').click();
        for (const side of ['左','右']) assert.equal(await named(side).count(),1);
        await page.uncheck('#wrap-lines');
        for (const side of ['左','右']) assert.equal(await named(side).count(),1);
        assert.equal(await page.locator('#editor .monaco-editor.vs').first().isVisible(), true);
        assert.deepEqual(await values(), ['left', 'right']);
        await view('left').click();
        await input.focus();
        await page.keyboard.press('Control+z');
        await page.waitForFunction(async () => (await editorReady).editor.getModels()[0].getValue() === '');
        assert.deepEqual(await values(), ['', 'right']);
        await page.click('#next');
        assert.equal(await view('split').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.ok(page.workers().every(w => !/(css|ts|html)\.worker-/.test(w.url())));
        assert.deepEqual(errors, []);
    } finally {
        await browser?.close();
        server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
