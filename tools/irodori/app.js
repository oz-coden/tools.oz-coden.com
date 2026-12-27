'use strict';
(() => {
  const { questions:Q, follow:H, model:F } = edition;
  const profile = createProfile(Q, H, F);
  const el = id => document.getElementById(id);
  const icon = id => `<svg class="ico" aria-hidden="true"><use href="#${id}"/></svg>`;
  const labels = { joint:'じっくりテスト', short:'さくっとテスト' };
  const run = el('run'), modal = el('modal');
  let mode = null, session = null, answers = [], choice = null, previous = null;
  let phase = null, note = false, unsure=false, primary=null;
  const title = document.title;
  const testRoot = el('irodori');
  // Keep generated progress indicators compatible with the site's external-only style policy.
  function updateBars(root) {
    const percent = n => Math.max(0, Math.min(100, Number(n))) + '%';
    for (const bar of root.querySelectorAll('[data-fill]')) {
      const {fill, startAt} = bar.dataset;
      bar.style.width = percent(fill);
      if (startAt !== undefined) bar.style.left = percent(startAt);
    }
  }
  const themeMath=createThemes(themeData,Q);
  const trial=createDecisionViews(Q,icon);
  const views=createThemeViews(themeData,Q,themeMath,icon,trial);
  const inQuestion=()=>['main','verify','topic','trial'].includes(phase);
  let book=null,topicId=null,cursor=null,checks=[];
  function bookPage(name,html,keepPosition=false){
    phase=name;
    run.className=name+(mode==='short'?' short':'');
    run.innerHTML=html;
    updateBars(run);
    el('footer').hidden=['topic','trial'].includes(name);
    const target=keepPosition?el('instructions'):run.querySelector('.screenTitle');
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    if(!keepPosition)window.scrollTo(0,0);
  }
  function clearPicker(){
    previous=null;primary=null;unsure=false;
  }
  function shelf() {
    clearPicker();checks=[];cursor=null;
    bookPage('library',views.library(book,mode));
  }
  function finalPage() {
    if(!book.body&&!book.cards.size&&!book.trial)return reset(null);
    bookPage('done',views.results(book,mode));
  }
  function showCard() {
    clearPicker();checks=[];cursor=null;
    bookPage('themeDone',views.result(book.cards.get(topicId),mode,book.trial));
  }
  function topicQuestion(step,keep=false) {
    cursor=step;
    const t=themeData.themes[topicId];
    bookPage('topic',question({stage:'topic',n:step%2,item:t.items[step],name:t.name,checking:step>=2}),keep);
  }
  function openTopic(j){
    clearPicker();checks=[];
    topicId=j;
    return book.cards.has(j)?showCard():topicQuestion(0);
  }
  function leaveTopic(){
    return book.cards.has(topicId)?showCard():shelf();
  }
  function topicAnswer(pair){
    const j=topicId;
    const current=book.cards.get(j);
    if(cursor<2){
      const pairs=cursor?[...current.pairs,pair]:[pair];
      const estimate=themeMath.predict(book.ctx,j,pairs);
      book.cards.set(j,{j,t:themeData.themes[j],pairs,estimate});
    }else{
      checks.push(pair);
      if(checks.length===1)return topicQuestion(3);
      current.seen=themeMath.observe(j,checks);
      current.checks=checks;
    }
    showCard();
  }

  // A draft never overwrites a completed result until it is submitted.
  let draft=null, origin=null;
  function beginTrial(extend=false){
    clearPicker();
    draft={base:extend?book.trial.base.slice():[],extra:[],plan:extend?book.trial.next:null,extend};
    trialQuestion();
  }
  function trialQuestion(keep=false){
    const {base,extra,plan}=draft;
    const n=plan?extra.length:base.length;
    const item=decisions.items[plan?plan[n]:n];
    const backLabel=n?'1問戻る':plan&&!draft.extend?'4問目に戻る':book.trial?'結果に戻る':origin==='themeDone'?'衝動性に戻る':origin==='home'?'最初へ':'テーマ一覧へ';
    bookPage('trial',question({stage:'trial',item:item.text,n,total:plan?plan.length:4,backLabel,
      name:plan?'特集　別の場面':'特集　試すとき・決めるとき'}),keep);
  }
  function trialAnswer(pair){
    const {base,extra,plan}=draft;
    if(plan){
      extra.push(pair);
      if(extra.length===plan.length)return finishTrial();
    }else{
      base.push(pair);
      if(base.length===4){
        const r=decisions.inspect(base);
        if(!r.next.length)return finishTrial();
        draft.plan=r.next;
        return bookPage('trialOffer',trial.offer(r));
      }
    }
    trialQuestion();
  }
  function finishTrial(){
    book.trial=decisions.inspect(draft.base,draft.extra);
    trialResult();
  }
  function trialResult(){
    clearPicker();draft=null;
    bookPage('trialDone',trial.page(book.trial,origin));
  }
  function cancelTrial(){
    clearPicker();draft=null;
    if(book.trial)return trialResult();
    if(origin==='home')return reset(null);
    if(origin==='themeDone')return showCard();
    shelf();
  }
  function trialBack(){
    if(draft.extra.length)previous=draft.extra.pop();
    else if(draft.extend||!draft.base.length)return cancelTrial();
    else{
      draft.plan=null;
      previous=draft.base.pop();
    }
    trialQuestion();
  }

  function route(initial=false) {
    const study = location.hash === '#research';
    note = study;
    el('research').hidden = !note;
    el('test').hidden = note;
    if (note && !el('research').childElementCount) renderResearch(el('research'),evidence,updateBars);
    const link = note ? 'noteLink' : 'testLink';
    for (const id of ['testLink','noteLink']) {
      if (link === id) el(id).setAttribute('aria-current','page');
      else el(id).removeAttribute('aria-current');
    }
    el('testLink').lastChild.textContent = note && session ? (['done','themeDone','trialDone'].includes(phase) ? '結果に戻る' : 'テストに戻る') : '性格テスト';
    el('footer').hidden = !note && !!session && !['done','library','themeDone','trialDone','trialOffer'].includes(phase);
    document.title = note ? '研究ノート｜いろどり' : title;
    if (modal.open) modal.close();
    if (!initial) {
      const dest = note ? el('research').querySelector('.screenTitle') : session ? run.querySelector('.screenTitle') : el('welcome');
      dest.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }

  function reset(next) {
    origin=null; draft=null;
    book=null;topicId=null;checks=[];cursor=null;
    session = next==='solo'?{finished:true}:next?profile.session(next):null;
    mode = next; unsure=false; primary=null; answers = []; choice = null; previous = null; phase = null;
    el('home').hidden=!!session;
    run.hidden=!session;
    run.replaceChildren();
    el('footer').hidden=!!session;
    if(next==='solo'){
      book={body:null,ctx:themeMath.prepare(),cards:new Map()};
      return shelf();
    }
    if (session) render();
    else {
      window.scrollTo(0,0);
      el('welcome').focus({preventScroll:true});
    }
  }

  function answer(value) {
    if (!session || note || !inQuestion() || modal.open) return;
    if (unsure && primary===null) {
      primary=value;
      render(true);
      return;
    }
    if (unsure && Math.abs(value-primary)!==1) return;
    const pair=unsure?[primary,value]:[value,null];
    if(phase==='trial'){clearPicker();return trialAnswer(pair);}
    if(phase==='topic'){
      clearPicker();
      return topicAnswer(pair);
    }
    session.take(...pair);
    answers.push(pair);
    primary=null; unsure=false;
    previous=null;
    render();
  }

  function goBack() {
    if(unsure){
      if(primary!==null)primary=null;else unsure=false;
      render(true);
      return;
    }
    if(phase==='trial'||phase==='trialOffer')return trialBack();
    if(phase==='topic'){
      if(cursor===3){
        previous=checks.pop();
        return topicQuestion(2);
      }
      return leaveTopic();
    }
    const s=session.snapshot();
    if (s.stage==='done' || !answers.length) return;
    if (s.stage==='verify' && s.count===0) {
      choice=null;
      previous=null;
    } else {
      previous=answers.pop();
    }
    session=profile.session(mode,answers,choice);
    render();
  }

  function select(action) {
    if (phase!=='choose') return;
    choice=action==='manual' ? Number(el('pair').value) : action;
    session.choose(choice);
    previous=null;
    render();
  }

  function question(s) {
    const follow=s.stage==='verify',topic=s.stage==='topic',special=s.stage==='trial';
    const max=special?s.total:topic?2:follow?s.total:mode==='joint'?36:20;
    const min=mode==='joint'?24:4;
    const n=follow?s.count:s.n;
    const notice=special?s.name:topic?s.name+(s.checking?'　・　照合':''):follow?'追加の質問':labels[mode];
    return `<div class="progressHeader row">
          <span>${notice}</span>
          <button class="closeText" data-action="${special?'trial-cancel':topic?'leave-topic':'quit'}">${icon('x')}${special||topic?'閉じる':'中断'}</button>
        </div>
        <div class="progressLine row">
          <span><b>${n+1}</b> 問目</span>
          <span>${special?'全'+max+'問':topic?(s.checking?'照合は全2問':n?'最後の1問':'まずは1問、2問目は任意'):follow?'全'+max+'問':min+'〜'+max+'問で終了'}</span>
        </div>
        <div class="track" role="progressbar" aria-label="回答数" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${n}" aria-valuetext="${n}問回答済み、${follow||special?'全':'最大'}${max}問">
          <i data-fill="${n/max*100}"></i>
        </div>
        <div class="paper quiz">
          <h2 class="screenTitle" tabindex="-1" id="prompt"><span class="sr">${n+1}問目。 </span>${s.item}</h2>
          <div class="how row">
            <span id="instructions" aria-live="polite">${!unsure?'普段の自分に近いものを選択':primary===null?'まず、より近い方を選んでください':'次に、迷った隣の答えを選んでください'}</span>
            <button type="button" aria-pressed="${unsure}" data-action="doubt" aria-keyshortcuts="M">${unsure?'通常に戻す':icon('compare')+'2つで迷う'}</button>
          </div>
          <div class="answers" role="group" aria-labelledby="prompt" aria-describedby="instructions">
          ${Q.choices.map((text,i)=>{
            const old=!unsure&&previous?.[0]===i;
            const alt=!unsure&&previous?.[1]===i;
            const chooseSecond=unsure&&primary!==null;
            const locked=chooseSecond&&Math.abs(primary-i)!==1;
            const active=chooseSecond&&primary===i;
            const suffix=active?'選択済み':old?'前の回答':alt?'迷った答え':'';
            const cls=(old||active?' old':'')+(alt?' oldAlt':'')+(chooseSecond&&!locked?' near':'')+(active?' picked':'');
            return `<button data-value="${i}" class="answer${cls}" aria-keyshortcuts="${i+1}" ${locked?'disabled':''}>
              <span aria-hidden="true">${i+1}</span>${text}${suffix?'<span class="sr">（'+suffix+'）</span>'+icon(alt?'compare':'check'):''}
            </button>`;
          }).join('')}
          </div>
        </div>
        <div class="under row">
          <button class="link" data-action="back" ${special||topic||answers.length||unsure?'':'disabled'}>${icon('redo')}${unsure?'取り消す':special?s.backLabel:topic&&cursor!==3?(cursor?'結果に戻る':'テーマ一覧へ'):follow && !n?'選び直す':'1問戻る'}</button>
          <small>${unsure?'隣り合う2つの答えを残せます':previous?.[1]!=null?'実線が前の回答、点線が迷った答え':previous!==null?'色のついた選択肢が前の回答です':'<span class="keyboard">数字キー 1〜6 で回答　M で迷いを記録</span>'}</small>
        </div>`;
  }

  function endOptions(s) {
    if (!s.nc) {
      const groups=Q.labels.map((label,axis)=>{
        const opts=F.pairs.map(([a,b],i)=>F.meta[a].axis===axis ?
          `<option value="${i}">${F.labels[a]} と ${F.labels[b]}（${F.meta[a].held.length+F.meta[b].held.length}問）</option>`:'');
        return `<optgroup label="${label}">${opts.join('')}</optgroup>`;
      });
      return `<h2 class="screenTitle" tabindex="-1">内訳の予測は保留です</h2>
        <p>今回は、予測を出す基準を超える差が見つかりませんでした。すべての傾向が同じ強さとは限りません。</p>
        <p>気になる組を選ぶと、追加の回答だけで比べられます。</p>
        <div class="actions">
          <label for="pair">比べてみたい内訳</label>
          <div class="select"><select id="pair">${groups.join('')}</select>${icon('step')}</div>
          <button class="btn primary" data-pick="manual">選んだ組に答える</button>
          <button class="link center" data-pick="preview">${mode==='joint'?'5つの点数だけを見る':'ここで終了する'}</button>
        </div>`;
    }
    const targeted=s.sensitive>0 && s.sensitive<s.nc && !s.sameFirst;
    const note=s.marked && s.sensitive ? `<p class="hint">迷った答えを使うと、${s.sensitive}組で予測差が表示の基準を下回る可能性があります。${s.sameFirst?'先頭の1組が該当します。':''}</p>`:'';
    return `<h2 class="screenTitle" tabindex="-1">内訳の候補が${s.nc}組</h2>
      <p>本編の回答から、同じ傾向の中で差がありそうな組を選びました。別の質問で確かめてみますか？</p>
      <p>先入観が入らないように、予測は追加の質問が終わるまで伏せています。</p>
      ${note}
      <div class="actions">
        ${targeted?`<button class="btn primary spaced" data-pick="focus">迷いが影響する${s.sensitive}組だけ <span>＋${s.focus}問</span></button>`:''}
        <button class="btn ${targeted?'outline':'primary'} spaced" data-pick="first">${s.nc>1?'先頭の1組':'この1組'}を確かめる <span>＋${s.first}問</span></button>
        ${s.nc>1?`<button class="btn outline spaced" data-pick="all">${s.nc}組すべて確かめる <span>＋${s.all}問</span></button>`:''}
        <button class="link center" data-pick="preview">追加せずに${s.nc>1?'先頭の予測':'結果'}を見る</button>
      </div>
      <p class="fine">結果を開くと、この比較の照合は追加できません。別のテーマは結果画面から試せます。</p>`;
  }

  function render(keepPosition=false) {
    if(phase==='trial')return trialQuestion(keepPosition);
    if(phase==='topic')return topicQuestion(cursor,keepPosition);
    const s=session.snapshot();
    phase=s.stage;
    run.className=phase+(mode==='short'?' short':'');
    if (phase==='done') {
      book={body:renderResults(session.result(),edition,icon),ctx:session.topicContext(themeMath.prepare),cards:new Map()};
      answers=[];previous=null;choice=null;session={finished:true};
      return finalPage();
    } else if (phase==='choose') {
      run.innerHTML=`<div class="progressHeader row"><span>${labels[mode]}</span><button class="closeText" data-action="quit">${icon("x")}中断</button></div>
        <div class="paper choice"><span class="tag">${icon('check')} 本編 ${s.n}問に回答</span>${endOptions(s)}</div>
        <button class="link under" data-action="back">${icon('redo')}本編に戻る</button>`;
    } else run.innerHTML=question(s);
    updateBars(run);
    run.classList.remove('hoverReady');
    if(keepPosition){
      const instructions=el('instructions');
      instructions.tabIndex=-1;
      instructions.focus({preventScroll:true});
      return;
    }
    const heading=run.querySelector('.screenTitle');
    heading.focus({preventScroll:true});
    window.scrollTo(0,0);
  }

  function dialog(id) {
    const blocks={
      retry:['このテーマをやり直しますか？','<p>このテーマの回答と結果だけを消します。ほかの結果は残ります。</p><div class="actions"><button class="btn primary" data-action="close">結果に戻る</button><button class="btn outline" data-action="redo-topic">このテーマを消してやり直す</button></div>'],
      quit:['テストを中断しますか？',`<p>ここまでの回答を消して、最初の画面に戻ります。</p>
        <div class="actions"><button class="btn primary" data-action="close">テストを続ける</button>
        <button class="btn outline" data-action="reset">回答を消して中断</button></div>`],
      privacy:['回答の取り扱い',`<p>回答の処理はこのページの中で完結します。回答や結果はサーバーに送信せず、Cookieやブラウザの保存領域にも記録しません。</p>
        <p>「研究ノート」を開いても、現在のテストに戻れます。本編の結果が出ると、本編の回答履歴は破棄し、テーマの計算用の値だけを結果と一緒に残します。テーマと特集の回答は結果を見返すためにこのページ内に保持します。再読み込みや消去で回答と結果は消えます。</p>
        <p>印刷やPDF保存を選ぶと、結果は手元に残ります。記事と参考文献はリンクを開いたときに接続します。サイトの表示設定とアクセス解析については、ページ下部の「入力データと外部通信」をご覧ください。</p>`],
      help:['使い方',`<p>普段の自分を思い浮かべて、1問ずつ6つの選択肢から選びます。正解や不正解はありません。</p>
        <h3>2つの答えで迷ったら？</h3>
        <p>「2つで迷う」を押して、より近い答え、次に迷った隣の答えを選びます。パソコンでは M キーでも切り替えられます。うっかり先に選んだら「1問戻る」でやり直せます。</p>
        <p>最初に選んだ答えで次の質問と予測を決めます。迷った答えは、その人に実際に出した質問と比較する組を固定して、得点がどこまで動くかを調べるために使います。出題順を変えてやり直した結果や、統計的な信頼区間ではありません。</p>
        <h3>どちらを選べばいい？</h3>
        <p>初めてなら「じっくり」がおすすめです。協調性・勤勉性・感情の揺れ・外向性・開放性の5つと、その内訳を見られます。「さくっと」は内訳だけを比べる短いコースです。</p>
        <h3>どうして質問数が違うの？</h3>
        <p>「じっくり」は回答に合わせて次の質問と終わる時点を変えます。「さくっと」は共通の順番で、予測の差に応じて早めに終わります。</p>
        <h3>内訳はどう確かめるの？</h3>
        <p>例えば同じ勤勉性でも、早めに取りかかることと、身の回りを整えることは別々です。どちらが目立ちそうかを予測してから、希望すれば別の質問で確かめられます。</p>
        <h3>テーマだけでも試せる？</h3>
        <p>最初の画面か、本編の結果から8テーマを選べます。1問で予測を表示し、任意でもう1問、さらに照合用の2問に進めます。テーマの回答は本編の結果に影響しません。</p>
        <p>各テーマの結果にある「このテーマをやり直す」で、そのテーマだけ答え直せます。結果を消すと、本編とテーマ、特集をまとめて消去します。</p>
        <h3>特集はどう違う？</h3>
        <p>新しいことを試す速さと、大きな決断の前に確かめるかを4問で振り返ります。場面によって回答の向きが分かれたときや、迷いで向きが変わるときだけ、任意で1〜2問追加できます。特集は独自の質問で、本編やほかのテーマとは別に集計します。やり直し中に閉じると、直前の結果に戻ります。</p>
        <h3>本編の回答を変えたいときは？</h3>
        <p>「1問戻る」で訂正できます。結果を開くと予測が分かるため、そこからは戻れません。再読み込みすると最初に戻ります。</p>
        <p class="fine">このテストは自己理解のための試作です。医療や適性の判断には使えません。日本語での精度は未検証です。</p>`]
    };
    el('dialogTitle').textContent=blocks[id][0];
    el('dialogBody').innerHTML=blocks[id][1];
    modal.showModal();
    modal.scrollTop=0;
  }

  run.addEventListener('pointermove',event=>{
    if (event.pointerType==='mouse' && (event.movementX || event.movementY)) run.classList.add('hoverReady');
  });
  testRoot.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || button.disabled) return;
    const d=button.dataset;
    if (d.start) return reset(d.start);
    if(d.theme!==undefined && phase==='library')return openTopic(+d.theme);
    if (d.value!==undefined) return answer(+d.value);
    if (d.pick) return select(d.pick);
    switch (d.action) {
      case 'quit': case 'privacy': case 'help': return dialog(d.action);
      case 'close': return modal.close();
      case 'back': return goBack();
      case 'doubt':
        if(!inQuestion())return;
        primary=null; unsure=!unsure;
        return render(true);
      case 'trial-home':
        reset('solo');origin='home';return beginTrial();
      case 'trial-open':
        origin=phase;return book.trial?trialResult():beginTrial();
      case 'trial-retry':return beginTrial();
      case 'trial-cancel':return cancelTrial();
      case 'trial-parent':return showCard();
      case 'trial-extra':return trialQuestion();
      case 'trial-finish':return finishTrial();
      case 'trial-extend':return beginTrial(true);
      case 'return': return finalPage();
      case 'library': return shelf();
      case 'more': return topicQuestion(1);
      case 'check-theme': checks=[];return topicQuestion(2);
      case 'leave-topic': return leaveTopic();
      case 'retry-theme': return dialog('retry');
      case 'redo-topic':
        modal.close();book.cards.delete(topicId);return openTopic(topicId);
      case 'print': return window.print();
      case 'reset': if (modal.open) modal.close(); return reset(null);
    }
  });
  modal.addEventListener('click',event=>{
    if (event.target!==modal) return;
    const {left,right,top,bottom}=modal.getBoundingClientRect();
    if (event.clientX<left || event.clientX>right || event.clientY<top || event.clientY>bottom) modal.close();
  });
  document.addEventListener('keydown',event=>{
    if (event.defaultPrevented || event.isComposing ||
        (event.target!==document.body && !testRoot.contains(event.target)) ||
        document.querySelector('dialog[open]') ||
        event.target.closest('input,textarea,select,[contenteditable]')) return;
    if (event.metaKey || event.altKey || event.ctrlKey || event.repeat || note || modal.open || !inQuestion()) return;
    if(event.key.toLowerCase()==='m' || (event.key==='Escape'&&unsure)){
      event.preventDefault();run.querySelector('[data-action=doubt]').click();return;
    }
    if (/^[1-6]$/.test(event.key)) {
      event.preventDefault();
      answer(Number(event.key)-1);
    }
  });
  window.addEventListener('hashchange',()=>route());
  window.addEventListener('pagehide',()=>{if(modal.open) modal.close(); if(session) reset(null)});
  route(true);
})();
