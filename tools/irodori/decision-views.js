'use strict';
function createDecisionViews(Q,icon) {
  const title='試す速さと、決める前の確認';
  const btn=(text,action,cls='primary')=>`<button class="btn ${cls}" data-action="${action}">${text}</button>`;
  const back=(text,action)=>`<button class="link" data-action="${action}">${icon('redo')}${text}</button>`;
  const mark=`<svg class="trialArt" viewBox="0 0 64 56" aria-hidden="true"><g stroke-linecap="round" stroke-linejoin="round" stroke-width="2.6">
    <circle cx="21" cy="21" r="18" fill="#f1ebff" stroke="#8962d8"/><path d="M12 21h17m-7-7 7 7-7 7" fill="none" stroke="#7143be"/>
    <circle cx="43" cy="35" r="18" fill="#d7f6ed" stroke="#3c9d83"/><path d="m35 35 6 6 10-12" fill="none" stroke="#177661"/></g></svg>`;
  function entry(result){
    return `<button class="trialLink" data-action="trial-open">
      ${mark}<span><small>特集　${result?result.rows.length+'問に回答':'まずは4問'}</small>
      <strong>${title}</strong><span>${result?'結果を見返す':'小さな体験と大きな決断。場面でどう変わる？'}</span></span>
      <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>`;
  }
  function offer(result){
    const count=result.next.length;
    return `<div class="paper choice">
      <span class="tag">${icon('check')} 特集　4問に回答</span>
      <h2 class="screenTitle" tabindex="-1">別の場面も見てみる？</h2>
      <p>場面によって答えが分かれたところや、迷った答えで向きが変わるところがあります。</p>
      <p>そこだけ、もう一つの場面で聞きます。今の答えもそのまま残ります。</p>
      <div class="actions">${btn('別の場面に答える　＋'+count+'問','trial-extra')}
        ${btn('4問で結果を見る','trial-finish','outline')}</div>
      </div><div class="row under">${back('1問戻る','back')}<button class="link" data-action="trial-cancel">閉じる</button></div>`;
  }
  const message=a=>({
    yes:['小さく試せるときは、すぐに動く','大事な決断の前には確認する'],
    no:['試すまでに少し時間を置く','確認する前に決める'],
    mixed:['すぐ試すかは場面による','先に確認するかは場面による'],
    uncertain:['試す速さには迷いがある','先に確認するかは迷いがある']
  })[a.state][a.axis];
  function line(r){
    const sides=[['あとで試す','すぐ試す'],['先に決める','先に確認']][r.axis];
    return `<li><span>${r.scene}</span><b>${sides[r.yes]}${r.low===r.high?'':'<small>／ 迷いあり</small>'}</b></li>`;
  }
  function block(a,compact){
    // Align the scene labels across columns while keeping the survey order in details.
    const order=['道具','活動','やり方'];
    const parts=a.parts.slice().sort((x,y)=>order.indexOf(x.scene)-order.indexOf(y.scene));
    const label=a.axis?'決める前に確認':'すぐ試す';
    return `<section class="axisBlock ax${a.axis}">
      <h3>${a.label}</h3>
      <div class="direction"><strong>${a.yes}<span> / ${a.n}</span></strong><span>場面で${label}</span></div>
      <div class="ticks" aria-hidden="true">${parts.map(r=>`<i class="${r.yes?'on':''} ${r.low!==r.high?'unsure':''}"></i>`).join('')}</div>
      ${a.low!==a.high?`<p class="rangeLabel">迷った答えなら ${a.low}〜${a.high}場面</p>`:''}
      ${compact?'':`<ul>${parts.map(line).join('')}</ul>`}</section>`;
  }
  function content(result,compact=false){
    const [a,b]=result.axes;
    const line1=message(a),line2=message(b);
    const headline=a.state==='yes'&&b.state==='yes'?'気軽に試せるなら、すぐ動く。<br>大事な決断は、確かめてから。':
      `${line1}。<br>${line2}。`;
    return `<article class="paper readingCard trialResult">
      ${compact?`<h3 class="trialHeading">特集　${title}</h3>`:''}
      <h2>${headline}</h2>
      <div class="axisPair">${block(a,compact)}${block(b,compact)}</div>
      <p class="fine">今回の${result.rows.length}問で、そう答えた場面の数です。どちらも多いことがあります。特集は独自の質問で、実際の行動との一致は未検証です。</p>
      ${result.rows.some(d=>d.alt!=null)?`<p class="fine">${result.rows.some(d=>d.low!==d.high)?'斜線は、迷った隣の答えに替えると向きが変わる場面です。':'迷った答えに替えても場面の数は変わりません。'}</p>`:''}
      ${compact?'':`<div class="reflection"><strong>自分に置き換えてみると</strong>
        <p>最近、何かを試そうと思ったときを思い出してください。やり直しに時間やお金がかかるとしたら、最初に何を確かめますか？</p></div>
      <details><summary>答えと数え方を見る</summary>
        ${result.rows.map((d,i)=>`<div class="miniAnswer">
          <strong>${i+1}. ${d.text}</strong><p>${Q.choices[d.v]}${d.alt==null?'':'<br>迷った答え　'+Q.choices[d.alt]}</p>
          <small>${d.axis?'決める前に確認':'すぐ試す'}　${d.yes?'数える':'数えない'}${d.reverse?'（逆向きの質問）':''}</small></div>`).join('')}
        <p class="fine">6段階のうち、各見出しに沿う3段階を1場面として数えます。迷ったときは先に選んだ答えを使います。向きが分かれた場合や、迷いで向きが変わる場合に限り、追加を選べます。追加分も同じ重みです。</p>
        <p class="fine">特集は独自の質問です。以前の「衝動性」の得点や本編の予測には使いません。質問ごとに条件も異なり、日常の行動を予測できるかは未検証です。</p>
        </details>`}
    </article>`;
  }
  function page(result,source){
    const fromCard=source==='themeDone';
    return `<div class="themeResult trialPage">
      <div class="row">${back(fromCard?'衝動性に戻る':'テーマ一覧',fromCard?'trial-parent':'library')}
        <button class="link center" data-action="return">結果をまとめて見る</button></div>
      <div class="topicTitle">${mark}<h2 class="screenTitle" tabindex="-1">${title}</h2></div>
      ${content(result)}
      <div class="topicActions">
        ${result.next.length&&!result.extra.length?btn('別の場面も見る　＋'+result.next.length+'問','trial-extend'):''}
        ${btn('ほかのテーマを見る','library','outline')}</div>
      <div class="row miniTools">
        <button class="link center" data-action="trial-retry">特集だけやり直す</button>
        <button class="link center" data-action="print">印刷・PDF保存</button>
      </div>
    </div>`;
  }
  return {entry,offer,page,summary:r=>content(r,true)};
}
