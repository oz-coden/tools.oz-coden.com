const cards = Array.from(document.querySelectorAll('.tool-card'));
const query = document.querySelector('#query');
const category = document.querySelector('#category');
const group = card => card.querySelector('.ui-eyebrow').textContent;
for (const name of new Set(cards.map(group))) category.add(new Option(name, name));
const normalize = text => text.normalize('NFKC').toLowerCase();
function filter() {
    const words = normalize(query.value).trim().split(/\s+/);
    let count = 0;
    for (const card of cards) {
        const content = normalize(card.textContent + ' ' + card.getAttribute('href'));
        card.hidden = Boolean(category.value && group(card) !== category.value) ||
            !words.every(word => content.includes(word));
        if (!card.hidden) count++;
    }
    document.querySelector('#result').textContent = count
        ? count + ' 件のツール' : '該当するツールはありません。検索語や分野を変更してください。';
}
function restore() {
    const params = new URLSearchParams(location.hash.slice(1));
    query.value = params.get('q') || '';
    category.value = params.get('group') || '';
    if (category.selectedIndex < 0) category.selectedIndex = 0;
    filter();
}
function update(push) {
    filter();
    if (location.protocol === 'file:') return;
    const url = new URL(location.href);
    const params = new URLSearchParams();
    for (const [key, value] of [['q', query.value], ['group', category.value]]) {
        if (value) params.set(key, value);
    }
    url.hash = params.toString();
    if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](null, '', url);
}
query.addEventListener('input', () => update(false));
category.addEventListener('change', () => update(true));
document.querySelector('#reset').addEventListener('click', () => {
    query.value = category.value = '';
    update(true);
    query.focus();
});
window.addEventListener('popstate', restore);
restore();
document.querySelector('#filters').hidden = false;
