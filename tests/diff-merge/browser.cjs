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
        await page.setViewportSize({width:320, height:800});
        await page.reload();
        await page.locator('#panes .pane').first().waitFor();
        const view = name => page.locator('button[data-view="' + name + '"]');
        const values = () => page.evaluate(async () => (await editorReady).editor.getModels().map(model => model.getValue()));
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
