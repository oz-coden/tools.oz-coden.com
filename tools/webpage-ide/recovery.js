'use strict';
let snapshot = IdeDrafts.snapshot();
const dialog = document.getElementById('reset-dialog');
const status = document.getElementById('recovery-status');
// The shared snapshot is the only reset target. Tab backups can include
// empty files and must stay recoverable even if Monaco cannot load.
let pending;
function showBackup() {
    const panel = document.getElementById('tab-backup');
    const note = document.getElementById('backup-status');
    const save = document.getElementById('save-pending');
    try {
        pending = IdeDrafts.pendingFiles();
        const files = Object.keys(pending).map(type => IdeFiles.names[type]);
        panel.hidden = !files.length;
        save.hidden = !files.length;
        note.textContent = 'このタブの退避版（' + files.join('、') + '）は共有の保存版と別に残っています。';
    } catch {
        pending = null;
        panel.hidden = false;
        save.hidden = true;
        note.textContent = 'このタブの退避版を確認できません。ブラウザの保存設定を確認してください。';
    }
}
document.getElementById('save-pending').addEventListener('click', () => {
    try { IdeFiles.saveAll(pending, 'webpage-tab-backup.zip'); }
    catch { status.textContent = '退避版をZIP保存できませんでした。タブを閉じずにエディタから回収してください。'; }
});
window.addEventListener('pageshow', showBackup);
function render() {
    showBackup();
    for (const type of Object.keys(IdeFiles.names)) document.getElementById('saved-' + type).value = snapshot.codes[type];
    status.textContent = snapshot.readable ? '保存コードを表示しています。このページではコードを実行しません。' : '保存領域を読み込めません。表示は初期コードです。ブラウザの保存設定を確認してください。';
}
for (const type of Object.keys(IdeFiles.names)) document.getElementById('save-' + type).addEventListener('click', () => IdeFiles.save(type, snapshot.codes));
document.getElementById('save-all').addEventListener('click', () => {
    try { IdeFiles.saveAll(snapshot.codes); }
    catch (_) { status.textContent = 'ZIPを保存できませんでした。各ファイルを個別に保存してください。'; }
});
document.getElementById('reset-drafts').addEventListener('click', () => dialog.showModal());
document.getElementById('reset-cancel').addEventListener('click', () => dialog.close());
document.getElementById('reset-confirm').addEventListener('click', async () => {
    const button = document.getElementById('reset-confirm');
    button.disabled = true;
    try {
        const cleared = await IdeDrafts.clear(snapshot.saved);
        snapshot = IdeDrafts.snapshot();
        render();
        const next = !pending ? 'このタブの退避版は確認できません。'
            : Object.keys(pending).length ? 'エディタではこのタブの退避版を復元します。'
            : 'このタブでは次に初期コードを表示します。';
        status.textContent = cleared
            ? '共有の保存版を初期化しました。' + next
            : '別タブで保存内容が変わったため初期化を中止しました。最新の内容を確認してください。';
    } catch {
        snapshot = IdeDrafts.snapshot();
        render();
        status.textContent = '保存内容を初期化できませんでした。ブラウザの保存設定を確認してください。';
    } finally { button.disabled = false; dialog.close(); }
});
render();
