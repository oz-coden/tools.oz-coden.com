const cards = Array.from(document.querySelectorAll('.tool-card'));
const query = document.querySelector('#query');
const category = document.querySelector('#category');
const group = card => card.querySelector('.ui-eyebrow').textContent;
for (const name of new Set(cards.map(group))) category.add(new Option(name, name));
const { normalize, words, matches } = window.OzUI;
const searchable = cards.map(card => ({
    card, category: group(card),
    text: normalize([card.textContent, card.getAttribute('href'), card.closest('.ui-entry').dataset.words].join(' '))
}));
function filter() {
    const terms = words(query.value);
    let count = 0;
    for (const { card, category: name, text } of searchable) {
        card.hidden = Boolean(category.value && name !== category.value) || !matches(text, terms);
        if (!card.hidden) count++;
    }
    document.querySelector('#result').textContent = count
        ? count + ' 件のツール' : '該当するツールはありません。検索語や分野を変更してください。';
}
window.OzUI.bindDirectory(filter);
