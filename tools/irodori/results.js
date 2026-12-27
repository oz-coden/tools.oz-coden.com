'use strict';
function renderResults(r,{questions:Q,follow:H,model:F},icon) {
  const fmt=n=>n.toFixed(2);
  const comparison=(e,v)=>{
    if(v===0) return '同じ得点';
    if(Math.abs(v)<.5) return '差は小さめ';
    return `「${F.labels[e.pair[v>0?0:1]]}」のほうが高め`;
  };
  function line(e,v,label) {
    return `<div class="outcome"><span>${label}</span><div><strong>${comparison(e,v)}</strong>
      <small>標準化した得点の差　${fmt(Math.abs(v))}</small></div></div>`;
  }
  function compareRange(e) {
    const markedMain=r.marked && e.delta!==null;
    const crossed=range=>range[0]<=0 && range[1]>=0;
    const canSwap=range=>range[0]<0 && range[1]>0;
    const point=range=>range[0]===range[1];
    const band=v=>Math.abs(v)<.5?0:Math.sign(v);
    const shift=range=>band(range[0])!==band(range[1]);
    const problem=(markedMain && crossed(e.range)) || (e.marked && crossed(e.observedRange));
    const weak=(markedMain && shift(e.range)) || (e.marked && shift(e.observedRange));
    const sensitive=e.observed!==null && canSwap(e.oneStep);
    function fmtSigned(x) {return (x>0?'+':'')+fmt(x)}
    function describe(range,label) {
      const [lo,hi]=range;
      return label+'　'+(point(range)?fmtSigned(lo):fmtSigned(lo)+' 〜 '+fmtSigned(hi));
    }
    const bullets=[];
    if(markedMain) bullets.push(describe(e.range,'本編の予測'));
    if(e.marked) bullets.push(describe(e.observedRange,'追加の回答'));
    let note='';
    if(bullets.length) {
      const body=problem?'迷った答えに変えると、高低が逆になるか、同点になる組み合わせがあります。':
        weak?'迷った答えによっては、差が小さいかどうかの表示が変わります。':
        '迷った答えを組み合わせても、差の向きと「差は小さめ」の判定は変わりません。';
      note=`<div class="rangebox ${problem||weak||e.fragile?'':'steady'}"><span class="label">迷いを含めると</span>　${body}
        ${e.fragile?'本編の差は、候補に入れる基準を満たさない場合があります。':''}
        <small>${bullets.join('<br>')}<br>＋は「${F.labels[e.pair[0]]}」、−は「${F.labels[e.pair[1]]}」が高いことを示します。</small></div>`;
    }
    const hint=sensitive&&!e.marked?'追加の1問を隣の答えに変えるだけで、差の向きが逆になり得ます。':'';
    const text=problem||weak?'選び方によって解釈が変わるため、今回は高低の判断を保留します。':
        hint&&Math.abs(e.observed)>=.5?'最初に選んだ答えでは差が出ましたが、高低の判断は慎重に。':'';
    return {note,hint,text};
  }
  function detail(e) {
    const [a,b]=e.pair;
    const manual=e.delta===null,verified=e.observed!==null;
    const caution=compareRange(e);
    const text=caution.text||(!verified?'この予測は、追加の質問では確かめていません。':
      manual?'自分で選んだ質問への回答を集計しました。':
      e.observed===0?'追加の質問では、差がつきませんでした。':
      Math.abs(e.observed)<.5?'追加の質問では差が小さいため、高低の解釈は控えめに。':
      e.delta*e.observed>0?'別の質問でも、予測と同じ方向に差が出ました。':'別の質問では、予測とは逆の方向に差が出ました。');
    let context='';
    if(e.pair.includes(6)) context+='「感情の揺れやすさ」の確認には「自分の感情に左右されにくい」の1問を逆向きに使います。動揺の強さや、落ち着くまでの時間は測っていません。';
    if(e.pair.includes(7)) context+='「心配」の確認には、心配と緊張のしやすさを尋ねる2問を使います。';
    if(e.pair.includes(15)) context+='理解の速さは自己評価です。実際の処理速度や理解力を測る課題は含みません。';
    return `<article class="paper pairCard">
      <span class="tag teal">${Q.labels[e.axis]}の内訳</span>
      <h3>${F.labels[a]} と ${F.labels[b]}</h3>
      ${manual?'':line(e,e.delta,'予測')}
      ${verified?line(e,e.observed,manual?'回答':'照合'):''}
      <p class="summaryText">${text}${caution.hint?' '+caution.hint:''}</p>
      ${caution.note}
      ${context?`<p class="fine">${context}</p>`:''}
      <details><summary>${verified?'追加の質問と得点':'どんな質問を予測した？'}</summary>
      ${e.pair.map((k,j)=>`<div class="itemBox"><h4>${F.labels[k]}${verified?'　標準化得点 '+fmt(e.values[j]):''}</h4>
        <ul>${F.meta[k].held.map(id=>`<li>${H[Math.abs(id)]}${((id<0)!==F.meta[k].reverse)?'（逆向きに採点）':''}</li>`).join('')}</ul></div>`).join('')}</details>
    </article>`;
  }
  return `<div class="resultHead">
    <img class="bloom" src="assets/flower.svg" width="48" height="48" alt="">
    <h2 class="screenTitle" tabindex="-1">${r.scores?'あなたの5つの傾向':r.entries.length?'あなたの内訳':'今回の結果'}</h2>
    <p class="fine">本編 ${r.q} 問　・　追加 ${r.extra} 問</p><button class="toLibrary link center" data-action="library">気になるテーマを深掘り ${icon('step')}</button>
  </div>
  ${r.marked||r.verifyMarked?`<div class="hint topHint"><b>2つの答えを残した質問　${r.marked+r.verifyMarked}問</b><br>点数と予測には、先に選んだ答えを使いました。${r.scores||r.entries.length?'実際の質問と比較する組は固定し、迷った答えの組み合わせで動く幅も調べました。出題をやり直したときの範囲や精度の保証ではありません。':'今回は比較の候補がないため、得点の幅は表示しません。'}</div>`:''}
  ${r.scores?`<section class="paper scales" aria-label="5軸の推定点">
    <p>50問すべてに答えたときの得点を0〜100点で推定しました。高いほど、その傾向に関する質問によく当てはまります。</p>
    ${r.scores.map((value,i)=>`<div class="scoreItem">
      <div class="scoreLine"><b>${Q.labels[i]}</b><div class="track" aria-hidden="true"><i data-fill="${value}"></i>${r.bounds ? `<em data-start-at="${r.bounds[i][0]}" data-fill="${r.bounds[i][1]-r.bounds[i][0]}"></em>`:''}</div><strong>${value}</strong></div>
      ${r.bounds?`<div class="bound">迷いを含めた範囲　${r.bounds[i][0]===r.bounds[i][1]?value+'点のまま':r.bounds[i][0]+'〜'+r.bounds[i][1]+'点'}</div>`:''}
      <p class="fine">${Q.notes[i]}</p>
    </div>`).join('')}
    <p class="fine">順位や優劣を示す点数ではありません。追加の回答は使っていません。</p>
  </section>`:''}
  ${r.entries.length?`<section aria-label="内訳の比較">
    ${r.scores?'<h2 class="sectionTitle">傾向の中を見てみよう</h2>':''}
    <p class="introText">「高め」は、それぞれが英語の学習標本の平均からどれだけ離れたかを、ばらつきに合わせて比べたものです。</p>
    ${r.entries.map(detail).join('')}
    <p class="fine">0.5未満は読みやすさのため「差は小さめ」と表示しています。この値は確信度を表しません。${r.choice==='focus'?'候補'+r.nc+'組のうち、迷いで基準を満たさなくなる場合がある'+r.entries.length+'組を表示しています。':r.nc>r.entries.length?'候補'+r.nc+'組のうち先頭の1組を表示しています。':''}</p>
  </section>`:`<div class="paper resultHold"><h2>内訳の予測は保留です</h2><p>今回は基準を超える差が見つかりませんでした。すべての傾向が同じ強さとは限りません。</p></div>`}
  <div class="resultButtons">
    <button data-action="print" class="btn outline">${icon('print')}印刷・PDF保存</button>
    <button class="btn primary" data-action="reset">結果を消して最初へ</button>
  </div>`;
}
