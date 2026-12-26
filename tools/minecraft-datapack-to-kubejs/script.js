'use strict';
const converter = RecipeConverter;
const fileInput = document.getElementById('file-input');
const folderInput = document.getElementById('folder-input');
const dropZone = document.getElementById('drop-zone');
const fileList = document.getElementById('file-list');
const status = document.getElementById('status');
const merged = document.getElementById('merged-output');
const copyAll = document.getElementById('copy-all');
const downloadAll = document.getElementById('download-all');
const convertButton = document.getElementById('convert-btn');
const exportStatus = document.getElementById('export-status');
let sources = [];
let cards = [];
let generation = 0;
let current = null;
let pasteActive = false;

function message(text, error = false) { status.textContent = text; status.classList.toggle('ui-error', error); }
function invalidate(notify = true) {
    current = null;
    merged.value = '';
    copyAll.disabled = downloadAll.disabled = true;
    exportStatus.textContent = '';
    document.getElementById('result-count').textContent = '未変換';
    for (const card of cards) { card.code.value = ''; card.download.disabled = true; card.result.textContent = ''; }
    if (notify && sources.length) message('入力IDまたは設定を変更しました。「変換する」で再生成してください。');
}
function save(filename, content) {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/javascript;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function drawSources() {
    fileList.replaceChildren();
    cards = [];
    document.getElementById('source-count').textContent = sources.length + 'ファイル';
    convertButton.disabled = !sources.length;
    sources.forEach((source, index) => {
        const card = document.createElement('article');
        card.className = 'ui-panel file-card';
        const title = document.createElement('h3');
        title.textContent = source.name;
        const label = document.createElement('label');
        label.htmlFor = 'source-id-' + index;
        label.textContent = '元のレシピID（置換時は必須）';
        const id = document.createElement('input');
        id.type = 'text';
        id.id = label.htmlFor;
        id.className = 'source-id';
        id.placeholder = 'example:crafting/recipe';
        id.value = source.id;
        id.maxLength = 500;
        id.spellcheck = false;
        id.addEventListener('input', () => { source.id = id.value.trim(); invalidate(); });
        const result = document.createElement('p');
        result.className = 'ui-status file-result';
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = '個別のコードと保存';
        const code = document.createElement('textarea');
        code.className = 'file-code';
        code.readOnly = true;
        code.spellcheck = false;
        code.setAttribute('aria-label', source.name + 'の変換結果');
        const download = document.createElement('button');
        download.type = 'button';
        download.className = 'ui-button';
        download.textContent = '個別に保存';
        download.disabled = true;
        download.addEventListener('click', () => {
            const converted = current?.results[index];
            if (converted?.ok) save(converted.filename, converted.code);
        });
        details.append(summary, code, download);
        card.append(title, label, id, result, details);
        fileList.append(card);
        cards.push({ result, code, download });
    });
}
function convert() {
    invalidate(false);
    if (!sources.length) { message('JSONを読み込んでください。', true); return; }
    try {
        current = converter.convertBatch(sources, {
            format: document.getElementById('format').value,
            api: document.getElementById('api').value,
            namespace: document.getElementById('namespace').value.trim(),
            replace: document.getElementById('replace').checked,
        });
        current.results.forEach((result, index) => {
            const card = cards[index];
            card.result.classList.toggle('ui-error', !result.ok);
            card.result.textContent = result.ok ? `${result.kind} · ${result.id}${result.notes.length ? '\n' + result.notes.join('\n') : ''}` : result.error;
            card.code.value = result.ok ? result.code : '';
            card.download.disabled = !result.ok;
        });
        merged.value = current.code;
        copyAll.disabled = downloadAll.disabled = !current.successful;
        document.getElementById('result-count').textContent = `成功 ${current.successful} / エラー ${current.failed}`;
        message(`${current.successful}件を変換しました。${current.failed ? `${current.failed}件はエラーのため保存対象に含めません。各ファイルの結果を確認してください。` : '個別またはまとめて保存できます。'}`, current.failed > 0);
    } catch (error) { current = null; message(error.message, true); }
}
function loadSources(next, fromPaste = false) {
    pasteActive = fromPaste;
    sources = next;
    drawSources();
    convert();
}
async function readFiles(files, folder = false) {
    const job = ++generation;
    invalidate(false);
    let selected = Array.from(files);
    if (folder) selected = selected.filter(file => converter.inferId(file.webkitRelativePath));
    else selected = selected.filter(file => /\.json$/i.test(file.name));
    if (!selected.length) { message(folder ? 'data/<namespace>/recipe(s)/ 内のJSONがあるフォルダーを選んでください。' : '.jsonファイルを選んでください。', true); return; }
    if (selected.length > converter.limits.files) { message('読み込めるのは200ファイルまでです。', true); return; }
    if (selected.reduce((sum, file) => sum + file.size, 0) > converter.limits.totalBytes) { message('ファイルの合計は10 MiB以内にしてください。', true); return; }
    sources = [];
    drawSources();
    invalidate(false);
    message('ファイルを読み込んでいます…');
    const loaded = [];
    for (const file of selected) {
        const name = file.webkitRelativePath || file.name;
        const source = { name, id: converter.inferId(name), text: null };
        if (file.size > converter.limits.fileBytes) source.error = 'JSONは1ファイル1 MiB以内にしてください。';
        else {
            try { source.text = await file.text(); }
            catch (_) { source.error = 'ファイルを読み込めませんでした。'; }
        }
        if (job !== generation) return;
        loaded.push(source);
    }
    loadSources(loaded);
}
fileInput.addEventListener('change', () => { readFiles(fileInput.files).catch(() => message('ファイルを読み込めませんでした。', true)); fileInput.value = ''; });
folderInput.addEventListener('change', () => { readFiles(folderInput.files, true).catch(() => message('フォルダーを読み込めませんでした。', true)); folderInput.value = ''; });
for (const event of ['dragenter', 'dragover', 'dragleave', 'drop']) dropZone.addEventListener(event, e => {
    e.preventDefault();
    dropZone.classList.toggle('dragover', event === 'dragenter' || event === 'dragover');
    if (event === 'drop') readFiles(e.dataTransfer.files).catch(() => message('ファイルを読み込めませんでした。', true));
});
document.getElementById('paste-btn').addEventListener('click', () => {
    generation++;
    loadSources([{ name: document.getElementById('paste-name').value || 'recipe.json', text: document.getElementById('paste-json').value, id: pasteActive && sources.length === 1 ? sources[0].id : '' }], true);
});
for (const id of ['paste-name', 'paste-json']) document.getElementById(id).addEventListener('input', () => {
    if (!pasteActive || sources.length !== 1) return;
    sources[0].name = document.getElementById('paste-name').value || 'recipe.json';
    sources[0].text = document.getElementById('paste-json').value;
    fileList.querySelector('h3').textContent = sources[0].name;
    invalidate();
});
document.getElementById('sample-btn').addEventListener('click', () => {
    document.getElementById('paste-json').value = JSON.stringify({ type: 'minecraft:crafting_shaped', pattern: [' P ', ' P '], key: { P: { tag: 'minecraft:planks' } }, result: { item: 'minecraft:stick', count: 4 } }, null, 2);
    document.getElementById('paste-json').dispatchEvent(new Event('input'));
});
for (const id of ['format', 'api', 'namespace', 'replace']) document.getElementById(id).addEventListener(id === 'namespace' ? 'input' : 'change', () => invalidate());
convertButton.addEventListener('click', convert);
document.getElementById('clear-btn').addEventListener('click', () => {
    generation++;
    pasteActive = false;
    sources = [];
    drawSources();
    invalidate(false);
    document.getElementById('paste-json').value = '';
    fileInput.value = folderInput.value = '';
    message('入力と結果をクリアしました。');
});
downloadAll.addEventListener('click', () => { if (current?.code) save('recipes.js', current.code); });
copyAll.addEventListener('click', async () => {
    if (!current?.code) return;
    try { await OzUI.copyText(current.code); exportStatus.textContent = 'コピーしました。'; }
    catch (_) { merged.focus(); merged.select(); exportStatus.textContent = 'コピーできませんでした。選択されたコードを手動でコピーしてください。'; }
});
