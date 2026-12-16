const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { convertBatch, inferId } = require('../../tools/minecraft-datapack-to-kubejs/converter.js');
const source = (data, name = 'recipe.json', id = '') => ({ name, id, text: JSON.stringify(data) });
const shaped = { type: 'minecraft:crafting_shaped', pattern: [' P ', ' P '], key: { P: { tag: 'minecraft:planks' } }, result: { item: 'minecraft:stick', count: 4 } };
const plain = { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:oak_log' }], result: { item: 'minecraft:oak_planks', count: 4 } };
function run(code) {
    const calls = [];
    const event = {};
    for (const method of ['custom', 'shaped', 'shapeless']) event[method] = (...args) => {
        const call = { method, args: JSON.parse(JSON.stringify(args)) };
        calls.push(call);
        return { id(id) { call.id = id; return this; } };
    };
    event.remove = filter => { calls.push({ method: 'remove', filter: JSON.parse(JSON.stringify(filter)) }); };
    const sandbox = { ServerEvents: { recipes: callback => callback(event) }, onEvent: (name, callback) => { assert.equal(name, 'recipes'); callback(event); } };
    vm.runInNewContext(code, sandbox, { timeout: 1000 });
    assert.equal(sandbox.pwned, undefined);
    return calls;
}
test('shaped output retains count, pattern, tags and an explicit generated ID', () => {
    const converted = convertBatch([source(shaped)]);
    assert.equal(converted.successful, 1);
    assert.deepEqual(run(converted.code), [{ method: 'shaped', args: ['4x minecraft:stick', [' P ', ' P '], { P: '#minecraft:planks' }], id: 'kubejs:converted/recipe' }]);
});
test('shapeless supports modern result IDs and string ingredients', () => {
    const data = { type: 'minecraft:crafting_shapeless', ingredients: ['minecraft:oak_log', '#minecraft:planks'], result: { id: 'minecraft:stick', count: 2 } };
    assert.deepEqual(run(convertBatch([source(data)]).code)[0].args, ['2x minecraft:stick', ['minecraft:oak_log', '#minecraft:planks']]);
});
test('alternative ingredients are preserved rather than dropped', () => {
    const data = { ...plain, ingredients: [[{ item: 'minecraft:oak_log' }, { tag: 'minecraft:logs' }]] };
    const converted = convertBatch([source(data)]);
    assert.equal(converted.results[0].kind, 'custom');
    assert.deepEqual(run(converted.code)[0].args[0], data);
});
test('metadata and components force lossless custom output', () => {
    for (const data of [{ ...shaped, category: 'misc', group: 'sticks', show_notification: false }, { ...plain, result: { id: 'minecraft:stick', count: 1, components: { 'minecraft:custom_name': '特別な棒' } } }]) {
        const converted = convertBatch([source(data)]);
        assert.equal(converted.results[0].kind, 'custom');
        assert.deepEqual(run(converted.code)[0].args[0], data);
    }
});
test('mod recipes, cooking fields and raw custom mode retain their JSON values', () => {
    for (const data of [{ type: 'example:machine', input: { fluid: 'minecraft:water', amount: 1000 }, temperature: 1500, results: [{ item: 'minecraft:diamond', chance: 0.5 }] }, { type: 'minecraft:smelting', ingredient: { item: 'minecraft:raw_iron' }, result: 'minecraft:iron_ingot', experience: 0.7, cookingtime: 200 }, plain]) {
        assert.deepEqual(run(convertBatch([source(data)], { format: 'custom' }).code)[0].args[0], data);
    }
});
test('conditions stay in the output with a compatibility warning', () => {
    const data = { ...plain, 'neoforge:conditions': [{ type: 'neoforge:mod_loaded', modid: 'example' }] };
    const converted = convertBatch([source(data)]);
    assert.match(converted.results[0].notes.join(' '), /条件/);
    assert.deepEqual(run(converted.code)[0].args[0], data);
});
test('replacement requires an original ID and only removes that ID', () => {
    assert.equal(convertBatch([source(plain)], { replace: true }).successful, 0);
    const converted = convertBatch([source(plain, 'pack/data/example/recipes/crafting/planks.json')], { replace: true });
    const calls = run(converted.code);
    assert.deepEqual(calls[0], { method: 'remove', filter: { id: 'example:crafting/planks' } });
    assert.equal(calls[1].id, 'example:crafting/planks');
    assert.equal(run(convertBatch([source(plain)]).code).some(call => call.method === 'remove'), false);
});
test('both datapack recipe directory spellings infer IDs and preserve subdirectories', () => {
    assert.equal(inferId('pack/data/example/recipes/crafting/a.json'), 'example:crafting/a');
    assert.equal(inferId('pack/data/example/recipe/crafting/a.json'), 'example:crafting/a');
    assert.equal(inferId('recipe.json'), '');
    assert.equal(inferId('pack/data/example/loot_tables/a.json'), '');
    assert.equal(inferId('pack/data/example/recipe/../a.json'), '');
});
test('duplicate IDs invalidate every conflicting recipe instead of silently overwriting one', () => {
    const converted = convertBatch([source(plain, 'same.json'), source(plain, 'same.json'), source(plain, 'other.json')]);
    assert.equal(converted.successful, 1);
    assert.equal(converted.failed, 2);
    assert.equal(converted.results[0].code, undefined);
    assert.equal(run(converted.code).length, 1);
});
test('malformed JSON and missing type do not emit executable placeholder code', () => {
    for (const text of ['{', 'null', '[]', '{}', '{"type":12}']) {
        const converted = convertBatch([{ name: 'bad.json', text }]);
        assert.equal(converted.code, '');
        assert.equal(converted.results[0].ok, false);
    }
    assert.equal(convertBatch([{ name: 'bom.json', text: '\uFEFF' + JSON.stringify(plain) }]).successful, 1);
});
test('file names, strings and Unicode separators cannot inject generated JavaScript', () => {
    const data = { type: 'example:custom', value: '\"});globalThis.pwned=1;//\u2028\u2029' };
    const name = 'x\n});globalThis.pwned=1;//\u2028.json';
    assert.deepEqual(run(convertBatch([source(data, name)]).code)[0].args[0], data);
    assert.equal(convertBatch([source(plain, 'ok.json', 'x:y\");globalThis.pwned=1;')]).successful, 0);
});
test('__proto__ stays an own JSON key without changing object prototypes', () => {
    const text = '{"type":"example:custom","__proto__":{"pwned":true},"nested":{"__proto__":"value"}}';
    const data = run(convertBatch([{ name: 'proto.json', text }]).code)[0].args[0];
    assert.equal(Object.hasOwn(data, '__proto__'), true);
    assert.equal(Object.hasOwn(data.nested, '__proto__'), true);
    assert.equal({}.pwned, undefined);
    assert.deepEqual(data, JSON.parse(text));
});
test('legacy events execute the same converted recipe calls', () => {
    const converted = convertBatch([source(plain)], { api: 'legacy' });
    assert.match(converted.code, /^onEvent\("recipes"/);
    assert.deepEqual(run(converted.code), run(convertBatch([source(plain)]).code));
});
test('resource bounds and unsafe integers fail explicitly', () => {
    assert.equal(convertBatch([{ name: 'large.json', text: ' '.repeat(1024 * 1024 + 1) }]).successful, 0);
    assert.throws(() => convertBatch(Array(201).fill(source(plain))), /200/);
    assert.throws(() => convertBatch([source(plain)], { namespace: 'INVALID' }), /名前空間/);
    assert.equal(convertBatch([source({ type: 'example:custom', value: Number.MAX_SAFE_INTEGER + 1 })]).successful, 0);
    let nested = {};
    for (let i = 0; i < 101; i++) nested = { next: nested };
    assert.equal(convertBatch([source({ type: 'example:custom', nested })]).successful, 0);
});
