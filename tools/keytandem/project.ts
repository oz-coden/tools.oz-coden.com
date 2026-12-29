import {
    Doc,
    Glossary,
    presets,
    levels,
    allRules,
    rowsFor,
    type Pair,
    type Side,
    type Rule,
    type Level,
    type Preset,
} from './state';

interface Workspace {
    pair: Pair;
    previous?: Doc;
    ref: Side;
    confirmed: Set<string>;
    glossary: Glossary;
    rules: Record<Rule, Level>;
    preset: Preset;
    filter: string;
    query: string;
    page: number;
}
function snapshot(doc: Doc | null | undefined) {
    return doc ? { name: doc.name, text: doc.text, dirty: doc.dirty } : null;
}

export function saveProject(state: Workspace) {
    const { pair, ref, previous, confirmed } = state;
    if (!pair[ref]) throw Error('ファイルを開いてください。');
    // Discard stale acknowledgements, including text from revisions no longer visible.
    const active = rowsFor(pair, state.rules, ref, previous, confirmed)
        .filter((r) => r.confirmed)
        .map((r) => r.reviewKey);
    return JSON.stringify({
        ...state,
        glossary: state.glossary.entries.map((t) => [t.source, t.target]),
        kind: 'KeyTandem',
        version: 1,
        pair: pair.map(snapshot),
        previous: snapshot(previous),
        confirmed: active,
    });
}

function invalid(): never {
    throw Error('作業ファイルの形式またはバージョンが不正です。');
}
function restore(value: unknown) {
    if (value === null) return null;
    if (
        !value ||
        typeof value !== 'object' ||
        !('name' in value) ||
        typeof value.name !== 'string' ||
        /[\\/\u0000-\u001f]/.test(value.name) ||
        !('text' in value) ||
        typeof value.text !== 'string' ||
        !('dirty' in value) ||
        typeof value.dirty !== 'boolean'
    )
        return invalid();
    const doc = new Doc(value.name, value.text);
    if (value.dirty) doc.saved = undefined;
    return doc;
}
export function openProject(text: string): Workspace {
    const data = JSON.parse(text);
    if (
        !data ||
        data.kind !== 'KeyTandem' ||
        data.version !== 1 ||
        !Array.isArray(data.pair) ||
        data.pair.length !== 2 ||
        (data.ref !== 0 && data.ref !== 1) ||
        !data.pair[data.ref] ||
        !Array.isArray(data.confirmed) ||
        !data.confirmed.every((item: unknown) => typeof item === 'string') ||
        !['translation', 'config'].includes(data.preset) ||
        !data.rules ||
        typeof data.rules !== 'object' ||
        typeof data.filter !== 'string' ||
        typeof data.query !== 'string' ||
        !Number.isSafeInteger(data.page) ||
        data.page < 0
    )
        return invalid();
    const pair: Pair = [restore(data.pair[0]), restore(data.pair[1])];
    const previous = restore(data.previous) ?? undefined;
    const preset: Preset = data.preset;
    const rules: Record<Rule, Level> = { ...presets[preset] };
    for (const rule of allRules) {
        if ((rule === 'glossary' || rule === 'inconsistent') && !(rule in data.rules)) continue;
        if (!levels.includes(data.rules[rule])) return invalid();
        rules[rule] = data.rules[rule];
    }
    const entries = data.glossary === undefined ? [] : data.glossary;
    if (
        !Array.isArray(entries) ||
        !entries.every(
            (pair: unknown) =>
                Array.isArray(pair) &&
                pair.length === 2 &&
                pair.every((v) => typeof v === 'string' && !v.includes('\r')),
        )
    )
        return invalid();
    const glossary = new Glossary(entries);
    const confirmed = new Set<string>(data.confirmed);
    const active = rowsFor(pair, rules, data.ref, previous, confirmed)
        .filter((row) => row.confirmed)
        .map((r) => r.reviewKey!);
    return {
        pair,
        previous,
        glossary,
        confirmed: new Set(active),
        ref: data.ref,
        rules,
        preset,
        filter: data.filter,
        query: data.query,
        page: data.page,
    };
}
