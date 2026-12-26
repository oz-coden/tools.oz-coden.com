'use strict';
let editor;
let monacoApi;
const models = {};
const languages = { html: 'html', css: 'css', js: 'javascript' };
const viewStates = {};
let currentFileType = 'html';
let previewTimer;
let resetting = false;
const initialDrafts = IdeFiles.read();
let storageReadable = initialDrafts.readable;
const unsavedFiles = new Set();
const automatic = document.getElementById('auto-preview');
const frame = document.getElementById('preview');
const paused = document.getElementById('preview-paused');
const previewStatus = document.getElementById('preview-status');
const workspace = document.getElementById('workspace');
const stopButton = document.getElementById('stop-preview');
const runState = document.getElementById('run-state');
const position = document.getElementById('file-position');
const moreActions = document.getElementById('more-actions');
moreActions.addEventListener('click', () => {
    moreActions.setAttribute('aria-expanded', String(moreActions.getAttribute('aria-expanded') !== 'true'));
});
const resetDialog = document.getElementById('reset-dialog');

function codes() {
    return Object.fromEntries(Object.keys(IdeFiles.names).map(type => [type, models[type]?.getValue() ?? initialDrafts.codes[type]]));
}
function showSaveStatus() {
    document.getElementById('saveStatus').textContent = unsavedFiles.size
        ? '自動保存できません。未保存のコードをダウンロードしてください。'
        : storageReadable ? '自動保存済: ' + new Date().toLocaleTimeString()
        : '以前の保存内容を読み込めませんでした。必要なコードをダウンロードしてください。';
}
function saveCode(type) {
    try { localStorage.setItem('web_ide_' + type, models[type].getValue()); unsavedFiles.delete(type); }
    catch (_) { unsavedFiles.add(type); }
    showSaveStatus();
}
// A fresh sandbox gets one snapshot over its own private port, never via a URL.
let pendingRun = null;
window.addEventListener('message', event => {
    if (!pendingRun || event.source !== frame.contentWindow || event.origin !== 'null' ||
        event.data !== pendingRun.id || !event.ports[0]) return;
    event.ports[0].postMessage(pendingRun.source);
    event.ports[0].close();
    pendingRun = null;
});
function stopPreview() {
    clearTimeout(previewTimer);
    automatic.checked = false;
    pendingRun = null;
    frame.removeAttribute('src');
    frame.hidden = true;
    paused.hidden = false;
    stopButton.disabled = true;
    runState.textContent = '停止中';
    previewStatus.textContent = 'プレビューは停止中です。保存済みコードも起動時には実行しません。';
}
function updatePreview() {
    clearTimeout(previewTimer);
    if (!editor) return;
    const id = crypto.randomUUID();
    pendingRun = { id, source: codes() };
    frame.src = 'runner.html?run=' + id;
    frame.hidden = false;
    paused.hidden = true;
    stopButton.disabled = false;
    runState.textContent = '実行中';
    previewStatus.textContent = automatic.checked ? '編集後にプレビューを自動実行します。' : '現在のコードを実行しました。編集後は再実行してください。';
}
function onCodeChanged(type) {
    if (resetting) return;
    saveCode(type);
    clearTimeout(previewTimer);
    if (automatic.checked) previewTimer = setTimeout(updatePreview, 250);
}
function theme() { return document.documentElement.dataset.theme === 'dark' ? 'vs-dark' : 'oz-light'; }
window.addEventListener('themeChanged', () => { if (monacoApi) monacoApi.editor.setTheme(theme()); });
function editorLoadFailed() {
    document.getElementById('saveStatus').textContent = 'エディタを読み込めません。保存内容はZIP保存・復旧ページから回収できます。通信環境も確認してください。';
}
// Keep all drafts immediately available for preview and export. A language model
// activates Monaco's language service, so enable it only on the first visit.
function activateLanguage(type) {
    if (models[type].getLanguageId() !== languages[type]) {
        monacoApi.editor.setModelLanguage(models[type], languages[type]);
    }
}
// Monaco appends an English accessibility hint during construction. Apply
// the localized name after creation and before focusing a newly selected file.
function labelEditor(type) {
    editor.updateOptions({ ariaLabel: IdeFiles.names[type] + ' のコード編集欄' });
}
const editorReady = import(document.getElementById('editor-core').href);
editorReady.then(monaco => {
    monacoApi = monaco;
    monaco.editor.defineTheme('oz-light', {
        base: 'vs', inherit: true,
        rules: [
            { token: 'delimiter.html', foreground: '595959' },
            { token: 'metatag.html', foreground: '595959' },
            { token: 'metatag.content.html', foreground: 'A31515' },
            { token: 'attribute.name.html', foreground: 'A31515' }
        ], colors: {}
    });
    for (const type of Object.keys(languages)) {
        models[type] = monaco.editor.createModel(initialDrafts.codes[type], 'plaintext');
        models[type].onDidChangeContent(() => onCodeChanged(type));
    }
    activateLanguage(currentFileType);
    editor = monaco.editor.create(document.getElementById('editor-container'), {
        model: models.html, theme: theme(), automaticLayout: true, minimap: { enabled: false },
        fontSize: 14, lineHeight: 22, lineNumbersMinChars: 3, padding: { top: 12 },
        scrollBeyondLastLine: false, wordWrap: 'on'
    });
    labelEditor(currentFileType);
    function showPosition() {
        const cursor = editor.getPosition();
        if (cursor) position.textContent = cursor.lineNumber + ' 行 ' + cursor.column + ' 列';
    }
    editor.onDidChangeCursorPosition(showPosition);
    showPosition();
    document.getElementById('run-preview').disabled = false;
    automatic.disabled = false;
    document.getElementById('reset-drafts').disabled = false;
    document.getElementById('saveStatus').textContent = storageReadable ? '編集内容はこのブラウザに自動保存されます' : '保存内容を読み込めません。コードをダウンロードしてください。';
    // Restored drafts remain inert until an explicit run, including after a looping preview.
}, editorLoadFailed);
window.switchFile = function (type) {
    if (!editor || !Object.hasOwn(models, type) || type === currentFileType) return;
    viewStates[currentFileType] = editor.saveViewState();
    document.getElementById('tab-' + currentFileType).classList.remove('active');
    document.querySelector('#tab-' + currentFileType + ' .file-select').setAttribute('aria-pressed', 'false');
    document.getElementById('tab-' + type).classList.add('active');
    document.querySelector('#tab-' + type + ' .file-select').setAttribute('aria-pressed', 'true');
    activateLanguage(type);
    editor.setModel(models[type]);
    labelEditor(type);
    if (viewStates[type]) editor.restoreViewState(viewStates[type]);
    currentFileType = type;
    editor.focus();
};
window.downloadFile = function (event, type) { event.stopPropagation(); IdeFiles.save(type, codes()); };
for (const type of Object.keys(IdeFiles.names)) {
    const tab = document.getElementById('tab-' + type);
    tab.querySelector('.file-select').addEventListener('click', () => switchFile(type));
    tab.querySelector('.download-btn').addEventListener('click', event => downloadFile(event, type));
}
document.getElementById('save-all').addEventListener('click', () => {
    try { IdeFiles.saveAll(codes()); }
    catch (_) { document.getElementById('saveStatus').textContent = 'ZIPを保存できませんでした。各ファイルを個別に保存してください。'; }
});
document.getElementById('run-preview').addEventListener('click', () => {
    updatePreview();
    if (matchMedia('(max-width: 760px)').matches) {
        document.querySelector('button[data-view="preview"]').click();
        document.querySelector('.document-bar').scrollIntoView({ block: 'start' });
    } else if (workspace.dataset.view === 'editor') {
        document.querySelector('button[data-view="split"]').click();
    }
});
stopButton.addEventListener('click', stopPreview);
automatic.addEventListener('change', () => {
    clearTimeout(previewTimer);
    if (automatic.checked) updatePreview();
    else previewStatus.textContent = '自動実行を解除しました。編集後は再実行してください。';
});
document.getElementById('reset-drafts').addEventListener('click', () => resetDialog.showModal());
document.getElementById('reset-cancel').addEventListener('click', () => resetDialog.close());
document.getElementById('reset-confirm').addEventListener('click', () => {
    stopPreview();
    IdeFiles.clear();
    resetting = true;
    for (const type of Object.keys(models)) { models[type].setValue(IdeFiles.defaults[type]); delete viewStates[type]; }
    resetting = false;
    for (const type of Object.keys(models)) saveCode(type);
    resetDialog.close();
    document.getElementById('run-preview').focus();
});
