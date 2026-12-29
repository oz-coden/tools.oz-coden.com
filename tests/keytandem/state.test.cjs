const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { runInNewContext } = require('node:vm');

// Load the browser state layer without DOM, file system, Node globals or a UI framework.
const bundle = buildSync({
    entryPoints: ['tools/keytandem/state.ts'],
    bundle: true,
    write: false,
    platform: 'browser',
    globalName: 'editor',
}).outputFiles[0].text;
const { Glossary, compare, Doc, History, rowsFor, presets, selectRows } = runInNewContext(
    bundle + ';editor',
    {
        TextEncoder,
        TextDecoder,
        URL,
    },
);

test('replacing a document forgets only the closed document, even for identical filenames', () => {
    const a = new Doc('a.yml', 'key: start');
    const b = new Doc('b.yml', 'key: second');
    const replacement = new Doc('b.yml', 'key: fresh');
    const history = new History();
    history.edit(a, ['key'], 'changed');
    history.edit(b, ['key'], 'removed');
    history.move(false);
    assert.ok(history.canRedo);
    history.retain([a, replacement]);
    assert.ok(!history.canRedo);
    history.move(false);
    assert.equal(a.text, 'key: start');
    assert.ok(!a.dirty);
    history.move(true);
    assert.equal(a.text, 'key: changed');
    assert.equal(replacement.text, 'key: fresh');
    history.retain([null, replacement]);
    assert.ok(!history.canUndo);
});

test('a failed edit leaves text, parsed data, changes and redo history intact', () => {
    const doc = new Doc('a.toml', 'x = 1');
    const history = new History();
    history.edit(doc, ['x'], 2);
    history.move(false);
    assert.throws(() => history.edit(doc, ['x'], 1.5), /integer/);
    assert.equal(doc.text, 'x = 1');
    assert.equal(doc.data.get('x'), 1);
    assert.equal(doc.changes().length, 0);
    assert.ok(history.canRedo);
    history.move(true);
    assert.equal(doc.changes()[0].right, 2);
    assert.throws(() => doc.output('properties'), /flat string/);
    assert.equal(doc.output('json').name, 'a.json');
    assert.ok(doc.dirty);
});

test('disabled checks remain filterable, and a single document has no translation diagnostics', () => {
    const first = new Doc('en.JSON', '{"日本語":{"a.b":"{name}"}}');
    const next = new Doc('ja.yml', '{}');
    const single = rowsFor([first, null], presets.translation, 0)[0];
    assert.equal(single.findings.length, 0);
    assert.equal(single.filters.length, 0);
    const row = rowsFor([first, next], { ...presets.translation, missing: 'off' }, 0)[0];
    assert.equal(row.name, '日本語["a.b"]');
    assert.equal(row.findings.length, 0);
    assert.equal(row.filters[0], 'missing');
});

test('search matches both columns, while severity counts respect search and ignore the active filter', () => {
    const en = new Doc('en.json', '{"a":"Hello %s","b":"Hello","extra":"Only"}');
    const ja = new Doc('ja.json', '{"a":"こんにちは","b":"Hello"}');
    const rows = rowsFor([en, ja], presets.translation, 0);
    assert.equal(selectRows(rows, 'HELLO', 'identical').selected[0].name, 'b');
    assert.equal(selectRows(rows, 'こんにちは', 'warn').selected[0].placeholders.missing[0], '%1$s');
    assert.equal(selectRows(rows, 'hello', 'error').counts.warn, 1);
    assert.equal(selectRows(rows, 'hello', 'error').counts.error, 0);
    assert.equal(selectRows(rows, '', 'error').selected[0].name, 'extra');
});

test('source events are independent of left/right, stale keys and type conflicts', () => {
    const before = new Doc('before.json', '{"timer":"5 seconds","gone":"old","x":"was","menu.old":"Exit"}');
    const now = new Doc('now.json', '{"timer":"10 seconds","x":{"title":"New"},"menu.new":"Exit"}');
    const target = new Doc('ja.json', '{"timer":"5秒","x":{"title":"新"},"menu.old":"終了"}');
    for (const side of [0, 1]) {
        const pair = side ? [target, now] : [now, target];
        const rows = rowsFor(pair, presets.translation, side, before);
        const select = (query, filter) => selectRows(rows, query, filter).selected;
        assert.equal(select('', 'updates').length, 5);
        assert.equal(select('5 seconds', 'review')[0].name, 'timer');
        assert.equal(select('', 'missing').length, 1);
        assert.equal(select('gone', 'updates')[0].contextOnly, true);
        assert.equal(select('was', 'review')[0].contextOnly, true);
        assert.equal(select('終了', 'renames')[0].name, '["menu.new"]');
        assert.equal(select('', 'extra').length, 1);
    }
    const history = new History();
    history.commit(target, target.carry(before, now, ['menu.new']));
    assert.equal(target.data.get('menu.new'), '終了');
    assert.ok(!target.data.has('menu.old'));
    history.move(false);
    assert.equal(target.text, target.initial);
    assert.equal(
        rowsFor([now, target], presets.translation, 0).some((r) => r.update),
        false,
    );
});

test('review decisions track the source and translation, with diagnostics independent of approval', () => {
    const old = new Doc('old.lang', 'x=5 seconds');
    const now = new Doc('en.lang', 'x=10 seconds');
    const ja = new Doc('ja.lang', 'x=5秒');
    const history = new History();
    const reviewed = new Set();
    const row = () => rowsFor([ja, now], presets.translation, 1, old, reviewed)[0];
    assert.equal(row().status, 'review');
    history.toggle(reviewed, row().reviewKey);
    assert.equal(row().status, 'translated');
    assert.ok(row().filters.includes('numbers'));
    history.edit(now, ['x'], '12 seconds');
    assert.equal(row().status, 'review');
    history.move(false);
    assert.equal(row().confirmed, true);
    history.edit(ja, ['x'], '　');
    assert.equal(row().status, 'untranslated');
    history.move(false);
    assert.equal(row().confirmed, true);
    history.retain([ja, now]);
    assert.equal(history.canUndo, false);
});

test('incremental edits match full inspection across key ordering, direction and group changes', () => {
    for (const side of [0, 1]) {
        const en = new Doc('en.json', '{"a":"Item","b":"Other","c":"Item","d":"Item","e":"Item"}');
        const ja = new Doc('ja.json', '{"d":"品","b":"他","c":"品","orphan":"余分"}');
        const pair = side ? [ja, en] : [en, ja];
        const glossary = new Glossary([['Item', '品']]);
        const view = compare(pair, presets.translation, side, undefined, new Set(), glossary);
        for (const [key, value] of [
            ['a', '物'],
            ['d', '物'],
            ['c', ''],
            ['c', '物'],
            ['e', '品'],
            ['e', '物'],
        ]) {
            const row = view.rows.find((r) => r.path[0] === key);
            ja.edit([key], value);
            assert.ok(view.updateTarget(row, value));
            const rebuilt = compare(pair, presets.translation, side, undefined, new Set(), glossary);
            assert.deepEqual(view.rows, rebuilt.rows);
        }
    }
});

test('a review candidate enters translation memory only after approval and leaves on re-edit', () => {
    const old = new Doc('before.json', '{"a":"Old","b":"New"}');
    const en = new Doc('en.json', '{"a":"New","b":"New"}');
    const ja = new Doc('ja.json', '{"a":"訳","b":""}');
    const reviewed = new Set();
    const build = () => compare([en, ja], presets.translation, 0, old, reviewed);
    let view = build();
    assert.equal(view.suggestions(view.rows[1]).length, 0);
    reviewed.add(view.rows[0].reviewKey);
    view = build();
    assert.equal(view.suggestions(view.rows[1])[0].text, '訳');
    ja.edit(['a'], '変更');
    view.updateTarget(view.rows[0], '変更');
    assert.equal(view.suggestions(view.rows[1]).length, 0);
    assert.deepEqual(view.rows, build().rows);
});
