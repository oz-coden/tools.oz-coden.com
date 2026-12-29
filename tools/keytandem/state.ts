import {
    parse,
    align,
    inspectRow,
    reviewUpdates,
    translationState,
    type TranslationState,
    carryTranslation,
    type SourceUpdate,
    type Row,
    setValue,
    addKey,
    renameKey,
    deleteKey,
    syncMissing,
    createTranslation,
    type Fill,
    checkedScalar,
    formatForName,
    formatPath,
    convert,
    equal,
    extensions,
    type Format,
    type Value,
    type Scalar,
    type Rules,
    type Level,
    type Rule,
    type Mapping,
} from '../../vendor/keytandem/index';

export {
    type SourceUpdate,
    translationProgress,
    formats,
    levels,
    presets,
    formatPath as pathText,
    type Format,
    type Row,
    type Level,
    type Rule,
    type Preset,
    type Fill,
} from '../../vendor/keytandem/index';
export type Side = 0 | 1;
export const accept = extensions.map((ext) => '.' + ext).join(',');
export type Pair = [Doc | null, Doc | null];
export const sides: Side[] = [0, 1];
export const labels = {
    missing: '欠落',
    extra: '対象のみ',
    type: '型違い',
    changed: '値違い',
    empty: '空文字',
    identical: '原文と同じ',
    placeholders: '変数の不一致',
    numbers: '数値の不一致',
    formatCodes: '装飾コードの不一致',
    lineBreaks: '改行数の不一致',
} satisfies Record<Rule, string>;
export const levelNames = { off: 'オフ', info: '情報', warn: '警告', error: 'エラー' } satisfies Record<
    Level,
    string
>;
export const allRules = Object.keys(labels) as Rule[];
export function printable(v: Value | undefined): string {
    if (v === undefined) return '未登録';
    if (Object.is(v, -0)) return '-0';
    if (v instanceof Map)
        return '{' + Array.from(v, ([k, x]) => JSON.stringify(k) + ': ' + printable(x)).join(', ') + '}';
    if (Array.isArray(v)) return '[' + v.map(printable).join(', ') + ']';
    return JSON.stringify(v);
}

export function typed(raw: string, type: string): Scalar {
    if (type === 'string') return raw;
    if (type === 'null') return null;
    if (type === 'boolean') return raw === 'true';
    let n: unknown;
    try {
        n = JSON.parse(raw);
    } catch {}
    if (typeof n !== 'number') throw Error('数値を入力してください。');
    return checkedScalar(n, raw.trim());
}

export class Doc {
    readonly format: Format;
    readonly initial: string;
    saved: string | undefined;
    data: Mapping;
    constructor(
        readonly name: string,
        public text: string,
    ) {
        const format = formatForName(name);
        if (!format) throw Error('対応する拡張子は ' + accept.split(',').join(' / ') + ' です。');
        this.format = format;
        this.data = parse(text, this.format);
        this.saved = this.initial = text;
    }
    template(name: string, mode: Fill) {
        const format = formatForName(name);
        if (!format || /[\\/\u0000-\u001f]/.test(name))
            throw Error('ファイル名と対応する拡張子を指定してください。');
        const next = new Doc(name, createTranslation(this.data, format, mode));
        next.saved = undefined;
        return next;
    }
    carry(previous: Doc, reference: Doc, path: string[]) {
        return carryTranslation(previous.data, reference.data, this.text, this.format, path);
    }
    fillFrom(reference: Doc, mode: Fill) {
        return syncMissing(reference.data, this.text, this.format, mode);
    }
    add(path: string[], value: Scalar) {
        return addKey(this.text, this.format, path, value);
    }
    changeKey(path: string[], action: 'rename' | 'delete', name: string) {
        return action === 'delete'
            ? deleteKey(this.text, this.format, path)
            : renameKey(this.text, this.format, path, name);
    }
    replace(next: string) {
        const data = parse(next, this.format);
        this.text = next;
        this.data = data;
    }
    changes() {
        return align(parse(this.initial, this.format), this.data).filter(
            (row) => row.left === undefined || row.right === undefined || !equal(row.left, row.right),
        );
    }
    output(format: Format) {
        if (format === this.format) return { name: this.name, content: this.text };
        return {
            name: this.name.slice(0, this.name.lastIndexOf('.') + 1) + format,
            content: convert(this.text, this.format, format),
        };
    }
    get dirty() {
        return this.saved !== this.text;
    }
}

export type DisplayRow = Row & {
    name: string;
    findings: ReturnType<typeof inspectRow>['findings'];
    filters: Rule[];
    placeholders?: ReturnType<typeof inspectRow>['placeholders'];
    update?: SourceUpdate;
    contextOnly?: boolean;
    reviewKey?: string;
    confirmed?: boolean;
    status?: TranslationState;
};

export function rowsFor(
    pair: Pair,
    rules: Rules,
    ref: Side,
    previous?: Doc,
    confirmed: ReadonlySet<string> = new Set(),
): DisplayRow[] {
    const rows = align(pair[0]?.data ?? new Map(), pair[1]?.data ?? new Map());
    const paired = pair.every(Boolean);
    const updates = new Map<string, SourceUpdate>();
    if (previous && pair[ref]) {
        const target = pair[ref ? 0 : 1]?.data ?? new Map();
        for (const u of reviewUpdates(previous.data, pair[ref]!.data, target))
            updates.set(JSON.stringify(u.path), u);
    }
    const result: DisplayRow[] = rows.map((row) => {
        const { matches, findings, placeholders } = paired
            ? inspectRow(row, rules, ref === 0 ? 'left' : 'right')
            : { matches: [], findings: [], placeholders: undefined };
        const id = JSON.stringify(row.path);
        const update = updates.get(id);
        updates.delete(id);
        return { ...row, name: formatPath(row.path), findings, filters: matches, placeholders, update };
    });
    // A deleted key can be absent from both active documents. A type change can also
    // collapse several rows at a different depth. Keep these source events read-only.
    for (const update of updates.values()) {
        const { path, current, target } = update;
        result.push({
            path,
            name: formatPath(path),
            left: ref ? target : current,
            right: ref ? current : target,
            update,
            contextOnly: true,
            findings: [],
            filters: [],
        });
    }
    if (paired)
        for (const row of result) {
            const u = row.update;
            if (u?.needsReview) {
                row.reviewKey = JSON.stringify([
                    u.path,
                    printable(u.previous),
                    printable(u.current),
                    printable(u.target),
                ]);
                row.confirmed = confirmed.has(row.reviewKey);
            }
            if (!row.contextOnly)
                row.status = translationState(
                    ref ? row.right : row.left,
                    ref ? row.left : row.right,
                    Boolean(u?.needsReview && !row.confirmed),
                );
        }
    return result;
}

export const updateFilters = {
    updates: '原文の差分',
    review: '要確認',
    confirmed: '確認済み',
    renames: '改名候補',
};
export function matchesUpdate(row: DisplayRow, filter: string) {
    if (filter === 'updates') return Boolean(row.update);
    if (filter === 'review') return Boolean(row.update?.needsReview && !row.confirmed);
    if (filter === 'confirmed') return Boolean(row.confirmed);
    if (filter === 'renames') return Boolean(row.update?.rename);
    return false;
}

export function selectRows(rows: DisplayRow[], search: string, filter: string) {
    const term = search.toLowerCase();
    function contains(value: Value | undefined) {
        if (value === undefined) return false;
        return (typeof value === 'string' ? value : printable(value)).toLowerCase().includes(term);
    }
    const counts = { error: 0, warn: 0, info: 0 };
    const selected = rows.filter((row) => {
        if (
            term &&
            !row.name.toLowerCase().includes(term) &&
            !contains(row.left) &&
            !contains(row.right) &&
            !contains(row.update?.previous) &&
            !contains(row.update?.rename?.translation) &&
            !(row.update?.rename && formatPath(row.update.rename.from).toLowerCase().includes(term))
        )
            return false;
        for (const d of row.findings) counts[d.level]++;
        if (filter === 'all') return true;
        if (filter.startsWith('progress-')) return row.status === filter.slice(9);
        if (Object.hasOwn(updateFilters, filter)) return matchesUpdate(row, filter);
        if (filter === 'issues') return row.findings.some((d) => d.level !== 'info');
        if (Object.hasOwn(counts, filter)) return row.findings.some((d) => d.level === filter);
        return row.filters.includes(filter as Rule);
    });
    return { selected, counts };
}

type Step =
    | { doc: Doc; before: string; after: string }
    | { reviews: Set<string>; key: string; enabled: boolean };
export class History {
    private past: Step[] = [];
    private future: Step[] = [];
    get canUndo() {
        return this.past.length > 0;
    }
    get canRedo() {
        return this.future.length > 0;
    }
    retain(open: Pair) {
        this.past = this.past.filter((step) => 'doc' in step && open.includes(step.doc));
        this.future = this.future.filter((step) => 'doc' in step && open.includes(step.doc));
    }
    edit(doc: Doc, path: string[], value: Scalar) {
        this.commit(doc, setValue(doc.text, doc.format, path, value));
    }
    commit(doc: Doc, after: string) {
        const before = doc.text;
        if (before === after) return;
        doc.replace(after);
        this.record({ doc, before, after });
    }
    toggle(reviews: Set<string>, key: string) {
        const enabled = !reviews.has(key);
        if (enabled) reviews.add(key);
        else reviews.delete(key);
        this.record({ reviews, key, enabled });
    }
    private record(step: Step) {
        this.past.push(step);
        if (this.past.length > 30) this.past.shift();
        this.future = [];
    }
    move(redo: boolean) {
        const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
        const step = from.at(-1);
        if (!step) return;
        if ('doc' in step) step.doc.replace(redo ? step.after : step.before);
        else if (redo === step.enabled) step.reviews.add(step.key);
        else step.reviews.delete(step.key);
        from.pop();
        to.push(step);
    }
}
