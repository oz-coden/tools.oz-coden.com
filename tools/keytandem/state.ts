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
    openDocument,
    TranslationMemory,
    Glossary,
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
    Glossary,
    type Suggestion,
    type Term,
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
    glossary: '用語の不一致',
    inconsistent: '表記揺れ',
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
    private session: ReturnType<typeof openDocument>;
    get data(): Mapping {
        return this.session.data;
    }
    get text() {
        return this.session.text;
    }
    edit(path: string[], value: Scalar) {
        this.session.set(path, value);
    }
    constructor(
        readonly name: string,
        text: string,
    ) {
        const format = formatForName(name);
        if (!format) throw Error('対応する拡張子は ' + accept.split(',').join(' / ') + ' です。');
        this.format = format;
        this.session = openDocument(text, this.format);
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
        this.session = openDocument(next, this.format);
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
    missingTerms?: ReturnType<typeof inspectRow>['missingTerms'];
    placeholders?: ReturnType<typeof inspectRow>['placeholders'];
    update?: SourceUpdate;
    contextOnly?: boolean;
    reviewKey?: string;
    confirmed?: boolean;
    status?: TranslationState;
};

export function rowsFor(...args: Parameters<typeof compare>) {
    return compare(...args).rows;
}
export function compare(
    pair: Pair,
    rules: Rules,
    ref: Side,
    previous?: Doc,
    confirmed: ReadonlySet<string> = new Set(),
    glossary = new Glossary(),
) {
    const rows = align(pair[0]?.data ?? new Map(), pair[1]?.data ?? new Map());
    const paired = pair.every(Boolean);
    const updates = new Map<string, SourceUpdate>();
    if (previous && pair[ref]) {
        const target = pair[ref ? 0 : 1]?.data ?? new Map();
        for (const u of reviewUpdates(previous.data, pair[ref]!.data, target))
            updates.set(JSON.stringify(u.path), u);
    }
    const result: DisplayRow[] = rows.map((row) => {
        const id = JSON.stringify(row.path);
        const update = updates.get(id);
        updates.delete(id);
        return { ...row, name: formatPath(row.path), findings: [], filters: [], update };
    });
    const source = ref ? 'right' : 'left',
        target = ref ? 'left' : 'right';
    const memory = new TranslationMemory(result, source);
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
    function inspect(row: DisplayRow) {
        const u = row.update;
        if (u?.needsReview) {
            row.reviewKey = JSON.stringify([
                u.path,
                printable(u.previous),
                printable(u.current),
                printable(u.target),
            ]);
            row.confirmed = confirmed.has(row.reviewKey);
        } else {
            delete row.reviewKey;
            delete row.confirmed;
        }
        if (row.contextOnly) return;
        const details = inspectRow(row, rules, source, memory, glossary);
        row.findings = details.findings;
        row.filters = details.matches;
        row.placeholders = details.placeholders;
        row.missingTerms = details.missingTerms;
        row.status = translationState(row[source], row[target], Boolean(u?.needsReview && !row.confirmed));
    }
    if (paired) for (const row of result) inspect(row);
    // A target edit can affect every translation of the same source. Structural edits
    // and edits of an orphaned rename source require a fresh alignment instead.
    function updateTarget(row: DisplayRow, value: string) {
        if (!paired || row.contextOnly || typeof row[source] !== 'string') return false;
        if (row[target] === undefined) {
            if (previous || row.path.length !== 1 || result.some((r) => r.path.length !== 1)) return false;
            // Newly shared keys move before unique keys; preserve first-document order.
            const byName = new Map(result.map((r) => [r.path[0], r]));
            const ordered = align(pair[0]!.data, pair[1]!.data);
            for (const [index, aligned] of ordered.entries()) result[index] = byName.get(aligned.path[0])!;
        } else if (typeof row[target] !== 'string') return false;
        row[target] = value;
        if (row.update) {
            row.update.target = value;
            row.update.needsReview = row.update.kind === 'changed' && Boolean(value.trim());
        }
        for (const related of memory.refresh(row)) inspect(related);
        return true;
    }
    return {
        rows: result,
        updateTarget,
        suggestions: (row: DisplayRow) => memory.suggestions(row, (r) => r.status === 'translated'),
    };
}

export function readGlossary(text: string) {
    return Glossary.from(parse(text, 'json'));
}
export function glossaryText(glossary: Glossary) {
    return (
        JSON.stringify(Object.fromEntries(glossary.entries.map((t) => [t.source, t.target])), null, 2) + '\n'
    );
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
        const before = doc.text;
        doc.edit(path, value);
        if (doc.text !== before) this.record({ doc, before, after: doc.text });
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
