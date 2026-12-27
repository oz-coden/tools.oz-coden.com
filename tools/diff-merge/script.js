const statusLine = document.querySelector('#status');
const host = document.querySelector('#editor');
const comparison = document.querySelector('#comparison');
const workspace = document.querySelector('#workspace');
const wrap = document.querySelector('#wrap-lines');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const theme = () => document.documentElement.dataset.theme === 'dark' ? 'vs-dark' : 'vs';

const editorReady = import(document.getElementById('editor-core').href);
editorReady.then(monaco => {
    const options = {
        automaticLayout: true, links: false, dropIntoEditor: { enabled: false },
        minimap: { enabled: false }, scrollBeyondLastLine: false,
        lineNumbersMinChars: 2, folding: false, glyphMargin: false,
        padding: { top: 12 }, fontSize: 14, lineHeight: 22
    };
    const labels = { originalAriaLabel: '左のテキスト', modifiedAriaLabel: '右のテキスト' };
    const diff = monaco.editor.createDiffEditor(host, {
        ...options, theme: theme(), originalEditable: true,
        ...labels,
        renderSideBySide: true, renderSideBySideInlineBreakpoint: 0,
        enableSplitViewResizing: false, renderMarginRevertIcon: false,
        ignoreTrimWhitespace: false
    });
    window.addEventListener('themeChanged', () => monaco.editor.setTheme(theme()));
    const models = [monaco.editor.createModel(''), monaco.editor.createModel('')];
    // Monaco normalizes mixed line endings when creating a text model. Keep
    // the exact decoded UTF-8 (including BOM) for the loaded undo position.
    const originals = new Map();
    function isOriginal(model) {
        return originals.get(model)?.version === model.getAlternativeVersionId();
    }
    function downloadText(model) {
        return isOriginal(model) ? originals.get(model).text : model.getValue(undefined, true);
    }
    function report(message, navigable = false) {
        statusLine.textContent = message;
        previous.disabled = next.disabled = !navigable;
    }
    // Single-side editing reuses the actual comparison models, including undo history.
    const sides = [diff.getOriginalEditor(), diff.getModifiedEditor()];
    let single;
    let activeSide = -1;
    function setWrap() {
        const wordWrap = wrap.checked ? 'on' : 'off';
        // Monaco recomputes the names of both panes on each diff option update.
        diff.updateOptions({ ...labels, wordWrap, diffWordWrap: wordWrap });
        single?.updateOptions({ wordWrap });
    }
    function changeView() {
        if (activeSide !== -1) {
            sides[activeSide].setSelection(single.getSelection());
            sides[activeSide].setScrollTop(single.getScrollTop());
        }
        activeSide = ['left', 'right'].indexOf(workspace.dataset.view);
        if (activeSide === -1) {
            single?.setModel(null);
            diff.layout();
            return;
        }
        const label = activeSide ? labels.modifiedAriaLabel : labels.originalAriaLabel;
        if (!single) {
            single = monaco.editor.create(document.querySelector('#single-editor'), { ...options, theme: theme(), model: null });
        }
        single.setModel(models[activeSide]);
        single.updateOptions({ ariaLabel: label });
        single.layout();
        single.setSelection(sides[activeSide].getSelection());
        single.setScrollTop(sides[activeSide].getScrollTop());
        setWrap();
    }
    workspace.addEventListener('viewchange', changeView);
    wrap.addEventListener('change', setWrap);
    function navigate(direction) {
        if (activeSide !== -1) document.querySelector('button[data-view="split"]').click();
        diff.goToDiff(direction);
    }
    previous.onclick = () => navigate('previous');
    next.onclick = () => navigate('next');
    diff.onDidUpdateDiff(() => {
        const changes = diff.getLineChanges();
        if (!changes) return report('比較を完了できませんでした');
        if (changes.length) report('差分 ' + changes.length + ' か所', true);
        else if (downloadText(models[0]) !== downloadText(models[1])) report('本文は一致・保存形式が異なります');
        else report(models[0].getValueLength() || originals.size ? '一致しています' : '左右にテキストを入力してください');
    });
    function compareModels() {
        diff.setModel({ original: models[0], modified: models[1] });
    }
    compareModels();
    changeView();
    setWrap();
    const refreshCounts = models.map((model, i) => {
        const count = document.querySelector(i ? '#right-count' : '#left-count');
        const hint = document.querySelector('#empty-hints').children[i];
        function describe() {
            const empty = model.getValueLength() === 0;
            hint.hidden = !empty;
            const lines = empty ? 0 : model.getLineCount();
            // Only edited text uses Monaco's single line ending on download.
            const format = lines > 1 && !isOriginal(model) ? (model.getEOL() === '\r\n' ? ' · CRLF' : ' · LF') : '';
            count.textContent = (i ? '右' : '左') + '  ' + lines.toLocaleString() + ' 行' + format;
        }
        describe();
        model.onDidChangeContent(() => { describe(); report('比較中…'); });
        return describe;
    });
    const panes = models.map((model, index) => {
        const side = index ? '右' : '左';
        const pane = document.querySelector('#pane').content.firstElementChild.cloneNode(true);
        document.querySelector('#panes').append(pane);
        pane.querySelector('strong').textContent = side;
        const label = pane.querySelector('.file-label');
        const input = pane.querySelector('input');
        let readId = 0;
        const [open, save] = pane.querySelectorAll('button');
        open.setAttribute('aria-label', side + 'にファイルを開く');
        save.setAttribute('aria-label', side + 'を保存');
        open.title = open.getAttribute('aria-label');
        save.title = save.getAttribute('aria-label');
        open.onclick = () => input.click();
        input.onchange = () => {
            if (input.files.length) load(input.files[0]);
            input.value = '';
        };
        save.onclick = () => {
            const link = document.createElement('a');
            link.download = label.textContent || (index ? 'right.txt' : 'left.txt');
            link.href = URL.createObjectURL(new Blob([downloadText(model)], {type:'text/plain;charset=utf-8'}));
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        };
        async function load(file) {
            const id = ++readId;
            if (file.size > 5 * 1024 * 1024) return alert('5 MB以下のファイルを選んでください。');
            try {
                const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
                if (readId !== id) return;
                if (text.includes('\0')) throw Error();
                if ((model.getValueLength() || originals.has(model)) && !confirm(side + 'の内容をファイルで置き換えますか？')) return;
                model.setValue(text);
                originals.set(model, { text, version: model.getAlternativeVersionId() });
                // Discard in-flight line ranges from the previous file. Keep
                // both text models so the opposite pane retains its undo stack.
                compareModels();
                refreshCounts[index]();
                label.textContent = label.title = file.name;
            } catch {
                if (readId === id) alert('読み込めませんでした。UTF-8のテキストファイルを選んでください。');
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
            const index = activeSide !== -1 ? activeSide : Number(event.clientX >= rect.left + rect.width / 2);
            const inside = comparison.contains(event.target);
            highlight(inside && type === 'dragover' ? index : -1);
            if (!inside || type !== 'drop') return;
            const files = event.dataTransfer.files;
            if (files.length !== 1) return alert('片側ずつ1ファイルをドロップしてください。');
            panes[index].load(files[0]);
        }, true);
    }
}, () => { statusLine.textContent = 'エディターを読み込めませんでした。再読み込みしてください。'; });
