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
const { Doc, History, rowsFor, presets, selectRows } = runInNewContext(bundle + ';editor', {
    TextEncoder,
    TextDecoder,
    URL,
});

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
