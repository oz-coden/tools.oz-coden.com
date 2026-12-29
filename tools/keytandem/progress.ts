import { translationProgress, type DisplayRow, type Side } from './state';

export function showProgress(
    rows: DisplayRow[],
    visible: boolean,
    editing: boolean,
    filter: HTMLSelectElement,
    select: (key: string) => void,
) {
    const panel = document.getElementById('progress')!;
    const counts = translationProgress(rows.map((r) => r.status));
    panel.replaceChildren();
    panel.hidden = !visible || !counts.total;
    if (panel.hidden) return;
    const summary = document.createElement('strong');
    summary.textContent = '翻訳進捗 ' + ((100 * counts.translated) / counts.total).toFixed(1) + '%';
    const meter = document.createElement('progress');
    meter.setAttribute('aria-label', '翻訳進捗');
    meter.max = counts.total;
    meter.value = counts.translated;
    panel.append(summary, meter);
    for (const [key, name] of [
        ['translated', '翻訳済み'],
        ['untranslated', '未翻訳'],
        ['review', '要確認'],
    ] as const) {
        const btn = document.createElement('button');
        btn.className = 'ui-button ui-button-quiet';
        btn.disabled = editing;
        const value = 'progress-' + key;
        btn.setAttribute('aria-pressed', String(filter.value === value));
        btn.textContent =
            name + ' ' + counts[key] + '（' + ((100 * counts[key]) / counts.total).toFixed(1) + '%）';
        btn.onclick = () => select(filter.value === value ? 'all' : value);
        panel.append(btn);
    }
}

// Choose by stable structural path before re-alignment moves a newly added key.
export function nextPending(rows: DisplayRow[], current: string[], side: Side) {
    const index = rows.findIndex((row) => row.path === current);
    for (let step = 1; step < rows.length; step++) {
        const row = rows[(index + step) % rows.length];
        const target = side ? row.right : row.left;
        if (row.status === 'untranslated' && (target === undefined || typeof target === 'string'))
            return row.path;
    }
}
