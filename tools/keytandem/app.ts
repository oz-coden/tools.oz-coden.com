import { editGlossary, addSuggestions } from './vocabulary';
import { openProject, saveProject } from './project';
import { showProgress, nextPending } from './progress';
import {
    showReplace,
    showProjectSave,
    showCarry,
    showAdd,
    showKey,
    showSync,
    showTemplate,
} from './operations';
import { revisionPanel, showUpdate, updateExample } from './revisions';
import {
    Doc,
    History,
    sides,
    compare,
    Glossary,
    glossaryText,
    selectRows,
    allRules,
    labels,
    levels,
    levelNames,
    presets,
    printable,
    typed,
    pathText,
    accept,
    formats,
    type Preset,
    type Side,
    type Pair,
    type DisplayRow,
    type Format,
    type Level,
    type Rule,
} from './state';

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
const severityButtons = (['error', 'warn', 'info'] as const).map((level) => {
    const control = button(
        '',
        () => {
            filter.value = filter.value === level ? 'all' : level;
            page = 0;
            render();
        },
        'label ' + level,
    );
    $('severity').append(control);
    return { level, control };
});
let previous: Doc | undefined;
const revision = revisionPanel(filter, (value) => {
    filter.value = value;
    page = 0;
    render();
});
let glossary = new Glossary();
let savedGlossary = glossaryText(glossary);
let comparison: ReturnType<typeof compare>;
let rows: DisplayRow[];

let confirmed = new Set<string>();
let savedReviews = new Set<string>();
let checkpoints = new Map<Doc, string>();
const reviewsDirty = () =>
    confirmed.size !== savedReviews.size || [...confirmed].some((k) => !savedReviews.has(k));
const changed = (doc: Doc | null) => doc?.dirty && checkpoints.get(doc) !== doc.text;
const fileChanges = () => editing || reviewsDirty() || pair.some(changed);
const dirty = () => fileChanges() || glossaryText(glossary) !== savedGlossary;
function checkpoint() {
    savedGlossary = glossaryText(glossary);
    savedReviews = new Set(confirmed);
    checkpoints = new Map();
    for (const doc of pair) if (doc) checkpoints.set(doc, doc.text);
}
function resetReviews() {
    confirmed = new Set();
    savedReviews = new Set();
    history.retain(pair);
    for (const doc of checkpoints.keys()) if (!pair.includes(doc)) checkpoints.delete(doc);
}
const allowDetach = () => !reviewsDirty() || confirm('作業ファイルに保存していない確認記録を破棄しますか？');
function downloadText(name: string, content: string) {
    const a = el('a');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
$('save-project').onclick = () =>
    showProjectSave((name) => {
        const text = saveProject({
            pair,
            ref,
            previous,
            confirmed,
            glossary,
            rules,
            preset: preset.value as Preset,
            filter: filter.value,
            query: query.value,
            page,
        });
        downloadText(name, text);
        checkpoint();
        $('project-note').textContent =
            '作業ファイルを出力しました。各列の「未保存」は個別の書き出し状況です。';
    });
const projectFile = el('input');
projectFile.type = 'file';
projectFile.accept = '.keytandem';
$('load-project').onclick = () => projectFile.click();
projectFile.onchange = async () => {
    const file = projectFile.files?.[0];
    projectFile.value = '';
    if (!file || reading || editing) return;
    const panel = document.querySelector<HTMLElement>('.kt')!;
    reading = panel.inert = true;
    try {
        const data = openProject(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
        if (!confirmLoss()) return;
        ({ pair, ref, previous, confirmed, glossary, rules, page } = data);
        preset.value = data.preset;
        filter.value = data.filter;
        if (!filter.value) filter.value = 'all';
        query.value = data.query;
        history = new History();
        example = false;
        checkpoint();
        refresh();
        $('project-note').textContent = '作業を再開しました。' + file.name;
    } catch (e) {
        message.textContent =
            '作業を開けませんでした。' +
            (e instanceof SyntaxError ? '作業ファイルを確認してください。' : error(e));
    } finally {
        reading = panel.inert = false;
    }
};
$('glossary').onclick = () =>
    editGlossary(
        glossary,
        (next) => {
            glossary = next;
            refresh();
        },
        downloadText,
    );
$('replace').onclick = () => showReplace(pair, ref, commit);
const confirmLoss = (keepTerms = false) =>
    !(keepTerms ? fileChanges() : dirty()) || confirm('保存していない変更を破棄しますか？');
const error = (e: unknown) => (e instanceof Error ? e.message : '処理に失敗しました。');
function refresh(reset = false, updated = false, next?: string[]) {
    editing = false;
    message.textContent = '';
    if (reset) {
        page = 0;
        filter.value = 'all';
        query.value = '';
    }
    $('project-note').textContent = '';
    if (!updated) {
        comparison = compare(pair, rules, ref, previous, confirmed, glossary);
        rows = comparison.rows;
    }
    if (next) {
        filter.value = 'progress-untranslated';
        const pending = selectRows(rows, query.value, filter.value).selected;
        const id = JSON.stringify(next);
        const idx = pending.findIndex((r) => (updated ? r.path === next : JSON.stringify(r.path) === id));
        if (idx >= 0) page = Math.floor(idx / limit);
    }
    files();
    render();
}
function reset() {
    if (!confirmLoss()) return;
    glossary = new Glossary();
    savedGlossary = glossaryText(glossary);
    example = pair.every((d) => !d);
    pair = example ? sample() : [null, null];
    previous = undefined;
    ref = 0;
    history = new History();
    resetReviews();
    refresh(true);
}
const previousFile = el('input');
previousFile.type = 'file';
previousFile.accept = accept;
previousFile.onchange = () => {
    const selected = Array.from(previousFile.files ?? []);
    previousFile.value = '';
    void load(selected, ref, true);
};
$('open-previous').onclick = () => previousFile.click();
$('close-previous').onclick = () => {
    if (!allowDetach()) return;
    resetReviews();
    previous = undefined;
    refresh();
};
$('update-example').onclick = () => {
    if (!confirmLoss(true)) return;
    const [old, current, translated] = updateExample();
    previous = old;
    pair = [current, translated];
    example = true;
    history = new History();
    resetReviews();
    ref = 0;
    refresh(true);
};
async function load(files: File[], side: Side, asPrevious = false) {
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
        if (asPrevious) {
            if (!allowDetach()) return;
            resetReviews();
            previous = next[0];
            refresh(true);
            return;
        }
        const replaceBoth = example || next.length === 2;
        if (
            replaceBoth
                ? !confirmLoss(true)
                : (changed(pair[side]) || reviewsDirty()) &&
                  !confirm('このファイルの未保存の変更と確認記録を破棄しますか？')
        )
            return;
        if (replaceBoth || side === ref) previous = undefined;
        if (next.length === 2) {
            pair = [next[0], next[1]];
            ref = 0;
        } else {
            if (example) pair = [null, null];
            pair[side] = next[0];
            if (!pair[ref]) ref = side;
        }
        example = false;
        resetReviews();
        refresh(true);
    } catch (e) {
        message.textContent = '読み込めませんでした。' + error(e);
    } finally {
        reading = false;
        panel.inert = false;
    }
}
function files() {
    $<HTMLButtonElement>('load-project').disabled = editing;
    $<HTMLButtonElement>('save-project').disabled = editing || !pair.some(Boolean);
    $<HTMLButtonElement>('replace').disabled = editing || !pair.some(Boolean);
    const terms = $<HTMLButtonElement>('glossary');
    terms.disabled = editing;
    terms.textContent = glossary.entries.length ? '用語集（' + glossary.entries.length + '）' : '用語集';
    $('files').replaceChildren();
    $('names').replaceChildren();
    $('example').hidden = !example;
    $('update-example').hidden = !example || Boolean(previous);
    $<HTMLButtonElement>('update-example').disabled = editing;
    $<HTMLButtonElement>('open-previous').disabled = editing || !pair[ref];
    $('open-previous').textContent = previous ? '旧原文を変更' : '旧原文を開く';
    $<HTMLButtonElement>('close-previous').disabled = editing;
    revision.sync(previous, pair[ref], ref, rows, editing);
    $('reset').textContent = pair.some(Boolean) ? 'クリア' : 'サンプルを表示';
    for (const s of sides) {
        const doc = pair[s],
            side = s === 0 ? '左' : '右';
        const slot = el('div', 'slot');
        const picker = el('input');
        picker.type = 'file';
        picker.multiple = true;
        picker.hidden = true;
        picker.accept = accept;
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
        const title = el('span');
        const filename = el('b', '', doc?.name ?? '未選択');
        filename.title = filename.textContent!;
        title.append(filename);
        if (doc && ref === s) title.append(el('small', '', '基準'));
        else if (doc) {
            const base = button(
                '基準にする',
                () => {
                    if (!allowDetach()) return;
                    resetReviews();
                    previous = undefined;
                    ref = s;
                    page = 0;
                    refresh();
                },
                '',
            );
            if (previous) base.title = '基準を切り替えると旧原文が外れます';
            base.disabled = editing;
            title.append(base);
        }
        $('names').append(title);
    }
    const missing = missingKeys();
    $('sync').textContent = '欠落を一括追加（' + missing.length + '）';
    $<HTMLButtonElement>('sync').disabled = editing || !missing.length;
    $<HTMLButtonElement>('template').disabled = editing || !pair[ref];
    $<HTMLButtonElement>('add-key').disabled = editing || !pair.some(Boolean);
    if (editing) for (const b of list.querySelectorAll('button')) b.disabled = true;
    for (const { control } of severityButtons) control.disabled = editing;
    if (editing) for (const b of $('pages').querySelectorAll('button')) b.disabled = true;
    $<HTMLButtonElement>('undo').disabled = editing || !history.canUndo;
    $<HTMLButtonElement>('redo').disabled = editing || !history.canRedo;
    for (const control of [query, filter, preset, $<HTMLButtonElement>('settings')])
        control.disabled = editing;
}

function editor(cell: HTMLElement, row: DisplayRow, s: Side) {
    if (editing || reading) return;
    const doc = pair[s]!;
    const prev = s ? row.right : row.left;
    const model = prev === undefined ? (s ? row.left : row.right) : prev;
    const type = ['properties', 'lang'].includes(doc.format)
        ? 'string'
        : model === null
          ? 'null'
          : typeof model;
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
    drawProgress();
    const position = Array.from(list.children).indexOf(cell.closest('.entry')!);
    function done(updated = true) {
        refresh(false, updated);
        const entry = Array.from(list.children).find(
            (n) => (n as HTMLElement).dataset.path === JSON.stringify(row.path),
        );
        const next = entry ?? list.children[Math.min(position, list.children.length - 1)];
        const focus = next?.querySelectorAll<HTMLElement>('.cell')[s];
        if (focus instanceof HTMLButtonElement) focus.focus();
        else filter.focus();
    }
    function apply(advance = false) {
        try {
            const raw =
                type === 'string' && typeof prev === 'string' && prev.replace(/\r\n?/g, '\n') === field.value
                    ? prev
                    : field.value;
            const next = advance
                ? nextPending(query.value ? selectRows(rows, query.value, 'all').selected : rows, row.path, s)
                : undefined;
            const value = typed(raw, type);
            history.edit(doc, row.path, value);
            const updated = s !== ref && typeof value === 'string' && comparison.updateTarget(row, value);
            if (!advance) {
                done(updated);
                return;
            }
            refresh(false, updated, next);
            if (next) {
                const entry = Array.from(list.children).find(
                    (e) => (e as HTMLElement).dataset.path === JSON.stringify(next),
                );
                const target = entry?.querySelectorAll<HTMLButtonElement>('.cell')[s];
                if (entry && target) {
                    entry.scrollIntoView({ block: 'center' });
                    target.click();
                    return;
                }
            }
            $('project-note').textContent = '検索範囲にほかの未翻訳キーはありません。';
            filter.focus();
        } catch (e) {
            problem.textContent = error(e);
        }
    }
    const continuous =
        s !== ref &&
        type === 'string' &&
        pair[ref] &&
        typeof (ref ? row.right : row.left) === 'string' &&
        preset.value === 'translation';
    controls.append(button('確定', () => apply(), 'ui-button ui-button-primary'));
    if (continuous) controls.append(button('確定して次へ', () => apply(true)));
    controls.append(button('キャンセル', () => done()));
    const box = el('div', 'edit');
    box.onkeydown = (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            done();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            apply(Boolean(continuous && e.shiftKey));
        }
    };
    box.append(field, controls, problem);
    const source = ref ? row.right : row.left;
    if (continuous && typeof source === 'string' && field instanceof HTMLTextAreaElement)
        addSuggestions(box, field, comparison.suggestions(row), glossary.matches(source));
    cell.replaceWith(box);
    if (field.disabled) controls.querySelector('button')?.focus();
    else field.focus();
}
function cell(row: DisplayRow, s: Side) {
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
                ? val.trim()
                    ? val
                    : '（空白のみ）'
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
function drawProgress() {
    showProgress(rows, preset.value === 'translation' && pair.every(Boolean), editing, filter, (value) => {
        filter.value = value;
        page = 0;
        render();
    });
}
function render() {
    list.replaceChildren();
    revision.highlight();
    drawProgress();
    const { selected, counts } = selectRows(rows, query.value, filter.value);
    const total = Math.max(1, Math.ceil(selected.length / limit));
    page = Math.min(page, total - 1);
    $('result-count').textContent = selected.length + ' / ' + rows.length + ' キー';
    for (const { level, control } of severityButtons) {
        const active = filter.value === level;
        control.textContent = levelNames[level] + ' ' + counts[level];
        control.setAttribute('aria-pressed', String(active));
        control.title = active ? '絞り込みを解除' : levelNames[level] + 'のみ表示';
        control.disabled = editing;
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
        block.append(head);
        if (row.update)
            showUpdate(
                block,
                head,
                row,
                () => showCarry(previous!, pair, ref, row.update!, commit),
                () => {
                    history.toggle(confirmed, row.reviewKey!);
                    refresh();
                },
            );
        if (!row.contextOnly) {
            const menu = button('…', () => showKey(pair, ref, row, commit), 'key-menu');
            menu.setAttribute('aria-label', row.name + ' のキー操作');
            menu.title = '名前変更・削除';
            head.append(menu);
            values.append(cell(row, 0), cell(row, 1));
        } else {
            for (const value of [row.left, row.right]) values.append(el('div', 'cell', printable(value)));
        }
        block.append(values);
        if (
            row.placeholders &&
            (filter.value === 'placeholders' || row.findings.some((d) => d.rule === 'placeholders'))
        ) {
            const detail = el('div', 'argument-diff');
            for (const key of ['missing', 'extra'] as const) {
                const items = row.placeholders[key];
                if (items.length)
                    detail.append(el('span', '', (key === 'missing' ? '不足 ' : '余分 ') + items.join('、')));
            }
            block.append(detail);
        }
        if (
            row.missingTerms?.length &&
            (filter.value === 'glossary' || row.findings.some((d) => d.rule === 'glossary'))
        )
            block.append(
                el(
                    'div',
                    'kt-terms',
                    '推奨訳　' + row.missingTerms.map((t) => t.source + ' → ' + t.target).join('、'),
                ),
            );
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
        for (const level of levels) select.add(new Option(levelNames[level], level));
        select.value = rules[id];
        label.classList.toggle('modified', rules[id] !== presets[preset.value as Preset][id]);
        select.onchange = () => {
            rules[id] = select.value as Level;
            label.classList.toggle('modified', rules[id] !== presets[preset.value as Preset][id]);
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
    const changed = doc.changes();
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
    for (const ext of formats)
        fmt.add(new Option(ext.toUpperCase() + (ext === doc.format ? '（元の形式）' : ''), ext));
    fmt.value = doc.format;
    let output: ReturnType<Doc['output']> | undefined;
    function update() {
        const format = fmt.value as Format;
        const same = format === doc.format;
        output = undefined;
        $('save-title').textContent = doc.name;
        $('notice').textContent = same
            ? '元のファイルを変更せずにダウンロードします。'
            : '変換するとコメントや元の書式は失われます。';
        try {
            output = doc.output(format);
            $('save-title').textContent = output.name;
            $('preview').textContent = output.content;
            destination.disabled = false;
        } catch (e) {
            $('preview').textContent = '変換できません。' + error(e);
            destination.disabled = true;
        }
    }
    fmt.onchange = update;
    update();
    destination.onclick = () => {
        if (!output) return;
        const { name, content } = output;
        downloadText(name, content);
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

function missingKeys() {
    return rows.filter((row) => row.filters.includes('missing')).map((row) => row.name);
}
function commit(doc: Doc, after: string) {
    history.commit(doc, after);
    refresh();
}
$('add-key').onclick = () => showAdd(pair, ref, commit);
$('sync').onclick = () =>
    showSync(pair, ref, missingKeys(), commit, rows.filter((row) => row.update?.rename).length);
$('template').onclick = () => {
    const target = ref === 0 ? 1 : 0;
    showTemplate(pair[ref]!, !pair[target], (doc, open) => {
        if (!open) {
            showExport(doc);
            return;
        }
        pair[target] = doc;
        refresh(true);
    });
};
$('cancel').onclick = () => save.close();
$('settings').onclick = () => {
    ruleFields();
    settings.showModal();
};
$('done').onclick = () => settings.close();
$('restore').onclick = () => {
    rules = { ...presets[preset.value as Preset] };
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
    rules = { ...presets[preset.value as Preset] };
    if (filter.value.startsWith('progress-')) filter.value = 'all';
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
