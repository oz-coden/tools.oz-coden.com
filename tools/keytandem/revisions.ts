import { Doc, matchesUpdate, pathText, printable, updateFilters, type DisplayRow, type Side } from './state';

export function updateExample() {
    return [
        new Doc('old.yml', 'game:\n  respawn: Respawn in 5 seconds\n  quit: Exit\n  start: Start\n'),
        new Doc(
            'new.yml',
            'game:\n  respawn: Respawn in 10 seconds\n  exit: Exit\n  start: Start\n  save: Save\n',
        ),
        new Doc('ja.yml', 'game:\n  respawn: 5秒後に復活\n  quit: 終了\n  start: 開始\n'),
    ] as const;
}

export function revisionPanel(filter: HTMLSelectElement, select: (value: string) => void) {
    const panel = document.getElementById('revision')!;
    const controls = document.getElementById('update-filters')!;
    const buttons = Object.entries(updateFilters).map(([key, label]) => {
        const button = document.createElement('button');
        button.className = 'ui-button';
        button.onclick = () => select(filter.value === key ? 'all' : key);
        controls.append(button);
        const option = new Option(label, key);
        filter.add(option);
        return { key, label, button, option };
    });
    return {
        sync(
            previous: Doc | undefined,
            current: Doc | null,
            side: Side,
            rows: DisplayRow[],
            editing: boolean,
        ) {
            panel.hidden = !previous;
            if (!previous && Object.hasOwn(updateFilters, filter.value)) filter.value = 'all';
            document.getElementById('revision-name')!.textContent =
                previous && current
                    ? '旧版 ' + previous.name + ' → ' + (side ? '右' : '左') + 'の基準 ' + current.name
                    : '';
            for (const { key, label, button, option } of buttons) {
                option.hidden = option.disabled = !previous;
                button.disabled = editing;
                if (previous)
                    button.textContent = label + ' ' + rows.filter((row) => matchesUpdate(row, key)).length;
            }
        },
        highlight() {
            for (const { key, button } of buttons)
                button.setAttribute('aria-pressed', String(filter.value === key));
        },
    };
}

export function showUpdate(
    inline: HTMLElement,
    head: HTMLElement,
    row: DisplayRow,
    carry: () => void,
    toggle: () => void,
) {
    const update = row.update!;
    const tag = document.createElement('span');
    tag.className = 'label ' + (row.confirmed ? 'confirmed' : update.needsReview ? 'warn' : 'info');
    tag.textContent = row.confirmed
        ? '確認済み'
        : update.rename
          ? '改名候補'
          : update.needsReview
            ? '原文変更・要確認'
            : { added: '原文に追加', removed: '原文から削除', changed: '原文変更' }[update.kind];
    head.append(tag);
    if (update.previous === undefined && !update.rename) return;
    const line = document.createElement('div');
    line.className = 'old-value line';
    const text = document.createElement('span');
    if (update.rename) {
        text.textContent =
            '旧キー ' + pathText(update.rename.from) + ' の訳　' + printable(update.rename.translation);
        const action = document.createElement('button');
        action.className = 'ui-button';
        action.textContent = '訳を引き継ぐ';
        action.onclick = carry;
        line.append(text, action);
    } else {
        text.textContent = '旧原文　' + printable(update.previous);
        line.append(text);
    }
    if (row.reviewKey) {
        const mark = document.createElement('button');
        mark.className = 'ui-button';
        mark.textContent = row.confirmed ? '確認を取り消す' : '確認済みにする';
        mark.onclick = toggle;
        line.append(mark);
    }
    inline.append(line);
}
