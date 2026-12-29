import { Glossary, glossaryText, readGlossary, pathText, type Suggestion, type Term } from './state';

function action(text: string, callback: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ui-button';
    b.textContent = text;
    b.onclick = callback;
    return b;
}

export function addSuggestions(
    box: HTMLElement,
    input: HTMLTextAreaElement,
    choices: Suggestion[],
    terms: Term[],
) {
    function section(title: string) {
        const group = document.createElement('div');
        group.className = 'kt-choices';
        const name = document.createElement('strong');
        name.textContent = title;
        group.append(name);
        box.append(group);
        return group;
    }
    if (terms.length) {
        const group = section('用語集 · 選択範囲に挿入');
        for (const { source, target } of terms)
            group.append(
                action(source + ' → ' + target, () => {
                    input.setRangeText(target, input.selectionStart, input.selectionEnd, 'end');
                    input.focus();
                }),
            );
    }
    if (choices.length) {
        const group = section('同じ原文の訳 · 入力欄に反映');
        for (const item of choices) {
            const b = action(item.text, () => {
                input.value = item.text;
                input.focus();
            });
            const small = document.createElement('small');
            small.textContent =
                pathText(item.path) + (item.count > 1 ? ' ほか' + (item.count - 1) + '件' : '');
            b.append(small);
            group.append(b);
        }
    }
}

export function editGlossary(
    current: Glossary,
    apply: (g: Glossary) => void,
    download: (name: string, content: string) => void,
) {
    const dialog = document.getElementById('terms') as HTMLDialogElement;
    const list = document.getElementById('term-list')!;
    const error = document.getElementById('term-error')!;
    const add = document.getElementById('term-add')!;
    const picker = document.getElementById('term-file') as HTMLInputElement;
    const options = document.getElementById('term-options') as HTMLFieldSetElement;
    const save = document.getElementById('term-save')!;
    function pair(source = '', target = '') {
        const row = document.createElement('div');
        row.className = 'term-pair';
        function field(name: string, hint: string, text: string) {
            const input = document.createElement('textarea');
            input.rows = 1;
            input.value = text;
            input.placeholder = hint;
            input.setAttribute('aria-label', name);
            row.append(input);
            return input;
        }
        const sourceInput = field('原語', 'Iron Ingot', source);
        field('推奨訳', '鉄インゴット', target);
        const remove = action('削除', () => {
            row.remove();
            error.textContent = '';
        });
        row.append(remove);
        list.append(row);
        return sourceInput;
    }
    function collect() {
        const pairs = new Map<string, string>();
        for (const row of list.children) {
            const [a, b] = row.querySelectorAll('textarea');
            if (!a.value && !b.value) continue;
            const problem = !a.value.trim() ? a : !b.value.trim() ? b : undefined;
            if (problem) {
                problem.focus();
                throw Error('原語と推奨訳の両方を入力してください。');
            }
            if (pairs.has(a.value)) {
                a.focus();
                throw Error('同じ原語が複数行にあります。');
            }
            pairs.set(a.value, b.value);
        }
        return new Glossary(pairs);
    }
    function show(g: Glossary) {
        list.replaceChildren();
        for (const entry of g.entries) pair(entry.source, entry.target);
        if (!g.entries.length) pair();
        error.textContent = '';
    }
    show(current);
    add.onclick = () => pair().focus();
    document.getElementById('term-import')!.onclick = () => picker.click();
    picker.onchange = async () => {
        const file = picker.files?.[0];
        picker.value = '';
        if (!file) return;
        options.disabled = true;
        try {
            const next = readGlossary(
                new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
            );
            if (next.entries.some((t) => /\r/.test(t.source + t.target))) throw Error();
            if (
                dialog.open &&
                (!list.querySelector('textarea') ||
                    ![...list.querySelectorAll('textarea')].some((e) => e.value) ||
                    confirm('編集中の用語一覧を読み込んだ内容に置き換えますか？'))
            )
                show(next);
        } catch {
            error.textContent =
                '読み込めません。原語と推奨訳を文字列で指定した UTF-8 の JSON を確認してください。';
        } finally {
            options.disabled = false;
        }
    };
    function run(callback: (g: Glossary) => void) {
        try {
            const g = collect();
            error.textContent = '';
            callback(g);
        } catch (e) {
            error.textContent = e instanceof Error ? e.message : '用語を確認してください。';
        }
    }
    document.getElementById('term-export')!.onclick = () =>
        run((g) => download('glossary.json', glossaryText(g)));
    document.getElementById('term-cancel')!.onclick = () => dialog.close();
    save.onclick = () =>
        run((g) => {
            apply(g);
            dialog.close();
        });
    dialog.oncancel = (e) => {
        if (options.disabled) e.preventDefault();
    };
    dialog.onclose = () => {
        if (!dialog.open) list.replaceChildren();
    };
    dialog.showModal();
}
