'use strict';
const input = document.querySelector('#text-input');
const speed = document.querySelector('#reading-speed');
const undo = document.querySelector('#undo-clear');
const clear = document.querySelector('#clear');
let previous = '';
let characters = 0;

function updateTime() {
    const rate = speed.valueAsNumber;
    const valid = speed.validity.valid;
    speed.setAttribute('aria-invalid', String(!valid));
    const seconds = valid ? Math.ceil(characters * 60 / rate) : 0;
    document.querySelector('#count-reading-time').textContent = !valid ? '速度を確認' :
        !seconds ? '0秒' : seconds < 60 ? `約 ${seconds}秒` :
        `約 ${Math.floor(seconds / 60)}分 ${seconds % 60}秒`;
}

function updateCounts() {
    const text = input.value;
    let all = 0, lines = text ? 1 : 0, paragraphs = 0, sentences = 0, punctuation = 0;
    let columns = 0, rows = 0, inParagraph = false, inSentence = false;
    characters = 0;
    // Iterate over code points without building intermediate arrays of characters or lines.
    for (const ch of text) {
        if (ch === '\n') {
            rows += Math.max(1, Math.ceil(columns / 20));
            columns = 0;
            lines++;
            inParagraph = false;
            continue;
        }
        all++;
        columns++;
        if (/\s/u.test(ch)) continue;
        characters++;
        if (!inParagraph) paragraphs++;
        inParagraph = true;
        if ('、。，．,.'.includes(ch)) punctuation++;
        if ('。.！!？?．'.includes(ch)) inSentence = false;
        else {
            if (!inSentence) sentences++;
            inSentence = true;
        }
    }
    if (text) rows += Math.max(1, Math.ceil(columns / 20));
    const counts = { 'chars-all': all, chars: characters, lines, paragraphs, sentences, punctuation,
        manuscript: Math.ceil(rows / 20) + '枚' };
    for (const [key, value] of Object.entries(counts))
        document.getElementById('count-' + key).textContent = value;
    clear.disabled = !text;
    undo.hidden = !previous;
    updateTime();
}
function clearText() {
    if (!input.value) return;
    previous = input.value;
    input.value = '';
    updateCounts();
    input.focus();
}
clear.onclick = clearText;
undo.onclick = () => {
    input.value = previous;
    previous = '';
    updateCounts();
    input.focus();
};
input.oninput = () => { previous = ''; updateCounts(); };
input.onkeydown = event => {
    if (event.key === 'Escape' && !event.isComposing) clearText();
};
speed.oninput = updateTime;
updateCounts();
