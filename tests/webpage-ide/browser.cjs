const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');
const { unzipSync, strFromU8 } = require('fflate');

const { siteServer, trackMonaco } = require('../site-server.cjs');
const server = siteServer();

(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
    let passed = 0;
    async function check(name, run) { await run(); console.log(`PASS ${name}`); passed++; }
    async function setup(blockStorage = false, blockEditor = false, runPreview = true) {
        const context = await browser.newContext();
        const page = await context.newPage();
        if (blockEditor) await page.route('**/vendor/monaco/ide.js*', route => route.abort());
        if (blockStorage) await page.addInitScript(() => {
            Storage.prototype.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
            Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'QuotaExceededError'); };
        });
        await page.goto(base + '/webpage-ide/');
        await page.waitForURL('**/webpage-ide/');
        await page.locator('#save-all').waitFor();
        if (!blockEditor) {
            await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            if (runPreview) await page.locator('#auto-preview').check();
        }
        return { context, page };
    }
    try {
        const { context, page } = await setup();
        const preview = page.frameLocator('#preview');
        const frame = () => page.frames().find(f => f.parentFrame() === page.mainFrame());
        await check('Site root opens the IDE at its public subpath', async () => {
            assert.equal(new URL(page.url()).pathname, '/webpage-ide/');
            await preview.getByRole('heading', { name: 'h1要素' }).waitFor();
        });
        await check('CSS and module JavaScript resolve attribute variants and Unicode safely', async () => {
            await page.evaluate(() => {
                models.html.setValue(`<h1 id="probe">日本語</h1><link REL="stylesheet" HREF = './style.css?v=1'><script type="module" src = "./script.js#v1"></script><p data-example='src="script.js"'>literal</p>`);
                models.css.setValue('#probe { color: rgb(12, 34, 56); }');
                models.js.setValue(`document.querySelector('#probe').dataset.result = '実行済み </script>';`);
            });
            await preview.locator('#probe[data-result="実行済み </script>"]').waitFor();
            assert.equal(await frame().locator('#probe').evaluate(el => getComputedStyle(el).color), 'rgb(12, 34, 56)');
            assert.equal(await preview.locator('p').getAttribute('data-example'), 'src="script.js"');
        });
        await check('preview cannot read parent DOM or storage, navigate parent, or open popups', async () => {
            await page.evaluate(() => {
                models.js.setValue(`
                    const blocked = {};
                    try { parent.document.body.dataset.compromised = 'yes'; blocked.parent = false; } catch (_) { blocked.parent = true; }
                    try { localStorage.getItem('web_ide_html'); blocked.storage = false; } catch (_) { blocked.storage = true; }
                    try { top.location.href = 'https://example.invalid/'; blocked.navigation = false; } catch (_) { blocked.navigation = true; }
                    blocked.popup = window.open('about:blank') === null;
                    document.querySelector('#probe').textContent = JSON.stringify(blocked);
                `);
            });
            await preview.getByText('{"parent":true,"storage":true,"navigation":true,"popup":true}', { exact: true }).waitFor();
            assert.equal(await page.locator('body').getAttribute('data-compromised'), null);
            assert.equal(new URL(page.url()).pathname, '/webpage-ide/');
        });
        await check('remote resources require a preview run and stay inside the sandbox', async () => {
            await page.locator('#stop-preview').click();
            const resources = [];
            await page.route('https://assets.invalid/**', async route => {
                resources.push(route.request().frame().parentFrame() === page.mainFrame());
                await route.fulfill({contentType:'text/javascript',body:"document.body.dataset.loaded='yes'"});
            });
            await page.evaluate(() => models.html.setValue('<body><script src="https://assets.invalid/demo.js"></script>'));
            assert.deepEqual(resources, []);
            await page.locator('#run-preview').click();
            await preview.locator('body[data-loaded="yes"]').waitFor();
            assert.deepEqual(resources,[true]);
            assert.equal(await page.locator('body').getAttribute('data-loaded'),null);
            await page.locator('#stop-preview').click();
        });
        await check('empty drafts survive reload and changes save before preview debounce', async () => {
            await page.evaluate(() => Object.values(models).forEach(model => model.setValue('')));
            await page.waitForFunction(() => ['html', 'css', 'js'].every(t => localStorage.getItem('web_ide_' + t) === ''));
            assert.deepEqual(await page.evaluate(() => ['html', 'css', 'js'].map(t => localStorage.getItem(`web_ide_${t}`))), ['', '', '']);
            await page.reload();
            await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            assert.deepEqual(await page.evaluate(() => Object.values(models).map(model => model.getValue())), ['', '', '']);
        });
        await check('file controls work with the keyboard and downloads contain original text', async () => {
            await page.getByRole('button', { name: 'style.css', exact: true }).press('Enter');
            assert.equal(await page.getByRole('button', { name: 'style.css', exact: true }).getAttribute('aria-pressed'), 'true');
            await page.evaluate(() => models.css.setValue('/* 日本語 */\nbody { color: red; }'));
            const downloadEvent = page.waitForEvent('download');
            await page.getByTitle('CSSを保存').click();
            const download = await downloadEvent;
            assert.equal(download.suggestedFilename(), 'style.css');
            assert.equal(await readFile(await download.path(), 'utf8'), '/* 日本語 */\nbody { color: red; }');
        });
        await check('theme persists and mobile layout stays inside the viewport', async () => {
            await page.locator('[data-oz-theme]').selectOption('dark');
            await page.reload();
            await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
            await page.getByRole('button', { name: 'プレビューを実行', exact: true }).click();
            await page.setViewportSize({ width: 390, height: 844 });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            assert.ok((await page.locator('#editor-container').boundingBox()).height > 100);
            assert.ok((await page.locator('#preview').boundingBox()).height > 100);
        });
        await context.close();
        await check('language workers follow tab activation and supply completions and diagnostics', async () => {
            const assets = trackMonaco(server);
            const { context, page } = await setup(false, false, false);
            const uses = name => worker => new URL(worker.url()).pathname.includes('/' + name + '.worker-');
            const editorField = name => page.getByRole('textbox', {name: name + ' のコード編集欄', exact: true});
            await editorField('index.html').waitFor({state: 'attached'});
            async function complete(type, workerName, text, expected) {
                await page.locator('#tab-' + type + ' .file-select').click();
                const name = await page.locator('#tab-' + type + ' .file-select').innerText();
                assert.equal(await editorField(name).count(), 1);
                assert.ok(await page.evaluate(type => editor.getModel() === models[type], type));
                await page.evaluate(text => {
                    editor.setValue(text);
                    editor.setPosition({ lineNumber: 1, column: text.length + 1 });
                    editor.focus();
                }, text);
                if (!page.workers().some(uses(workerName))) {
                    await page.waitForEvent('worker', { predicate: uses(workerName) });
                }
                await page.evaluate(() => editor.trigger('keyboard', 'editor.action.triggerSuggest', {}));
                await page.locator('.suggest-widget .monaco-list-row').filter({ hasText: expected }).first().waitFor();
                await page.keyboard.press('Escape');
                assets.report('Web IDE through ' + type);
            }
            await complete('html', 'html', '<di', /^div$/);
            assert.equal(page.workers().some(uses('css')), false);
            assert.equal(page.workers().some(uses('ts')), false);
            await complete('css', 'css', 'p { col', /^color$/);
            assert.equal(page.workers().some(uses('ts')), false);
            await complete('js', 'ts', 'document.que', /^querySelector/);
            await page.evaluate(() => editor.setValue('const x = ;'));
            await page.waitForFunction(() => monacoApi.editor.getModelMarkers({resource: models.js.uri})
                .some(marker => marker.severity === monacoApi.MarkerSeverity.Error));
            await page.locator('#tab-css .file-select').click();
            assert.equal(await editorField('style.css').count(), 1);
            assert.equal(await page.evaluate(() => editor.getValue()), 'p { col');
            assets.stop();
            assert.equal(page.workers().filter(uses('css')).length, 1);
            assert.equal(await page.locator('#preview').isVisible(), false);
            await context.close();
        });
        await check('mobile view changes preserve drafts and only explicit runs start the preview', async () => {
            const { context, page } = await setup(false, false, false);
            await page.setViewportSize({ width: 390, height: 844 });
            await page.evaluate(() => models.html.setValue('<h1>編集結果</h1>'));
            const view = name => page.locator('button[data-view="' + name + '"]');
            await view('preview').click();
            assert.equal(await page.locator('#preview').isVisible(), false);
            assert.equal(await page.locator('#preview-paused').isVisible(), true);
            assert.equal(await page.locator('#auto-preview').isChecked(), false);
            await view('editor').click();
            await page.click('#expand-workspace');
            assert.equal(await page.locator('#expand-workspace').getAttribute('aria-pressed'), 'true');
            assert.equal(await page.evaluate(() => editor.getValue()), '<h1>編集結果</h1>');
            await page.click('#run-preview');
            assert.equal(await view('preview').getAttribute('aria-pressed'), 'true');
            const heading = page.frameLocator('#preview').locator('h1');
            await heading.evaluate(el => el.textContent = '実行中');
            await view('editor').click();
            await view('preview').click();
            assert.equal(await heading.textContent(), '実行中');
            await page.click('#stop-preview');
            assert.equal(await page.locator('#preview').isVisible(), false);
            await page.click('#expand-workspace');
            assert.equal(await page.locator('#expand-workspace').getAttribute('aria-pressed'), 'false');
            await context.close();
        });
        await check('blocked storage does not stop editing, scripts, themes, or status reporting', async () => {
            const { context, page } = await setup(true);
            await page.evaluate(() => models.html.setValue('<h1>保存失敗時のプレビュー</h1>'));
            await page.frameLocator('#preview').getByRole('heading', { name: '保存失敗時のプレビュー' }).waitFor();
            assert.match(await page.locator('#saveStatus').innerText(), /自動保存できません/);
            await page.locator('[data-oz-theme]').selectOption('dark');
            assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
            await context.close();
        });
        await check('one failed file save does not block other files or hide unsaved changes', async () => {
            const { context, page } = await setup();
            await page.evaluate(() => {
                window.rejectCssSave = true;
                const originalSetItem = Storage.prototype.setItem;
                Storage.prototype.setItem = function (key, value) {
                    if (key === 'web_ide_css' && window.rejectCssSave) {
                        throw new DOMException('Full', 'QuotaExceededError');
                    }
                    return originalSetItem.call(this, key, value);
                };
                models.css.setValue('body { color: blue; }');
                models.js.setValue('document.body.dataset.saved = "yes";');
            });
            await page.waitForFunction(() => localStorage.getItem('web_ide_js') === 'document.body.dataset.saved = "yes";');
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_js')), 'document.body.dataset.saved = "yes";');
            assert.match(await page.getByRole('status').innerText(), /自動保存できません/);
            await page.evaluate(() => {
                window.rejectCssSave = false;
                models.html.setValue('<h1>未保存のCSSが残っています</h1>');
            });
            assert.match(await page.getByRole('status').innerText(), /自動保存できません/);
            await page.evaluate(() => models.css.setValue('body { color: green; }'));
            await page.waitForFunction(() => localStorage.getItem('web_ide_css') === 'body { color: green; }');
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_css')), 'body { color: green; }');
            await page.getByRole('status').filter({ hasText: '自動保存済' }).waitFor();
            await context.close();
        });
        await check('missing local editor module produces a useful error', async () => {
            const { context, page } = await setup(false, true);
            await page.getByRole('status').filter({ hasText: 'エディタを読み込めません' }).waitFor();
            await context.close();
        });
        await check('restored looping drafts remain editable and do not run after reload', async () => {
            const { context, page } = await setup(false, false, false);
            await page.evaluate(() => { models.html.setValue('<script src="script.js"></script>'); models.js.setValue('while (true) {}'); });
            await page.reload();
            await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            assert.equal(await page.locator('#auto-preview').isChecked(), false);
            assert.equal(await page.locator('#preview').isVisible(), false);
            assert.equal(await page.evaluate(() => models.js.getValue()), 'while (true) {}');
            await page.evaluate(() => models.js.setValue('document.documentElement.dataset.recovered = "yes";'));
            await page.getByRole('button', { name: 'プレビューを実行', exact: true }).click();
            await page.frameLocator('#preview').locator('html[data-recovered="yes"]').waitFor();
            await context.close();
        });
        await check('ZIP export preserves current files, Unicode and empty content', async () => {
            const { context, page } = await setup(false, false, false);
            const expected = { 'index.html': '<h1>日本語 😀</h1>', 'style.css': '', 'script.js': 'console.log("saved");' };
            await page.evaluate(v => { models.html.setValue(v['index.html']); models.css.setValue(v['style.css']); models.js.setValue(v['script.js']); }, expected);
            const event = page.waitForEvent('download');
            await page.getByRole('button', { name: '3ファイルをZIP保存', exact: true }).click();
            const file = await event;
            assert.equal(file.suggestedFilename(), 'webpage-source.zip');
            const files = unzipSync(new Uint8Array(await readFile(await file.path())));
            assert.deepEqual(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)])), expected);
            await context.close();
        });
        await check('a stale tab can edit, reload and export without replacing the shared draft', async () => {
            const { context, page } = await setup(false, false, false);
            const other = await context.newPage();
            await other.goto(page.url());
            await other.waitForSelector('#run-preview:enabled');
            await page.evaluate(() => models.html.setValue('first draft'));
            await other.waitForSelector('#draft-conflict:not([hidden])');
            await other.evaluate(() => {
                models.html.setValue('second draft');
                models.css.setValue('body { color: green; }');
            });
            await other.waitForFunction(() => localStorage.getItem('web_ide_css') === 'body { color: green; }');
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_html')), 'first draft');
            assert.equal(await other.locator('#reset-drafts').isDisabled(), true);
            assert.match(await other.innerText('#saveStatus'), /競合/);
            await other.reload();
            await other.waitForSelector('#draft-conflict:not([hidden])');
            assert.equal(await other.evaluate(() => models.html.getValue()), 'second draft');
            assert.equal(await other.locator('#preview').isVisible(), false);
            const event = other.waitForEvent('download');
            await other.click('#save-all');
            const zip = unzipSync(new Uint8Array(await readFile(await (await event).path())));
            assert.equal(strFromU8(zip['index.html']), 'second draft');
            other.once('dialog', d => d.dismiss());
            await other.click('#use-saved');
            assert.equal(await other.evaluate(() => models.html.getValue()), 'second draft');
            other.once('dialog', d => d.accept());
            await Promise.all([other.waitForEvent('load'), other.click('#use-saved')]);
            await other.waitForSelector('#run-preview:enabled');
            assert.equal(await other.evaluate(() => models.html.getValue()), 'first draft');
            assert.equal(await other.locator('#draft-conflict').isVisible(), false);
            await context.close();
        });
        await check('simultaneous writes recheck under the same lock and preserve the losing draft', async () => {
            const { context, page } = await setup(false, false, false);
            const other = await context.newPage();
            await other.goto(page.url());
            await other.waitForSelector('#run-preview:enabled');
            await page.evaluate(() => new Promise(ready => {
                navigator.locks.request('web-ide-drafts', () => new Promise(release => {
                    window.releaseDraft = release;
                    ready();
                }));
            }));
            await page.evaluate(() => { models.js.setValue('v1'); models.js.setValue('v2'); });
            await other.evaluate(() => models.js.setValue('other'));
            await page.evaluate(() => window.releaseDraft());
            await other.waitForSelector('#draft-conflict:not([hidden])');
            await other.waitForFunction(() => !document.querySelector('#use-saved').disabled);
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_js')), 'v2');
            assert.equal(await other.evaluate(() => sessionStorage.getItem('web_ide_pending_js')), 'other');
            assert.equal(await page.evaluate(() => sessionStorage.getItem('web_ide_pending_js')), null);
            await context.close();
        });
        await check('edits arriving while a completed write releases its lock are saved', async () => {
            const { context, page } = await setup(false, false, false);
            await page.evaluate(() => {
                const request = navigator.locks.request.bind(navigator.locks);
                navigator.locks.request = (name, write) => request(name, lock => {
                    write(lock);
                    if (localStorage.getItem('web_ide_html') === 'first') models.html.setValue('last');
                });
                models.html.setValue('first');
            });
            await page.waitForFunction(() => localStorage.getItem('web_ide_html') === 'last');
            assert.equal(await page.evaluate(() => sessionStorage.getItem('web_ide_pending_html')), null);
            await context.close();
        });
        await check('a stale recovery confirmation cannot reset newer files and external clears are detected', async () => {
            const { context, page } = await setup(false, false, false);
            const recovery = await context.newPage();
            await recovery.goto(base + '/webpage-ide/recovery.html');
            await recovery.click('#reset-drafts');
            await page.evaluate(() => models.js.setValue('keep'));
            await page.waitForFunction(() => localStorage.getItem('web_ide_js') === 'keep');
            await recovery.click('#reset-confirm');
            await recovery.waitForFunction(() => document.querySelector('#recovery-status').textContent.includes('中止'));
            assert.equal(await recovery.inputValue('#saved-js'), 'keep');
            await recovery.click('#reset-drafts');
            await recovery.click('#reset-confirm');
            await page.waitForSelector('#draft-conflict:not([hidden])');
            await page.evaluate(() => models.js.setValue('unsaved after reset'));
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_js')), null);
            assert.equal(await page.evaluate(() => sessionStorage.getItem('web_ide_pending_js')), 'unsaved after reset');
            await context.close();
        });

        await check('reset requires confirmation and keeps preview stopped and unrelated storage intact', async () => {
            const { context, page } = await setup(false, false, false);
            await page.evaluate(() => { localStorage.setItem('unrelated', 'keep'); models.html.setValue('edited'); });
            await page.locator('#reset-drafts').click(); await page.locator('#reset-cancel').click();
            assert.equal(await page.evaluate(() => models.html.getValue()), 'edited');
            await page.locator('#reset-drafts').click(); await page.locator('#reset-confirm').click();
            await page.locator('#reset-dialog').waitFor({ state: 'hidden' });
            assert.equal(await page.evaluate(() => models.html.getValue() === IdeFiles.defaults.html), true);
            assert.equal(await page.evaluate(() => localStorage.getItem('unrelated')), 'keep');
            assert.equal(await page.locator('#preview').isVisible(), false);
            await page.reload(); await page.waitForFunction(() => typeof editor !== 'undefined' && editor);
            assert.equal(await page.evaluate(() => models.html.getValue() === IdeFiles.defaults.html), true);
            await context.close();
        });
        await check('recovery resets only the shared draft and keeps the tab backup available', async () => {
            const { context, page } = await setup(false, false, false);
            await page.evaluate(() => {
                localStorage.setItem('web_ide_html', 'shared');
                sessionStorage.setItem('web_ide_pending_html', 'private');
                sessionStorage.setItem('web_ide_pending_css', '');
            });
            await page.goto(base + '/webpage-ide/recovery.html');
            assert.equal(await page.inputValue('#saved-html'), 'shared');
            assert.match(await page.innerText('#tab-backup'), /index\.html、style\.css/);
            const event = page.waitForEvent('download');
            await page.click('#save-pending');
            const files = unzipSync(new Uint8Array(await readFile(await (await event).path())));
            assert.equal(strFromU8(files['index.html']), 'private');
            assert.equal(strFromU8(files['style.css']), '');
            assert.deepEqual(Object.keys(files).sort(), ['index.html', 'style.css']);
            await page.click('#reset-drafts');
            assert.match(await page.innerText('#reset-dialog'), /退避版/);
            await page.click('#reset-confirm');
            await page.locator('#reset-dialog').waitFor({state:'hidden'});
            assert.match(await page.innerText('#recovery-status'), /退避版/);
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_html')), null);
            await page.click('a[href="./"]');
            await page.waitForSelector('#run-preview:enabled');
            assert.equal(await page.evaluate(() => models.html.getValue()), 'private');
            assert.equal(await page.evaluate(() => models.css.getValue()), '');
            assert.equal(await page.locator('#preview').isVisible(), false);
            await context.close();
        });

        await check('recovery works without Monaco, exports inert drafts and resets only IDE keys', async () => {
            const { context, page } = await setup(false, true);
            await page.evaluate(() => {
                localStorage.setItem('web_ide_html', '<script>while(true){}</script>');
                localStorage.setItem('web_ide_css', '/* 日本語 */'); localStorage.setItem('web_ide_js', 'while (true) {}');
                localStorage.setItem('oz-theme', 'dark');
            });
            await page.goto(base + '/webpage-ide/recovery.html');
            assert.equal(await page.locator('iframe').count(), 0);
            assert.equal(await page.locator('#saved-html').inputValue(), '<script>while(true){}</script>');
            const event = page.waitForEvent('download'); await page.locator('#save-all').click();
            const files = unzipSync(new Uint8Array(await readFile(await (await event).path())));
            assert.equal(strFromU8(files['script.js']), 'while (true) {}');
            assert.equal(strFromU8(files['style.css']), '/* 日本語 */');
            await page.locator('#reset-drafts').click(); await page.locator('#reset-confirm').click();
            await page.waitForFunction(() => localStorage.getItem('web_ide_html') === null);
            assert.equal(await page.evaluate(() => localStorage.getItem('web_ide_html')), null);
            assert.equal(await page.evaluate(() => localStorage.getItem('oz-theme')), 'dark');
            await context.close();
        });
        console.log(`${passed} browser regression checks passed`);
    } finally {
        await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
