'use strict';
function createThemeViews(data,Q,math,icon,trial) {
  const {themes,metrics}=data;
  const shapes={
    speak:'<path d="M19 3.5H9A5.5 5.5 0 0 0 3.5 9v5c0 3 2 5.5 5.5 5.5v5l6-5H19a6 6 0 0 0 6-6V9c0-3-2.5-5.5-6-5.5Z"/><path fill="currentColor" stroke="none" d="M14 16C4 10 12 5 14 9c2-4 10 1 0 7Z"/>',
    wind:'<path d="M4 9h12a3.5 3.5 0 1 0-3.4-4.4M2 14h20a3.5 3.5 0 1 0-3.3-4.5M6 19h10a3.5 3.5 0 1 1-3.4 4.5"/>',
    bolt:'<path d="m16 2-12 14h9l-1.5 10L24 11h-9z" fill="currentColor" fill-opacity=".18"/>',
    palette:'<path d="M14 3a11 11 0 1 0 0 22c5 0 0-4.3 2-6s9 1 9-5C25 7 20 3 14 3Z"/><g fill="currentColor" stroke="none"><circle cx="8" cy="14" r="1.8"/><circle cx="11" cy="9" r="1.8"/><circle cx="16" cy="8.5" r="1.8"/><circle cx="20" cy="12" r="1.8"/></g>',
    cup:'<path d="M4 10h16v6a7.5 7.5 0 0 1-7.5 7.5h-1A7.5 7.5 0 0 1 4 16ZM20 11h1a4 4 0 0 1 0 8h-1M9 2c-2 2 2 2 0 5m6-5c-2 2 2 2 0 5"/>',
    mountain:'<path d="M2 23 12 6l10 17H2Zm13-12 3-5 8 17h-4M8 13l4 2 4-2M12 6V2h5"/>',
    sun:'<circle cx="14" cy="14" r="6" fill="currentColor" fill-opacity=".13"/><path d="M14 2v3m0 18v3M2 14h3m18 0h3M5 5l2 2m14 14 2 2M5 23l2-2M21 7l2-2"/>',
    people:'<circle cx="10" cy="9" r="4.5"/><path d="M2 23v-2a8 8 0 0 1 16 0v2M18 5a4.5 4.5 0 0 1 0 8.8m2 2a7 7 0 0 1 5 7"/>'
  };
  const arrow='<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
  const art=t=>`<span class="tileIcon"><svg viewBox="0 0 28 28" aria-hidden="true">${shapes[t.tag]}</svg></span>`;
  const btn=(label,task,style='primary')=>`<button class="btn ${style}" data-action="${task}">${label}</button>`;
  const link=(label,task)=>`<button class="link center" data-action="${task}">${label}</button>`;
  const rounded=x=>Math.round(x);
  function span(r) {
    const a=rounded(r.low),b=rounded(r.high);
    return r.marked?`<span class="quizRange">迷いを含めると ${a===b?a+'点のまま':a+'〜'+b+'点'}</span>`:'';
  }
  function bar(r,label,actual=false) {
    return `<div class="themeBar ${actual?'actual':''}">
      <div class="row"><b>${label}</b><span><strong>${rounded(r.point)}</strong> / 100</span></div>
      <div class="track" aria-hidden="true"><i data-fill="${r.point}"></i></div>${span(r)}</div>`;
  }
  function note(c) {
    const {t,pairs}=c;
    const scores=pairs.map(([v],i)=>math.key(t.ids[i],v));
    const flip=pairs.map(([v,a])=>a!=null&&(v>=3)!==(a>=3));
    if(flip.some(Boolean))return pairs.map((p,i)=>'「'+t.parts[i]+'」は、'+(flip[i]?'ちょうど迷うところ。':scores[i]>=3?'当てはまる側でした。':'当てはまらない側でした。')).join('');
    if(scores.length===1)return '「'+t.parts[0]+'」については、'+(scores[0]>=3?'当てはまる':'当てはまらない')+'側を選びました。';
    const signs=scores.map(v=>v>=3);
    if(signs[0]===signs[1])return '「'+t.parts[0]+'」と「'+t.parts[1]+'」は、どちらも'+(signs[0]?'当てはまる':'当てはまらない')+'側でした。';
    return '「'+t.parts[signs[0]?0:1]+'」には当てはまる側、「'+t.parts[signs[0]?1:0]+'」には当てはまらない側の答えでした。';
  }
  function summary(c,mode) {
    const {t,pairs,estimate,seen}=c;
    return `<article class="paper miniSummary" data-tint="${t.color}">
      <h3>${art(t)} ${t.name}</h3>
      <p>${note(c)}</p><p class="fine">${t.side}</p>
      <div class="themeBars">${bar(estimate,'別の2問の予測')}${seen?bar(seen,'照合した結果',true):''}</div>
      <p class="fine">${mode==='solo'?'テーマだけ':mode==='short'?'さくっと＋テーマ':'じっくり＋テーマ'}　${pairs.length}問${seen?'・照合2問':''}</p>
    </article>`;
  }
  function library(book,mode) {
    const solo=mode==='solo',saved=book.cards.size;
    const hasMain=!solo;
    return `<div class="bookTitle">
      <div class="row"><button class="link" data-action="return">${icon('redo')}${hasMain?'本編の結果へ':(saved||book.trial)?'結果を見る':'最初へ'}</button>
        ${saved?'<span class="tag">'+saved+' / '+themes.length+' テーマ</span>':''}</div>
      <h2 class="screenTitle" tabindex="-1">どの自分を見てみる？</h2>
      <p>好きなテーマを選んで、まずは1問。<br>${solo?'本編なしで試せます。':'本編の答えも予測に使います。'}2問目はお好みで。</p>
      </div>${trial.entry(book.trial)}<div class="themeGrid">
      ${themes.map((t,i)=>{
        const c=book.cards.get(i);
        return `<button type="button" data-theme="${i}" data-tint="${t.color}" class="tile">
          ${art(t)}<span class="tileCopy"><strong>${t.name}</strong><span>${c?'<span class="complete">'+icon('check')+(c.seen?'照合済み':c.pairs.length+'問に回答')+'　結果を見る</span>':t.what}</span></span>${arrow}</button>`;
      }).join('')}</div>
      <p class="fine libraryNote">2問に答えたテーマは、さらに別の2問で確かめられます。<br>ページを閉じると回答と結果は消えます。</p>
      ${saved||hasMain||book.trial?btn(solo?'まとめて結果を見る':'本編の結果とまとめて見る','return','outline libraryEnd'):''}`;
  }

  function result(c,mode,savedTrial) {
    const {t,pairs,estimate,seen,checks,j}=c;
    const count=pairs.length;
    const source=mode==='solo'?'このテーマの'+count+'問':(mode==='joint'?'じっくり':'さくっと')+'の本編と、このテーマの'+count+'問';
    const mae=metrics[mode][j][count-1][1].toFixed(1);
    const diff=seen?Math.abs(rounded(seen.point)-rounded(estimate.point)):null;
    const responses=[...pairs,...(checks||[])];
    return `<div class="themeResult" data-tint="${t.color}">
      <div class="row"><button class="link" data-action="library">${icon('redo')}テーマ一覧</button>
      ${link('結果をまとめて見る','return')}</div>
      <div class="topicTitle">${art(t)}<div><h2 class="screenTitle" tabindex="-1">${t.name}</h2>
          <p class="fine">${count}問に回答${seen?'　・　照合2問':''}</p></div></div>
      <article class="paper readingCard">
        <h2>今回の答えから</h2><p>${note(c)}</p>
        <p class="fine">${t.side}</p>
        <div class="readingHint">${t.reflect}</div>
        <div class="themeBars">${bar(estimate,'別の2問の予測')}${seen?bar(seen,'照合した結果',true):''}</div>
        ${seen?`<p>表示上の差は<strong>${diff}点</strong>でした。照合の答えで予測を更新することはありません。</p>`:''}
        <p class="fine">${source}から、別の2問への答えを推定しました。高いほど「${t.name}」に沿う回答です。</p>
        <p class="fine">英語の評価用800人では、予測と照合のずれは平均${mae}点でした。日本語での精度は未検証です。</p>
        ${estimate.marked||seen?.marked?'<p class="fine">迷いの幅は、迷った答えに入れ替えたときに動く範囲です。予測誤差を含みません。</p>':''}
        <details><summary>選んだ答えと採点</summary>
          ${responses.map(([v,a],k)=>`<div class="miniAnswer">
            <strong>${k<2?'テーマ':'照合'} ${k%2+1}　${t.items[k]}</strong>
            <p>${Q.choices[v]}${a==null?'':'<br>迷った答え　'+Q.choices[a]}</p>
            ${t.ids[k]<0?'<small>逆向きに採点</small>':''}</div>`).join('')}
          <p class="fine">照合では6段階を0、20、40、60、80、100点に置き換え、向きをそろえて2問の平均を取ります。</p>
        </details>
      </article>
      ${t.index===9?trial.entry(savedTrial):''}
      <div class="topicActions">
      ${seen?'':count===1?btn('もう1問答える　＋1問','more'):btn('予測を確かめる　＋2問','check-theme')}
      ${btn('ほかのテーマを見る','library',seen?'primary':'outline')}
      </div>
      ${!seen?`<p class="fine libraryNote">${count===1?'次は「'+t.parts[1]+'」について聞きます。':'予測を見たあとでの照合です。先に見た数字が回答に影響することがあります。'}</p>`:''}
      <div class="row miniTools">${link('このテーマをやり直す','retry-theme') +link('印刷・PDF保存','print')}</div>
    </div>`;
  }
  function results(book,mode) {
    const solo=mode==='solo';
    const n=book.cards.size;
    const heading=solo?`<div class="resultHead"><img class="bloom" src="assets/flower.svg" width="48" height="48" alt=""><h2 class="screenTitle" tabindex="-1">テーマの結果</h2><p>${[n?n+'テーマ':'',book.trial?'特集':''].filter(Boolean).join('と')}を振り返りました。</p></div>`:'';
    const part=`<section class="books" aria-label="テーマの結果">
      ${n?`${solo?'':'<h2 class="sectionTitle">深掘りしたテーマ</h2>'}<p class="fine">同じテーマの別の2問への回答を、0〜100点で予測したものです。テーマ間の点差は比べられません。</p>
      ${Array.from(book.cards.values(),c=>summary(c,mode)).join('')}`:''}
      ${book.trial?trial.summary(book.trial):''}
      <button class="expandTopics" data-action="library"><img src="assets/flower.svg" width="39" height="39" alt="">
        <span><strong>${n||book.trial?'テーマ一覧で続きを見る':'気になるテーマを深掘り'}</strong>
        <small>${n||book.trial?'回答したテーマや特集の確認・やり直し':'感情の表現、衝動性など8テーマ。まずは1問'}</small></span>${arrow}</button>
      </section>`;
    const buttons=`<div class="resultButtons">${btn(icon('print')+'印刷・PDF保存','print','outline')+btn('結果を消して最初へ','reset')}</div>`;
    return solo?heading+part+buttons:book.body.replace('<div class="resultButtons">',part+'<div class="resultButtons">');
  }
  return {library,result,results};
}
