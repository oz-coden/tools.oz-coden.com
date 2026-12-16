'use strict';
const button = document.getElementById('generate-btn');
const output = document.getElementById('output-area');
const pattern = document.getElementById('regex-pattern');
const flags = document.getElementById('regex-flags');
let active;

function cancel() {
    if (active) {
        clearTimeout(active.timer);
        active.worker.terminate();
        active = null;
    }
    output.classList.remove('ui-error');
    output.textContent = '';
}
function generate() {
    cancel();
    if (!pattern.value) { output.textContent = 'パターンを入力してください。'; return; }
    output.textContent = '生成中…';
    let job;
    function finish(message, error = false) {
        if (job && job !== active) return;
        cancel();
        output.classList.toggle('ui-error', error);
        output.textContent = message;
    }
    try {
        job = { worker: new Worker('generator-worker.js') };
        active = job;
        job.worker.onmessage = ({ data }) => {
            if (data.error) finish('エラー: ' + data.error, true);
            else finish(data.results.map((text, i) => `候補 ${i + 1}: ${JSON.stringify(text)}`).join('\n'));
        };
        job.worker.onerror = () => finish('生成処理を読み込めませんでした。HTTPサーバーで開いているか確認してください。', true);
        job.timer = setTimeout(() => finish('処理に時間がかかりすぎました。短い正規表現で試してください。', true), 1500);
        job.worker.postMessage({ pattern: pattern.value, flags: flags.value });
    } catch (_) { finish('生成処理を開始できませんでした。', true); }
}
for (const field of [pattern, flags]) {
    field.addEventListener('input', cancel);
    field.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) generate();
    });
}
button.addEventListener('click', generate);
generate();
