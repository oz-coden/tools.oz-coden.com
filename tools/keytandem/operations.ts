import {
    printable,
    type SourceUpdate,
    pathText,
    sides,
    typed,
    type Side,
    type Pair,
    type Doc,
    type Row,
    type Fill,
} from './state';

const dialog = document.getElementById('operation') as HTMLDialogElement;
const body = document.getElementById('op-body')!;
const action = document.getElementById('op-apply') as HTMLButtonElement;
const issue = document.getElementById('op-error')!;
const cancel = document.getElementById('op-cancel')!;
cancel.onclick = () => dialog.close();
dialog.onclose = () => {
    if (dialog.open) return;
    body.replaceChildren();
    action.onclick = null;
    body.onchange = null;
    issue.textContent = '';
};
type Commit = (doc: Doc, after: string) => void;
function begin(title: string, label: string, apply: () => void) {
    document.getElementById('op-title')!.textContent = title;
    body.replaceChildren();
    issue.textContent = '';
    action.textContent = label;
    body.onchange = null;
    action.disabled = false;
    action.classList.remove('danger');
    action.onclick = () => {
        try {
            apply();
            dialog.close();
        } catch (e) {
            const message = e instanceof Error ? e.message : '操作に失敗しました。';
            issue.textContent =
                message === 'Key already exists' ? '同じ階層に同名のキーがあります。' : message;
        }
    };
}
function note(text: string) {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
    return p;
}
function field<K extends 'input' | 'textarea' | 'select'>(kind: K, title: string, id: string) {
    const input = document.createElement(kind);
    input.id = id;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = title;
    body.append(label, input);
    return input;
}
function selection(title: string, id: string, items: string[][]) {
    const select = field('select', title, id);
    for (const [value, name] of items) select.add(new Option(name, value));
    return select;
}
function target(pair: Pair, ref: Side, row?: Row) {
    const items = sides.filter((s) => pair[s] && (!row || (s ? row.right : row.left) !== undefined));
    const select = selection(
        '対象ファイル',
        'op-side',
        items.map((s) => [String(s), (s ? '右 · ' : '左 · ') + pair[s]!.name]),
    );
    if (items.length === 2) select.value = ref ? '0' : '1';
    return () => pair[Number(select.value) as Side]!;
}
function fillMode() {
    const select = selection('文字列の初期値', 'op-fill', [
        ['empty', '空文字（未翻訳）'],
        ['copy', '原文をコピー'],
    ]);
    note('数値・真偽値・null はそのまま残します。');
    return () => select.value as Fill;
}
export function showSync(pair: Pair, side: Side, missing: string[], commit: Commit, renames: number) {
    const ref = pair[side]!;
    const doc = pair[side ? 0 : 1]!;
    begin('欠落を一括追加', missing.length + ' 件を追加', () => {
        commit(doc, doc.fillFrom(ref, mode()));
    });
    note((side ? '右 · ' : '左 · ') + ref.name + (side ? ' → 左 · ' : ' → 右 · ') + doc.name);
    note('絞り込みにかかわらず、以下のキーを追加します。既存の値は変更しません。');
    if (renames)
        note(
            '改名候補が ' +
                renames +
                ' 件あります。先に一括追加すると訳を引き継げなくなります。必要ならキャンセルして改名候補を確認してください。',
        ).className = 'problem';
    const list = document.createElement('pre');
    list.className = 'op-list';
    list.textContent = missing.join('\n');
    body.append(list);
    const mode = fillMode();
    dialog.showModal();
}

export function showTemplate(ref: Doc, canOpen: boolean, finish: (doc: Doc, open: boolean) => void) {
    begin('翻訳ファイルを作成', canOpen ? '作成して編集' : '保存内容を確認', () => {
        const filename = name.value.trim();
        if (!filename) throw Error('ファイル名を入力してください。');
        const result = ref.template(filename, mode());
        dialog.close();
        finish(result, canOpen);
    });
    note('基準ファイル · ' + ref.name);
    note(
        canOpen
            ? '空いている列で編集できます。'
            : '開いているファイルはそのままに、新しいファイルをダウンロードできます。',
    );
    const name = field('input', '新しいファイル名（拡張子で形式を指定）', 'op-name');
    name.value = 'translated.' + ref.format;
    const mode = fillMode();
    note('元ファイルのコメントや書式は引き継ぎません。');
    dialog.showModal();
    name.setSelectionRange(0, name.value.lastIndexOf('.'));
}

export function showAdd(pair: Pair, ref: Side, commit: Commit) {
    const parts: HTMLInputElement[] = [];
    begin('キーを追加', '追加する', () => {
        const path = parts.map((i) => i.value);
        if (path.some((k) => !k)) throw Error('キー名を入力してください。');
        const doc = get();
        const type = kind.value;
        const input = type === 'boolean' ? bool.value : value.value;
        commit(doc, doc.add(path, typed(input, type)));
    });
    const get = target(pair, ref);
    note('ドットは名前の一部です。入れ子にするには「階層を追加」を使います。');
    const fields = document.createElement('div');
    body.append(fields);
    const deeper = document.createElement('button');
    deeper.className = 'ui-button';
    deeper.textContent = '＋ 階層を追加';
    body.append(deeper);
    function add() {
        const line = document.createElement('div');
        line.className = 'line key-segment';
        const key = document.createElement('input');
        key.placeholder = 'キー名';
        parts.push(key);
        line.append(key);
        if (parts.length > 1) {
            const remove = document.createElement('button');
            remove.className = 'ui-button';
            remove.textContent = '外す';
            remove.onclick = () => {
                parts.splice(parts.indexOf(key), 1);
                line.remove();
                update();
            };
            line.append(remove);
        }
        fields.append(line);
        update();
        key.focus();
    }
    deeper.onclick = add;
    const kind = selection('値の型', 'op-kind', [
        ['string', '文字列'],
        ['number', '数値'],
        ['boolean', '真偽値'],
        ['null', 'null'],
    ]);
    const value = field('textarea', '値', 'op-value');
    const bool = selection('真偽値', 'op-boolean', [
        ['true', 'true'],
        ['false', 'false'],
    ]);
    function update() {
        const props = ['properties', 'lang'].includes(get().format);
        deeper.disabled = props;
        if (props) kind.value = 'string';
        kind.disabled = props;
        kind.querySelector('option[value="null"]')!.toggleAttribute('disabled', get().format === 'toml');
        if (get().format === 'toml' && kind.value === 'null') kind.value = 'string';
        parts.forEach((el, i) => el.setAttribute('aria-label', 'キー名 ' + (i + 1)));
        const invalid = props && parts.length > 1;
        action.disabled = invalid;
        issue.textContent = invalid ? 'この形式は階層を持てません。余分な階層を外してください。' : '';
        value.hidden = value.labels![0].hidden = kind.value === 'null' || kind.value === 'boolean';
        bool.hidden = bool.labels![0].hidden = kind.value !== 'boolean';
    }
    body.onchange = update;
    add();
    dialog.showModal();
    parts[0].focus();
}

export function showKey(pair: Pair, ref: Side, row: Row, commit: Commit) {
    begin('キーの操作', '名前を変更', () => {
        const doc = get();
        const path = selected();
        if (op.value === 'rename' && !name.value) throw Error('新しい名前を入力してください。');
        commit(doc, doc.changeKey(path, op.value === 'delete' ? 'delete' : 'rename', name.value));
    });
    const get = target(pair, ref, row);
    const select = selection(
        '対象のキー',
        'op-path',
        row.path.map((_, i) => [String(i + 1), pathText(row.path.slice(0, i + 1))]).reverse(),
    );
    const selected = () => row.path.slice(0, Number(select.value));
    const op = selection('操作', 'op-type', [
        ['rename', '名前を変更'],
        ['delete', '削除'],
    ]);
    const name = field('input', '新しい名前（ドットを含めて1つの名前）', 'op-name');
    const explanation = note('');
    function update() {
        const path = selected();
        const remove = op.value === 'delete';
        name.hidden = name.labels![0].hidden = remove;
        const value = get() === pair[0] ? row.left : row.right;
        const subtree = path.length < row.path.length || (value instanceof Map && value.size > 0);
        explanation.textContent =
            (subtree ? '配下のキーすべてが対象です。' : '') +
            (remove
                ? get().name + ' の ' + pathText(path) + ' を削除します。'
                : '同じ階層の中で変更します。');
        action.classList.toggle('danger', remove);
        action.textContent = remove ? '削除する' : '名前を変更';
        issue.textContent = '';
    }
    function selectKey() {
        const key = selected().at(-1)!;
        // Single-line inputs strip line breaks. Require an explicit replacement in that case.
        name.value = /[\r\n]/.test(key) ? '' : key;
        update();
    }
    select.onchange = selectKey;
    body.onchange = update;
    selectKey();
    dialog.showModal();
}

export function showCarry(previous: Doc, pair: Pair, side: Side, update: SourceUpdate, commit: Commit) {
    const doc = pair[side ? 0 : 1]!;
    const ref = pair[side]!;
    const { from, translation } = update.rename!;
    begin('訳の引き継ぎ', '改名して引き継ぐ', () => {
        commit(doc, doc.carry(previous, ref, update.path));
    });
    note((side ? '左' : '右') + 'の ' + doc.name + ' で次のキーを改名します。旧キーは残りません。');
    note(pathText(from) + ' → ' + pathText(update.path));
    note('原文　' + printable(update.current));
    note('引き継ぐ訳　' + printable(translation));
    dialog.showModal();
}

export function showProjectSave(save: (name: string) => void) {
    begin('作業を保存', 'ダウンロード', () => {
        const value = name.value.trim();
        if (!value || /[\\/]/.test(value)) throw Error('ファイル名を入力してください。');
        save(value.toLowerCase().endsWith('.keytandem') ? value : value + '.keytandem');
    });
    note(
        '開いているファイルの内容、確認済みの記録、用語集、検査設定、検索条件を平文で保存します。秘密情報を含む場合は共有に注意してください。',
    );
    note(
        '「作業を開く」で再開できます。取り消し履歴は残りません。翻訳だけを書き出すときは各列の「保存」を使ってください。',
    );
    const name = field('input', '作業ファイル名', 'op-name');
    name.value = 'project.keytandem';
    dialog.showModal();
    name.select();
}

export function showReplace(pair: Pair, ref: Side, commit: Commit) {
    let result: { doc: Doc; before: string; text: string } | undefined;
    let worker: Worker | undefined;
    let timeout: number | undefined;
    function stop() {
        clearTimeout(timeout);
        worker?.terminate();
        worker = undefined;
    }
    begin('一括置換', '変更を適用', () => {
        if (!result || result.doc.text !== result.before) throw Error('変更内容をもう一度確認してください。');
        commit(result.doc, result.text);
    });
    const get = target(pair, ref);
    note('選択したファイル全体の文字列値を置換します。キー名・コメント・配列内の値は対象外です。');
    const mode = selection('検索方法', 'op-mode', [
        ['literal', '文字列'],
        ['regex', '正規表現（JavaScript・gu）'],
    ]);
    const find = field('input', '検索文字列', 'op-find');
    const replacement = field('textarea', '置換後（空欄で削除）', 'op-replacement');
    note('正規表現では $1 などでキャプチャを参照できます。');
    const preview = document.createElement('button');
    preview.className = 'ui-button';
    preview.textContent = '変更を確認';
    preview.id = 'op-preview';
    const list = document.createElement('div');
    list.className = 'replacement-list';
    list.setAttribute('role', 'status');
    body.append(preview, list);
    function reset() {
        stop();
        list.replaceChildren();
        issue.textContent = '';
        action.disabled = true;
        result = undefined;
    }
    reset();
    body.addEventListener('input', reset);
    dialog.addEventListener(
        'close',
        () => {
            stop();
            body.removeEventListener('input', reset);
        },
        { once: true },
    );
    preview.onclick = () => {
        reset();
        if (!find.value) {
            issue.textContent = '検索文字列を入力してください。';
            return;
        }
        const doc = get(),
            before = doc.text;
        list.textContent = '確認中…';
        function fail(error: string) {
            reset();
            issue.textContent = error;
        }
        try {
            const job = new Worker('replace-worker.js' + workerVersion);
            worker = job;
            timeout = window.setTimeout(
                () => fail('時間がかかりすぎたため中断しました。検索条件を絞ってください。'),
                10000,
            );
            job.onerror = () => {
                if (worker === job) fail('置換処理を開始できませんでした。');
            };
            job.onmessage = ({ data }) => {
                if (job !== worker) return;
                stop();
                if (data.error) {
                    fail(data.error);
                    return;
                }
                const changes: { path: string[]; before: string; after: string }[] = data.changes;
                list.textContent = changes.length + ' キーを変更';
                if (!changes.length) return;
                let offset = 0;
                function more() {
                    for (const item of changes.slice(offset, offset + 50)) {
                        const line = document.createElement('p');
                        const label = document.createElement('b');
                        label.textContent = pathText(item.path);
                        const old = document.createElement('del'),
                            next = document.createElement('ins');
                        old.textContent = printable(item.before);
                        next.textContent = printable(item.after);
                        line.append(label, old, next);
                        list.append(line);
                    }
                    offset += 50;
                    if (offset < changes.length) {
                        const next = document.createElement('button');
                        next.className = 'ui-button';
                        next.textContent = '続きを表示';
                        next.onclick = () => {
                            next.remove();
                            more();
                        };
                        list.append(next);
                    }
                }
                more();
                result = { doc, before, text: data.text };
                action.textContent = changes.length + ' キーに適用';
                action.disabled = false;
            };
            job.postMessage({
                text: before,
                format: doc.format,
                find: find.value,
                replacement: replacement.value,
                regex: mode.value === 'regex',
            });
        } catch {
            fail('置換処理を開始できませんでした。');
        }
    };
    dialog.showModal();
    find.focus();
}
const workerVersion = new URL((document.currentScript as HTMLScriptElement).src).search;
