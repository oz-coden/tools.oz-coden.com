import {
    parse,
    align,
    check,
    setValue,
    presets as defaults,
    levels,
    checkedScalar,
} from '../../vendor/keytandem.mjs';

export const extensions = ['json', 'yaml', 'toml', 'properties'] as const;
export type Format = (typeof extensions)[number];
export type Side = 0 | 1;
export type Scalar = string | number | boolean | null;
export type Value = Scalar | Map<string, Value> | Value[];
export type Rule = keyof typeof labels;
export type Level = 'off' | 'info' | 'warn' | 'error';
export type Row = { path: string[]; left?: Value; right?: Value };
export type Finding = { path: string[]; rule: Rule | 'unchecked'; level: Level };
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
};
export const levelNames = { off: 'オフ', info: '情報', warn: '警告', error: 'エラー' };
export const allRules = Object.keys(labels) as Rule[];
export { levels, align };
export const presets = defaults as Record<string, Record<Rule, Level>>;
const filters = Object.fromEntries(allRules.map((k) => [k, 'info'])) as Record<Rule, Level>;

export function pathText(path: string[]) {
    return path
        .map((p, i) =>
            /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(p) ? (i ? '.' : '') + p : '[' + JSON.stringify(p) + ']',
        )
        .join('');
}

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
    saved: string;
    data: Map<string, Value>;
    constructor(
        readonly name: string,
        public text: string,
    ) {
        const ext = name.split('.').pop()?.toLowerCase();
        this.format = (ext === 'yml' ? 'yaml' : ext) as Format;
        if (!extensions.includes(this.format))
            throw Error('拡張子は .json / .yml / .yaml / .toml / .properties に対応しています。');
        this.data = parse(text, this.format);
        this.saved = this.initial = text;
    }
    replace(next: string) {
        const data = parse(next, this.format);
        this.text = next;
        this.data = data;
    }
    get dirty() {
        return this.saved !== this.text;
    }
}

export function rowsFor(pair: Pair, rules: Record<Rule, Level>, ref: Side) {
    const rows: Row[] = align(pair[0]?.data ?? new Map(), pair[1]?.data ?? new Map());
    const direction = ref === 0 ? 'left' : 'right';
    const paired = pair.every(Boolean);
    return rows.map((row) => ({
        ...row,
        name: pathText(row.path),
        findings: (paired ? check([row], rules, direction) : []) as Finding[],
        filters: paired ? check([row], filters, direction).map((d) => d.rule) : [],
    }));
}

type Step = { doc: Doc; before: string; after: string };
export class History {
    past: Step[] = [];
    future: Step[] = [];
    edit(doc: Doc, path: string[], value: Scalar) {
        const before = doc.text;
        const after = setValue(before, doc.format, path, value);
        if (before === after) return;
        doc.replace(after);
        this.past.push({ doc, before, after });
        if (this.past.length > 30) this.past.shift();
        this.future = [];
    }
    move(redo: boolean) {
        const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
        const step = from.at(-1);
        if (!step) return;
        step.doc.replace(redo ? step.after : step.before);
        from.pop();
        to.push(step);
    }
}
