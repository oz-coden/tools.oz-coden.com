const statusLine = document.querySelector('#status');
const host = document.querySelector('#editor');
const comparison = document.querySelector('#comparison');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const theme = () => document.documentElement.dataset.theme === 'dark' ? 'vs-dark' : 'vs';

require.config({ paths: { vs: '../webpage-ide/vendor/monaco/vs' } });
require(['vs/editor/editor.main'], () => {
    const diff = monaco.editor.createDiffEditor(host, {
        theme: theme(), automaticLayout: true, originalEditable: true,
        originalAriaLabel: '左のテキスト', modifiedAriaLabel: '右のテキスト',
        renderSideBySide: true, renderSideBySideInlineBreakpoint: 0,
        enableSplitViewResizing: false, renderMarginRevertIcon: false,
        ignoreTrimWhitespace: false, links: false, dropIntoEditor: { enabled: false },
        minimap: { enabled: false }, scrollBeyondLastLine: false,
        lineNumbersMinChars: 2, folding: false, glyphMargin: false,
        padding: { top: 10 }, fontSize: 14
    });
    window.addEventListener('themeChanged', () => monaco.editor.setTheme(theme()));
    const models = [monaco.editor.createModel(''), monaco.editor.createModel('')];
    function report(message, navigable = false) {
        statusLine.textContent = message;
        previous.disabled = next.disabled = !navigable;
    }
    previous.onclick = () => diff.goToDiff('previous');
    next.onclick = () => diff.goToDiff('next');
    diff.onDidUpdateDiff(() => {
        const changes = diff.getLineChanges();
        if (!changes) return report('比較を完了できませんでした');
        if (changes.length) report('差分 ' + changes.length + ' か所', true);
        else report(models[0].getValueLength() ? '一致しています' : '左右にテキストを入力してください');
    });
    models.forEach(model => model.onDidChangeContent(() => report('比較中…')));
    diff.setModel({ original: models[0], modified: models[1] });
    const panes = models.map((model, index) => {
        const side = index ? '右' : '左';
        const pane = document.querySelector('#pane').content.firstElementChild.cloneNode(true);
        document.querySelector('#panes').append(pane);
        pane.querySelector('strong').textContent = side;
        const label = pane.querySelector('span');
        const input = pane.querySelector('input');
        const [open, save] = pane.querySelectorAll('button');
        open.setAttribute('aria-label', side + 'にファイルを開く');
        save.setAttribute('aria-label', side + 'を保存');
        open.onclick = () => input.click();
        input.onchange = () => {
            if (input.files.length) load(input.files[0]);
            input.value = '';
        };
        save.onclick = () => {
            const link = document.createElement('a');
            link.download = label.textContent || (index ? 'right.txt' : 'left.txt');
            link.href = URL.createObjectURL(new Blob([model.getValue(undefined, true)], {type:'text/plain;charset=utf-8'}));
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        };
        async function load(file) {
            if (file.size > 5 * 1024 * 1024) return alert('5 MB以下のファイルを選んでください。');
            try {
                const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
                if (text.includes('\0')) throw Error();
                if (model.getValueLength() && !confirm(side + 'の内容をファイルで置き換えますか？')) return;
                model.setValue(text);
                label.textContent = label.title = file.name;
            } catch {
                alert('読み込めませんでした。UTF-8のテキストファイルを選んでください。');
            }
        }
        return { pane, load };
    });
    function highlight(index) {
        panes.forEach(({pane}, i) => pane.classList.toggle('active', i === index));
    }
    comparison.ondragleave = event => {
        if (!comparison.contains(event.relatedTarget)) highlight(-1);
    };
    for (const type of ['dragover', 'drop']) {
        window.addEventListener(type, event => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            event.stopPropagation();
            const rect = comparison.getBoundingClientRect();
            const index = Number(event.clientX >= rect.left + rect.width / 2);
            const inside = comparison.contains(event.target);
            highlight(inside && type === 'dragover' ? index : -1);
            if (!inside || type !== 'drop') return;
            const files = event.dataTransfer.files;
            if (files.length !== 1) return alert('片側ずつ1ファイルをドロップしてください。');
            panes[index].load(files[0]);
        }, true);
    }
}, () => { statusLine.textContent = 'エディターを読み込めませんでした。再読み込みしてください。'; });
