'use strict';
const code = Number(document.querySelector('.play').dataset.code);
const board = document.querySelector('#board');
const controls = document.querySelector('#controls');
const message = document.querySelector('#message');
const reset = document.querySelector('#reset');
const another = document.querySelector('#another');
const levels = JSON.parse(document.querySelector('#levels')?.textContent || '[]');
let finished, timer, move, layout, previousWord;

function shuffle(values) {
    const items = [...values];
    for (let i=items.length-1; i>0; i--) {
        const j = Math.floor(Math.random()*(i+1));
        [items[i],items[j]] = [items[j],items[i]];
    }
    return items;
}

function button(label, action, parent = controls) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'ui-button';
    node.textContent = label;
    node.onclick = () => { if (!finished) action(node); };
    parent.append(node);
    return node;
}
function end(text, win = true) {
    finished = true;
    clearInterval(timer);
    message.toggleAttribute('data-win', win);
    message.toggleAttribute('data-loss', !win);
    message.textContent = (win ? 'クリア！ ' : '失敗。 ') + text;
    document.querySelectorAll('#controls button, #controls input, #board button').forEach(b => b.disabled = true);
    reset.textContent = levels.length ? '同じ面でもう一度' : 'もう一度試す';
    message.focus();
}
function grid(n) {
    board.className = 'grid';
    board.style.setProperty('--n', n);
}
function request() {
    const goal = 'REQUEST';
    let word = '';
    const paint = () => board.textContent = word.padEnd(goal.length,'_').split('').join(' ');
    paint();
    let letters=shuffle(goal).join('');
    while (letters===previousWord || letters===goal) letters=letters.slice(1)+letters[0];
    previousWord=letters;
    for (const ch of letters) button(ch, node => {
        if (ch !== goal[word.length]) {
            message.textContent = '次は '+goal[word.length]+' です。';
            return;
        }
        word += ch;
        node.disabled = true;
        message.textContent = '';
        paint();
        if (word === goal) end('200 OK · リクエストを受け付けました。');
    });
}
function keyGame() {
    const secret = Math.floor(Math.random()*31)+1;
    let lo=1, hi=31, turns=5;
    const input = document.createElement('input');
    input.type='number';
    input.min='1'; input.max='31'; input.value='16';
    input.setAttribute('aria-label','鍵の番号');
    controls.append(input);
    const paint=()=> board.textContent=lo+' 〜 '+hi+'　残り'+turns+'回';
    paint();
    const submit=button('試す',()=>{
        const n = input.valueAsNumber;
        if (!Number.isInteger(n) || n<lo || n>hi) {
            message.textContent='表示された範囲の整数を選んでください。';
            return;
        }
        if (n===secret) {
            board.textContent='鍵の番号 '+secret;
            return end((6-turns)+'回目で解錠できました。');
        }
        if (--turns===0) {
            board.textContent='鍵の番号 '+secret;
            return end('5回以内に解錠できませんでした。',false);
        }
        if (n<secret) lo=n+1;
        else hi=n-1;
        message.textContent=n+(n<secret?' より大きいです。':' より小さいです。');
        input.min=lo; input.max=hi; input.value='';
        paint();
        input.focus();
    });
    input.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing) {
        e.preventDefault();
        if (!e.repeat) submit.click();
    }};
}
function maze() {
    const ice = code===483, vanish = code===410;
    const n=Math.sqrt(layout.length), exit=layout.indexOf('G');
    const walkable=layout.replaceAll('#','').length;
    const gone = new Set();
    let position=0, steps=0;
    grid(n);
    function next(pos,delta) {
        const to=pos+delta;
        if (to<0 || to>=n*n || gone.has(to) || layout[to]==='#') return pos;
        if (Math.abs(delta)===1 && Math.floor(pos/n)!==Math.floor(to/n)) return pos;
        return to;
    }
    function paint() {
        board.replaceChildren();
        for (let i=0;i<n*n;i++) {
            const cell=document.createElement('span');
            const wall=layout[i]==='#';
            cell.className=i===position?'here':i===exit?'exit':wall?'wall':gone.has(i)?'gone':'';
            cell.textContent=i===position?'●':i===exit?(ice?'❄︎':'◎'):gone.has(i)?'×':'';
            if (ice && i===position) {
                cell.textContent='';
                cell.classList.add('freezer');
            }
            cell.setAttribute('role','img');
            cell.setAttribute('aria-label', (Math.floor(i/n)+1)+'行'+(i%n+1)+'列 '+({
                here:ice?'冷凍庫':'現在地',exit:'ゴール',wall:'壁',gone:'通過済み'
            }[cell.classList[0]]||'通路'));
            board.append(cell);
        }
    }
    const directions={ArrowLeft:-1,ArrowUp:-n,ArrowDown:n,ArrowRight:1};
    move=key=>{
        if(finished) return;
        const delta=directions[key];
        let to=next(position,delta);
        if (to===position) { message.textContent='そちらには進めません。'; return; }
        if (ice) while (next(to,delta)!==to) to=next(to,delta);
        if (vanish) gone.add(position);
        position=to;
        steps++;
        paint();
        if (position===exit) {
            if (vanish && gone.size!==walkable-1) return end('まだ足場が残っています。',false);
            return end(steps+'手で到着！ '+(ice?'ここまで来ても、冷やせません。':'出口が見つかりました。'));
        }
        if(vanish && Object.values(directions).every(d=>next(position,d)===position))
            return end('行き止まりです。',false);
        message.textContent=steps+'手目 · '+(Math.floor(position/n)+1)+'行'+(position%n+1)+'列';
    };
    Object.keys(directions).forEach((key,i)=>{
        button('←↑↓→'[i],()=>move(key)).setAttribute('aria-label','左上下右'[i]+'へ');
    });
    message.textContent='矢印キーでも移動できます。';
    paint();
}
function tea() {
    const amount=[0,0], capacity=[3,5];
    let steps=0;
    board.className='pots';
    function paint() {
        board.replaceChildren();
        capacity.forEach((max,i)=>{
            const vessel=document.createElement('div');
            const pot=document.createElement('div');
            pot.className='pot';
            for(let j=max;j>0;j--) {
                const unit=document.createElement('i');
                if(j<=amount[i]) unit.className='full';
                pot.append(unit);
            }
            const label=document.createElement('span');
            label.textContent=amount[i]+' / '+max+' 杯';
            vessel.append(pot,label);
            board.append(vessel);
        });
    }
    function action(label,change) {
        button(label,()=>{
            const before=amount.join();
            change();
            if(before===amount.join()) {message.textContent='量は変わりません。';return;}
            steps++;
            paint();
            if (amount[1]===4) end(steps+'手で4杯分。お茶が入りました。');
            else message.textContent=steps+'手目 · 小 '+amount[0]+' 杯、大 '+amount[1]+' 杯';
        });
    }
    for (const i of [0,1]) {
        const name=['小','大'][i];
        action(name+'を満たす',()=>amount[i]=capacity[i]);
        action(name+'を空にする',()=>amount[i]=0);
        action(i?'大 → 小':'小 → 大',()=>{
            const j=1-i, poured=Math.min(amount[i],capacity[j]-amount[j]);
            amount[i]-=poured;
            amount[j]+=poured;
        });
    }
    paint();
}
function timing() {
    const rhythm=code===429;
    let last=null, hits=0;
    board.textContent=rhythm?'0 / 3':'0.00 秒';
    button('スタート',node=>{
        const now=performance.now();
        if (last===null) {
            last=now;
            node.textContent=rhythm?'送る':'ストップ';
            if (!rhythm) timer=setInterval(()=>{
                const t=(performance.now()-last)/1000;
                board.textContent=t<2?t.toFixed(2)+' 秒':'?.?? 秒';
                if (t>=2) clearInterval(timer);
            },30);
            return;
        }
        const ms=now-last;
        if (!rhythm) {
            board.textContent=(ms/1000).toFixed(2)+' 秒';
            const ok=Math.abs(ms-5000)<=300;
            return end(ok?'間に合いました！':ms<5000?'少し早かったようです。':'タイムアウト！',ok);
        }
        last=now;
        const good=ms>=1000 && ms<=2000;
        hits=good?hits+1:0;
        board.textContent=hits+' / 3';
        message.textContent=(ms/1000).toFixed(2)+' 秒 · '+(good?'その調子！':ms<1000?'速すぎます。':'もう少し早く。');
        if(hits===3) end('すべてのリクエストを受け付けました。');
    });
}
function servers() {
    grid(3);
    const on=Array(9).fill(true);
    let steps=0;
    function toggle(i) {
        on.forEach((value,j)=>{
            if(Math.abs(i%3-j%3)+Math.abs(Math.floor(i/3)-Math.floor(j/3))<=1) on[j]=!value;
        });
    }
    [0,4,7].forEach(toggle);
    const cells=on.map((_,i)=>button('',()=>{
        toggle(i);
        steps++;
        paint();
        if(on.every(Boolean)) end(steps+'手で全台復旧！');
    },board));
    function paint() {
        cells.forEach((cell,i)=>{
            cell.textContent=on[i]?'ON':'OFF';
            cell.setAttribute('aria-pressed',String(on[i]));
            cell.setAttribute('aria-label',(i+1)+'号機');
        });
        message.textContent=on.filter(Boolean).length+' / 9 台が稼働中';
    }
    paint();
}
function maintenance() {
    const tasks=['点検','交換','清掃','再起動'];
    const order=shuffle(tasks);
    let index=0;
    board.textContent=order.join(' → ');
    button('覚えた',()=>{
        controls.replaceChildren();
        board.textContent='0 / 4';
        for (const task of tasks) button(task,node=>{
            if (task!==order[index]) {
                board.textContent=order.join(' → ');
                return end('次は「'+order[index]+'」でした。',false);
            }
            node.disabled=true;
            board.textContent=++index+' / 4';
            if (index===order.length) end('メンテナンス完了。営業を再開しました。');
            else message.textContent=task+'完了。次の作業は？';
        });
        controls.firstElementChild.focus();
    });
}
function start(change=false) {
    if (levels.length && (!layout || change)) {
        const choices=levels.filter(item=>item!==layout);
        layout=choices[Math.floor(Math.random()*choices.length)];
        another.hidden=false;
    }
    clearInterval(timer);
    finished=false;
    move=null;
    board.replaceChildren();
    board.className='';
    controls.replaceChildren();
    message.textContent='';
    message.removeAttribute('data-win');
    message.removeAttribute('data-loss');
    reset.hidden=false;
    reset.textContent=levels.length?'同じ面をやり直す':'やり直す';
    const run={400:request,403:keyGame,404:maze,410:maze,418:tea,429:timing,483:maze,500:servers,503:maintenance,504:timing};
    run[code]();
}
document.addEventListener('keydown',e=>{
    if(!move || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('select,input,textarea')) return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault();
        move(e.key);
    }
});
reset.onclick=another.onclick=e=>{
    start(e.currentTarget===another);
    document.querySelector('#board button, #controls input, #controls button')?.focus({preventScroll:true});
};
start();
