(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.RecipeConverter = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
    'use strict';
    const limits = Object.freeze({ files: 200, fileBytes: 1024 * 1024, totalBytes: 10 * 1024 * 1024, depth: 100, nodes: 50000 });
    const namespacePattern = /^[a-z0-9_.-]+$/;
    const resourcePattern = /^[a-z0-9_.-]+:[a-z0-9/._-]+$/;
    const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
    const quote = value => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    function resourceId(id) {
        return typeof id === 'string' && resourcePattern.test(id) && !id.split(':')[1].split('/').some(part => !part || part === '.' || part === '..');
    }
    function inferId(path) {
        const match = String(path).replace(/\\/g, '/').match(/(?:^|\/)data\/([^/]+)\/recipes?\/(.+)\.json$/i);
        const id = match ? match[1] + ':' + match[2] : '';
        return resourceId(id) ? id : '';
    }
    function generatedId(source, namespace) {
        const original = source.id || inferId(source.name);
        const path = original ? original.replace(':', '/') : String(source.name).replace(/\\/g, '/').split('/').pop().replace(/\.json$/i, '').toLowerCase().replace(/[^a-z0-9_.-]/g, '_');
        const id = namespace + ':converted/' + (path && path !== '.' && path !== '..' ? path : 'recipe');
        if (!resourceId(id)) throw new Error('生成IDを作れません。元のレシピIDを指定してください。');
        return id;
    }
    function inspect(data) {
        const pending = [{ value: data, depth: 0 }];
        let nodes = 0;
        let proto = false;
        let conditional = false;
        while (pending.length) {
            const { value, depth } = pending.pop();
            if (++nodes > limits.nodes || depth > limits.depth) throw new Error('JSONの構造が大きすぎるか、深すぎます（5万要素・深さ100まで）。');
            if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) throw new Error('JavaScriptで正確に扱えない数値が含まれています。');
            if (value && typeof value === 'object') {
                const entries = Object.entries(value);
                if (pending.length + entries.length > limits.nodes) throw new Error('JSONの要素数が多すぎます（5万要素まで）。');
                for (const [key, child] of entries) {
                    if (key === '__proto__') proto = true;
                    if (['conditions', 'forge:conditions', 'neoforge:conditions', 'fabric:load_conditions'].includes(key)) conditional = true;
                    pending.push({ value: child, depth: depth + 1 });
                }
            }
        }
        return { proto, conditional };
    }
    function parse(text) {
        if (typeof text !== 'string') throw new Error('ファイルの読み込みに失敗しました。');
        if (text.length > limits.fileBytes || new TextEncoder().encode(text).length > limits.fileBytes) throw new Error('JSONは1ファイル1 MiB以内にしてください。');
        let data;
        try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
        catch (_) { throw new Error('JSONを解析できません。コメントや末尾のカンマがないか確認してください。'); }
        if (!object(data) || typeof data.type !== 'string' || !resourceId(data.type.includes(':') ? data.type : 'minecraft:' + data.type)) throw new Error('レシピのtypeがあるJSONオブジェクトを指定してください。');
        const flags = inspect(data);
        return { data, flags };
    }
    const only = (value, keys) => Object.keys(value).every(key => keys.includes(key));
    function itemId(value, tag = false) {
        if (typeof value !== 'string') return null;
        const marker = tag && value.startsWith('#') ? '#' : '';
        const id = marker ? value.slice(1) : value;
        return resourceId(id) ? marker + id : null;
    }
    function ingredient(value) {
        if (typeof value === 'string') return itemId(value, true);
        if (!object(value)) return null;
        if (only(value, ['item']) && own(value, 'item')) return itemId(value.item);
        if (only(value, ['tag']) && own(value, 'tag')) { const id = itemId(value.tag); return id ? '#' + id : null; }
        return null;
    }
    function output(value) {
        if (typeof value === 'string') { const id = itemId(value); return id ? quote(id) : null; }
        if (!object(value) || !only(value, ['item', 'id', 'count']) || (own(value, 'item') === own(value, 'id'))) return null;
        const id = itemId(value.item || value.id);
        const count = own(value, 'count') ? value.count : 1;
        return id && Number.isInteger(count) && count >= 1 && count <= 64 ? quote(count === 1 ? id : count + 'x ' + id) : null;
    }
    function shorthand(data) {
        const result = output(data.result);
        if (!result) return null;
        if (data.type === 'minecraft:crafting_shaped' && only(data, ['type', 'pattern', 'key', 'result'])) {
            if (!Array.isArray(data.pattern) || !data.pattern.length || data.pattern.length > 3 || !object(data.key)) return null;
            const width = typeof data.pattern[0] === 'string' ? data.pattern[0].length : 0;
            if (width < 1 || width > 3 || !data.pattern.every(row => typeof row === 'string' && row.length === width)) return null;
            const symbols = new Set(data.pattern.join('').replace(/ /g, ''));
            if (!symbols.size || Object.keys(data.key).length !== symbols.size) return null;
            const keys = [];
            for (const [symbol, value] of Object.entries(data.key)) {
                const parsed = ingredient(value);
                if (symbol.length !== 1 || !symbols.has(symbol) || !parsed) return null;
                keys.push(`${quote(symbol)}: ${quote(parsed)}`);
            }
            return `event.shaped(${result}, ${quote(data.pattern)}, { ${keys.join(', ')} })`;
        }
        if (data.type === 'minecraft:crafting_shapeless' && only(data, ['type', 'ingredients', 'result'])) {
            if (!Array.isArray(data.ingredients) || !data.ingredients.length || data.ingredients.length > 9) return null;
            const ingredients = data.ingredients.map(ingredient);
            return ingredients.every(value => value !== null) ? `event.shapeless(${result}, ${quote(ingredients)})` : null;
        }
        return null;
    }
    function wrap(bodies, api = 'modern') {
        const start = api === 'legacy' ? 'onEvent("recipes", event => {' : 'ServerEvents.recipes(event => {';
        return start + '\n' + bodies.map(body => body.split('\n').map(line => '    ' + line).join('\n')).join('\n\n') + '\n});\n';
    }
    function convertBatch(sources, options = {}) {
        if (!Array.isArray(sources) || sources.length > limits.files) throw new Error('一度に変換できるのは200ファイルまでです。');
        const namespace = options.namespace === undefined ? 'kubejs' : options.namespace;
        if (!options.replace && !namespacePattern.test(namespace)) throw new Error('追加時の名前空間には小文字の英数字・_・.・-を指定してください。');
        const total = sources.reduce((sum, source) => sum + (typeof source.text === 'string' ? new TextEncoder().encode(source.text).length : 0), 0);
        if (total > limits.totalBytes) throw new Error('入力の合計は10 MiB以内にしてください。');
        const results = sources.map((source, index) => {
            try {
                if (source.error) throw new Error(source.error);
                const originalId = source.id || inferId(source.name);
                if (originalId && !resourceId(originalId)) throw new Error('元のレシピIDはnamespace:pathの形式で指定してください。');
                if (options.replace && !originalId) throw new Error('置換には元のレシピIDが必要です。フォルダーから読み込むか、IDを入力してください。');
                const { data, flags } = parse(source.text);
                const id = options.replace ? originalId : generatedId({ ...source, id: originalId }, namespace);
                const concise = options.format === 'custom' ? null : shorthand(data);
                const json = quote(data);
                // JSON.parse preserves own __proto__ keys; an object literal would change their semantics.
                const expression = concise || `event.custom(${flags.proto ? 'JSON.parse(' + quote(json) + ')' : JSON.stringify(data, null, 2).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')})`;
                const lines = ['// Source: ' + quote(String(source.name)), ...(options.replace ? ['event.remove({ id: ' + quote(originalId) + ' });'] : []), expression + '.id(' + quote(id) + ');'];
                const body = lines.join('\n');
                const notes = [];
                if (!concise && options.format !== 'custom') notes.push('JSONの追加情報や未対応の構造を保持するためevent.customを使用しました。');
                if (flags.conditional) notes.push('条件付きJSONです。条件の実行可否はKubeJS・ローダー・Mod環境で確認してください。');
                const base = String(source.name).replace(/\\/g, '/').split('/').pop().replace(/\.json$/i, '').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 100) || 'recipe';
                return { index, ok: true, id, originalId, kind: concise ? (data.type.endsWith('_shaped') ? 'shaped' : 'shapeless') : 'custom', notes, body, code: wrap([body], options.api), filename: `converted_${String(index + 1).padStart(3, '0')}_${base}.js` };
            } catch (error) { return { index, ok: false, error: error.message }; }
        });
        const ids = new Map();
        for (const result of results.filter(result => result.ok)) ids.set(result.id, (ids.get(result.id) || 0) + 1);
        for (const result of results) {
            if (result.ok && ids.get(result.id) > 1) {
                result.ok = false;
                result.error = '生成IDが重複しています。元のレシピIDを指定して区別してください: ' + result.id;
                delete result.body;
                delete result.code;
            }
        }
        const valid = results.filter(result => result.ok);
        return { results, code: valid.length ? wrap(valid.map(result => result.body), options.api) : '', successful: valid.length, failed: results.length - valid.length };
    }
    return Object.freeze({ limits, inferId, resourceId, convertBatch });
});
