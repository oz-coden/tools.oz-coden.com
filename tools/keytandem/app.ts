import {
    Doc,
    History,
    sides,
    rowsFor,
    allRules,
    labels,
    levels,
    levelNames,
    presets,
    printable,
    typed,
    pathText,
    align,
    extensions,
    type Side,
    type Pair,
    type Row,
    type Format,
    type Level,
    type Rule,
} from './state';
import { convert } from '../../vendor/keytandem.mjs';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
}
function button(label: string, action: () => void, cls = 'ui-button') {
    const b = el('button', cls, label);
    b.type = 'button';
    b.onclick = action;
    return b;
}
const query = $<HTMLInputElement>('query-key'),
    filter = $<HTMLSelectElement>('filter'),
    preset = $<HTMLSelectElement>('preset');
const message = $('message'),
    list = $('rows'),
    settings = $<HTMLDialogElement>('rules'),
    save = $<HTMLDialogElement>('export');
const fmt = $<HTMLSelectElement>('format');
const sample = (): Pair => [
    new Doc(
        'en_us.yml',
        'data:\n  mode: Normal\n  start: Start\n  stop: Stop\nmessages:\n  welcome: "Welcome, {player}!"\n  saved: "Settings saved"\n',
    ),
    new Doc(
        'ja_jp.yml',
        'data:\n  start: 開始\n  mode: 通常\n  reload: 再読み込み\nmessages:\n  welcome: ようこそ！\n  saved: 設定を保存しました\n',
    ),
];
let pair = sample(),
    example = true,
    ref: Side = 0,
    history = new History();
let rules: Record<Rule, Level> = { ...presets.translation };
let page = 0,
    editing = false,
    reading = false;
const limit = 60;
let rows = rowsFor(pair, rules, ref);

const dirty = () => editing || pair.some((d) => d?.dirty);
const confirmLoss = () => !dirty() || confirm('保存していない変更を破棄しますか？');
const error = (e: unknown) => (e instanceof Error ? e.message : '処理に失敗しました。');
function refresh(reset = false) {
    editing = false;
    message.textContent = '';
    if (reset) {
        page = 0;
        filter.value = 'all';
        query.value = '';
    }
    rows = rowsFor(pair, rules, ref);
    files();
    render();
}
function reset() {
    if (!confirmLoss()) return;
    example = pair.every((d) => !d);
    pair = example ? sample() : [null, null];
    ref = 0;
    history = new History();
    refresh(true);
}
async function load(files: File[], side: Side) {
    if (!files.length || reading) return;
    if (files.length > 2) {
        message.textContent = '同時に開けるファイルは2件までです。';
        return;
    }
    if (editing) {
        message.textContent = '編集中の値を確定またはキャンセルしてください。';
        return;
    }
    reading = true;
    $('message').textContent = '読み込み中…';
    const panel = document.querySelector<HTMLElement>('.kt')!;
    panel.inert = true;
    try {
        const next = await Promise.all(
            files.map(async (file) => {
                const bytes = await file.arrayBuffer();
                return new Doc(
                    file.name,
                    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
                );
            }),
        );
        message.textContent = '';
        const replaceBoth = example || next.length === 2;
        if (
            replaceBoth
                ? !confirmLoss()
                : pair[side]?.dirty && !confirm('このファイルの未保存の変更を破棄しますか？')
        )
            return;
        if (next.length === 2) {
            pair = [next[0], next[1]];
            ref = 0;
        } else {
            if (example) pair = [null, null];
            pair[side] = next[0];
            if (!pair[ref]) ref = side;
        }
        example = false;
        history = new History();
        refresh(true);
    } catch (e) {
        message.textContent = '読み込めませんでした。' + error(e);
    } finally {
        reading = false;
        panel.inert = false;
    }
}
function files() {
    $('files').replaceChildren();
    $('names').replaceChildren();
    $('example').hidden = !example;
    $('reset').textContent = pair.some(Boolean) ? 'クリア' : 'サンプルを表示';
    for (const s of sides) {
        const doc = pair[s],
            side = s === 0 ? '左' : '右';
        const slot = el('div', 'slot');
        const picker = el('input');
        picker.type = 'file';
        picker.multiple = true;
        picker.hidden = true;
        picker.accept = '.json,.yaml,.yml,.toml,.properties';
        picker.setAttribute('aria-label', side + 'のファイル');
        picker.onchange = () => {
            const files = Array.from(picker.files ?? []);
            picker.value = '';
            void load(files, s);
        };
        slot.ondragover = (e) => {
            e.preventDefault();
            slot.classList.add('hover');
        };
        slot.ondragleave = () => slot.classList.remove('hover');
        slot.ondrop = (e) => {
            e.preventDefault();
            slot.classList.remove('hover');
            void load(Array.from(e.dataTransfer?.files ?? []), s);
        };
        const name = el('div', 'filename', doc?.name ?? side + 'のファイルを選択');
        name.append(
            el(
                'small',
                '',
                doc ? doc.format.toUpperCase() + (doc.dirty ? ' · 未保存' : '') : 'ここにドロップ',
            ),
        );
        const open = button('開く', () => picker.click()),
            download = button('保存', () => doc && showExport(doc), 'ui-button ui-button-primary');
        open.setAttribute('aria-label', side + 'のファイルを開く');
        download.setAttribute('aria-label', side + 'の保存・変換');
        open.disabled = editing;
        download.disabled = !doc || editing;
        slot.append(name, picker, open, download);
        $('files').append(slot);
        const title = el('span', '', doc?.name ?? '未選択');
        const base = button(
            ref === s ? '基準' : '基準にする',
            () => {
                ref = s;
                page = 0;
                refresh();
            },
            '',
        );
        base.disabled = ref === s || !doc || editing;
        if (doc) title.append(base);
        $('names').append(title);
    }
    $<HTMLButtonElement>('undo').disabled = editing || !history.past.length;
    $<HTMLButtonElement>('redo').disabled = editing || !history.future.length;
    for (const control of [query, filter, preset, $<HTMLButtonElement>('settings')])
        control.disabled = editing;
}

function editor(cell: HTMLElement, row: Row, s: Side) {
    if (editing || reading) return;
    const doc = pair[s]!;
    const prev = s ? row.right : row.left;
    const model = prev === undefined ? (s ? row.left : row.right) : prev;
    const type = doc.format === 'properties' ? 'string' : model === null ? 'null' : typeof model;
    const field = type === 'boolean' ? el('select') : el('textarea');
    if (field instanceof HTMLSelectElement) {
        field.add(new Option('true', 'true'));
        field.add(new Option('false', 'false'));
    } else field.rows = 2;
    field.value =
        typeof prev === 'string' ? prev : prev === undefined && type === 'string' ? '' : printable(model);
    field.disabled = type === 'null';
    field.setAttribute('aria-label', pathText(row.path) + ' の値');
    const controls = el('div', 'line');
    const problem = el('div', 'problem');
    problem.setAttribute('role', 'alert');
    editing = true;
    files();
    function done() {
        refresh();
        const entry = Array.from(list.children).find(
            (n) => (n as HTMLElement).dataset.path === JSON.stringify(row.path),
        );
        const focus = entry?.querySelectorAll<HTMLElement>('.cell')[s] ?? query;
        focus.focus({ preventScroll: true });
    }
    function apply() {
        try {
            const raw =
                type === 'string' && typeof prev === 'string' && prev.replace(/\r\n?/g, '\n') === field.value
                    ? prev
                    : field.value;
            history.edit(doc, row.path, typed(raw, type));
            done();
        } catch (e) {
            problem.textContent = error(e);
        }
    }
    controls.append(button('確定', apply, 'ui-button ui-button-primary'), button('キャンセル', done));
    const box = el('div', 'edit');
    box.onkeydown = (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            done();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            apply();
        }
    };
    box.append(field, controls, problem);
    cell.replaceWith(box);
    if (field.disabled) controls.querySelector('button')?.focus();
    else field.focus();
}
function cell(row: Row, s: Side) {
    const val = s ? row.right : row.left,
        source = s ? row.left : row.right;
    if (!pair[s]) return el('div', 'cell', '—');
    const model = val === undefined ? source : val;
    if (Array.isArray(model) || model instanceof Map)
        return el('div', 'cell', val === undefined ? '未登録' : printable(val));
    const text =
        val === undefined
            ? '＋ 追加'
            : val === ''
              ? '（空文字）'
              : typeof val === 'string'
                ? val
                : printable(val);
    const b = button(text, () => editor(b, row, s), 'cell' + (val === undefined ? ' missing' : ''));
    b.setAttribute(
        'aria-label',
        pathText(row.path) + (s ? ' 右' : ' 左') + (val === undefined ? ' 追加' : ' 編集'),
    );
    if (val !== undefined && typeof val !== 'string')
        b.append(el('small', '', val === null ? 'null' : typeof val));
    return b;
}
function render() {
    list.replaceChildren();
    const term = query.value.toLowerCase();
    const selected = rows.filter(
        (r) =>
            r.name.toLowerCase().includes(term) &&
            (filter.value === 'all' ||
                (filter.value === 'issues'
                    ? r.findings.some((d) => d.level !== 'info')
                    : r.filters.includes(filter.value))),
    );
    const total = Math.max(1, Math.ceil(selected.length / limit));
    page = Math.min(page, total - 1);
    const summary = $('summary');
    summary.replaceChildren(el('strong', '', selected.length + ' / ' + rows.length + ' キー'));
    for (const level of ['error', 'warn', 'info'] as const) {
        const count = rows.reduce((n, r) => n + r.findings.filter((d) => d.level === level).length, 0);
        summary.append(el('span', 'label ' + level, levelNames[level] + ' ' + count));
    }
    for (const row of selected.slice(page * limit, (page + 1) * limit)) {
        const block = el('div', 'entry'),
            head = el('div', 'line'),
            values = el('div', 'pair');
        block.dataset.path = JSON.stringify(row.path);
        head.append(el('code', '', row.name));
        for (const d of row.findings)
            head.append(
                el('span', 'label ' + d.level, d.rule === 'unchecked' ? '変数の検査対象外' : labels[d.rule]),
            );
        values.append(cell(row, 0), cell(row, 1));
        block.append(head, values);
        list.append(block);
    }
    if (!selected.length)
        list.append(
            el(
                'p',
                'ui-note',
                pair.some(Boolean)
                    ? '条件に合うキーはありません。'
                    : 'ファイルを選択するか、サンプルを表示してください。',
            ),
        );
    $('pages').replaceChildren();
    if (total > 1) {
        const go = (offset: number) => {
            if (!editing) {
                page += offset;
                render();
                $('names').scrollIntoView();
            }
        };
        const prev = button('前へ', () => go(-1)),
            next = button('次へ', () => go(1));
        prev.disabled = page === 0;
        next.disabled = page === total - 1;
        $('pages').append(prev, el('span', '', page + 1 + ' / ' + total), next);
    }
}
function ruleFields() {
    $('rule-fields').replaceChildren();
    for (const id of allRules) {
        const label = el('label', '', labels[id]),
            select = el('select');
        for (const level of levels as Level[]) select.add(new Option(levelNames[level], level));
        select.value = rules[id];
        label.classList.toggle('modified', rules[id] !== presets[preset.value][id]);
        select.onchange = () => {
            rules[id] = select.value as Level;
            label.classList.toggle('modified', rules[id] !== presets[preset.value][id]);
            refresh();
        };
        label.append(select);
        $('rule-fields').append(label);
    }
}

function showExport(doc: Doc) {
    const destination = $<HTMLButtonElement>('download');
    const changes = $<HTMLDetailsElement>('changes');
    const diff = changes.querySelector('div')!;
    changes.open = false;
    diff.replaceChildren();
    const original = new Doc(doc.name, doc.initial);
    const changed = (align(original.data, doc.data) as Row[]).filter(
        (row) => printable(row.left) !== printable(row.right),
    );
    changes.hidden = !changed.length;
    changes.querySelector('summary')!.textContent = '読込時からの変更 ' + changed.length + ' 件';
    for (const row of changed) {
        const p = el('p');
        p.append(
            el('b', '', pathText(row.path)),
            el('br'),
            el('del', '', printable(row.left)),
            el('br'),
            el('ins', '', printable(row.right)),
        );
        diff.append(p);
    }
    fmt.replaceChildren();
    for (const ext of extensions)
        fmt.add(new Option(ext.toUpperCase() + (ext === doc.format ? '（元の形式）' : ''), ext));
    fmt.value = doc.format;
    let content = '',
        name = '';
    function update() {
        const format = fmt.value as Format;
        const same = format === doc.format;
        name = same ? doc.name : doc.name.replace(/\.[^.]+$/, '') + '.' + format;
        $('save-title').textContent = name;
        $('notice').textContent = same
            ? '元のファイルを変更せずにダウンロードします。'
            : '変換するとコメントや元の書式は失われます。';
        try {
            content = same ? doc.text : convert(doc.text, doc.format, format);
            $('preview').textContent = content;
            destination.disabled = false;
        } catch (e) {
            $('preview').textContent = '変換できません。' + error(e);
            destination.disabled = true;
        }
    }
    fmt.onchange = update;
    update();
    destination.onclick = () => {
        const a = el('a');
        const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
        a.download = name;
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        if (fmt.value === doc.format) doc.saved = doc.text;
        save.close();
        files();
    };
    save.onclose = () => {
        if (save.open) return;
        fmt.onchange = null;
        destination.onclick = null;
        $('preview').replaceChildren();
        $('save-title').textContent = '保存内容の確認';
        diff.replaceChildren();
    };
    save.showModal();
}

$('cancel').onclick = () => save.close();
$('settings').onclick = () => {
    ruleFields();
    settings.showModal();
};
$('done').onclick = () => settings.close();
$('restore').onclick = () => {
    rules = { ...presets[preset.value] };
    ruleFields();
    refresh();
};
$('reset').onclick = reset;
$('undo').onclick = () => {
    history.move(false);
    refresh();
};
$('redo').onclick = () => {
    history.move(true);
    refresh();
};
query.oninput = filter.onchange = () => {
    page = 0;
    render();
};
preset.onchange = () => {
    rules = { ...presets[preset.value] };
    page = 0;
    refresh();
};
window.addEventListener('beforeunload', (event) => {
    if (dirty()) {
        event.preventDefault();
        event.returnValue = true;
    }
});
window.addEventListener('drop', (e) => e.preventDefault());
window.addEventListener('dragover', (e) => e.preventDefault());
refresh(true);
