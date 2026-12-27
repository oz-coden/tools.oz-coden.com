'use strict';
function renderResearch(root,data,updateBars) {
  const pct=(v,n=1)=>(100*v+1e-9).toFixed(n)+'%';
  const fixed=v=>v.toFixed(2);
  const bar=(name,value,label,kind='')=>`<div class="dataBar ${kind}"><div class="row"><span>${name}</span><b>${label}</b></div><div class="track"><i data-fill="${value*100}"></i></div></div>`;
  root.innerHTML=`<div class="researchTitle">
    <h2 class="screenTitle" tabindex="-1">研究ノート</h2>
    <p>質問を減らしたら、どこまで同じ結果が得られるのか。英語の公開回答4,000人分を使って調べました。</p></div>
    <article class="sheet">
      <h2>何を確かめたの？</h2>
      <p>「じっくり」では、回答済みの質問と未回答分の推定を合わせて、50問にすべて答えたときの得点を予測します。平均29.95問で、5つの得点がすべて実際の得点の±10点に収まった割合は <strong>95.48%</strong> でした。</p>
      <p>内訳には別の基準を使います。例えば「整理整頓」と「着手・努力」のうち、どちらの得点が標本の平均に対して相対的に高くなるかを予測し、本編に含まれない質問で向きを確かめます。</p>
      <p class="summaryText">ここで測ったのは、同じ人が同じときに答えた別の質問との一致です。日常の行動や将来の性格をどれだけ言い当てられるかは測っていません。</p>
    </article>
    <article class="sheet">
      <h2>1問からの深掘りで、どこまで分かる？</h2>
      <p>テーマごとに、最初の1問または2問を使って別の2問への回答を予測しました。本編を受けた場合は、本編で実際に出た質問への答えも使っています。</p>
      <label class="themeSelect">予測に使う回答
        <select id="themeMode"><option value="joint">じっくり ＋ テーマ</option><option value="short">さくっと ＋ テーマ</option><option value="solo">テーマだけ</option></select>
      </label>
      <div aria-live="polite" id="themeStats"></div>
      <details><summary>テーマ別の平均誤差を見る</summary><div id="themeErrors"></div></details>
      <p class="fine">英語の公開標本から学習2,500人、評価800人を使用。いろどりの開発でも使った同じ人たちです。本人がテーマを選ぶ効果や予測を見たあとの答え方は未検証です。1問から2問に増やしても、必ず個人の誤差が小さくなるわけではありません。</p>
    </article>
    <article class="sheet"><h2>内訳の予測はどれくらい一致した？</h2>
      <div class="switch"><button data-study="joint">じっくり</button><button data-study="short">さくっと</button></div>
      <div id="figures" aria-live="polite"></div>
      <details><summary>同じ人数に同じ総数の比較を出すと？</summary><div id="compareFigures"></div></details>
      <details><summary>この版のモデルだけを評価すると？</summary><div id="fixedFigures"></div></details>
    </article>
    <article class="sheet">
      <h2>「衝動性」の点から、着手の速さも分かる？</h2>
      <p>「衝動性」の照合2問では、考えずに行動するか、性急に決断するかを聞きます。新しさや、失敗したときの影響の大きさは指定していません。</p>
      <p>英語の公開回答4,000人分で、この照合点と「新しいことを始めるのが好き」の相関は <b>${decisionStats.corr[0].toFixed(3)}</b>、「課題にすぐ取りかかる」とは <b>${decisionStats.corr[1].toFixed(3).replace('-','−')}</b> でした。どちらも照合点との直線的な関係は弱めです。</p>
      <label class="themeSelect">照合点で標本を絞る
        <select id="checkGroup">${decisionStats.rows.map(r=>`<option value="${r.score}" ${r.score===50?'selected':''}>${r.score} 点</option>`).join('')}</select></label>
      <div id="groupPattern" aria-live="polite"></div>
      <details><summary>数え方と限界</summary>
        <p>照合用の2問（q_1173 と q_1424）の回答を0〜5に直し、和を10倍しました。上の棒グラフは、別の2項目（q_1303 と q_1744）で6段階のうち当てはまる側の3段階を選んだ人の割合です。2項目の両方に当てはまる人も含みます。相関は全員の6段階の回答から算出したピアソン相関です。</p>
        <p>全標本を使った探索的な集計です。新しいことを始める好みと着手の速さは別の質問で、どちらも重要な決断での確認を直接聞いていません。個人の行動や、特集の正確さはこの集計から判断できません。</p>
      </details>
      <p class="summaryText">特集では、やり直せるときの着手と、大きな決断の前の確認を独自の4問で振り返ります。答えが分かれたり、迷いで向きが変わったりした側だけ、もう1場面を追加できます。元の得点とは独立に数えます。</p>
    </article>
    <article class="sheet">
      <h2>1問で迷ったら、どこまで変わる？</h2>
      <p>この版の評価用800人について、照合に使う回答を1問ずつ、隣の選択肢へ変えてみました。上にも下にも動かせるときは、両方を別々に試しています。</p>
      <div class="switch"><button data-d-mode="joint">じっくり</button><button data-d-mode="short">さくっと</button></div>
      <div id="stress" aria-live="polite"></div>
      <p class="fine">分母は比較の組数です。0.5未満の小さな差も含みます。実際に迷った人の割合や、間違う確率を示すものではありません。</p>
      <details><summary>迷いが影響する組だけ確かめると？</summary>
        <p>本編の1問を1段階変えると予測差が候補の基準を満たさなくなり得る組を調べました。比較は一人の候補の中から同じ組数を無作為に選んだ場合の期待値と行いました。</p>
        <p id="stressResult"></p>
        <p>公開標本には、本人が何と迷ったかの記録がありません。ここでは全ての隣接回答を一つずつ試しています。実際のテストでは本人が記録した答えの組み合わせを使います。絞り込みは確認にかかる負担を選ぶための機能で、精度の改善はまだ確かめられていません。</p>
      </details>
    </article>
    <article class="sheet"><h2>5つの点数だけで、内訳は分かる？</h2>
      <p>各軸6問ずつの同じ30回答を、いくつかの小計にまとめて比べました。個々の回答を使ったときの予測の改善量を100%とすると、どれくらい残るでしょうか。</p>
      <div class="explore">
        <div class="row"><label for="units">残す数値</label><output for="units" id="totalUnits"></output></div>
        <input type="range" min="5" max="30" value="17" id="units">
        <div class="row fine"><span>5個　軸の合計</span><span>30個　回答別</span></div>
        <div id="unitInfo" aria-live="polite"></div>
      </div>
      <p>今回のまとめ方では、16個から90%以上、19個から95%以上を残せました。入力に残す数値の個数と、性格そのものの次元数は区別しています。</p>
    </article>
    <article class="sheet"><h2>質問を増やすと、どこまで分かる？</h2>
      <p>内訳の順位を予測しやすい順に出題する、固定順の実験です。回答を見ない場合に比べて、順位を予測するときの平均対数損失がどれだけ減ったかを示します。</p>
      ${[10,20,30,50].map(n=>bar(n+'問',data.bits['f'+n].gain/data.bits.f50.gain,data.bits['f'+n].gain.toFixed(3)+' ビット',n===30?'':'blue')).join('')}
      <p>30問で50問の改善量の95.4%に届きました。これは正答率を示す値ではありません。実際の「じっくり」の出題順や、小計の実験で使った30問とも条件が異なります。</p>
      <details><summary>順位とビットの計算方法</summary>
        <p>同じ軸の中の3〜4尺度を、照合用の得点が低い順に並べます。軸ごとに各順位の出現頻度を基準に、回答から予測した得点に合う順位ほど高い確率を割り当てます。</p>
        <p>実際に得られた順位に対する確率の負の底2対数を5軸で加算します。回答なしの平均14.841ビットからの減少量が棒の長さです。真の相互情報量や必要な質問数の理論的な下限は、まだ分かっていません。</p></details>
    </article>
    <article class="sheet"><h2>データと検証の限界</h2>
      <p>英語のSPI公開標本4,000人を人ごとに5分割し、分割を変えて3回繰り返しました。各分割は学習2,500人、終了規則の調整500人、候補選びの調整200人、評価800人です。</p>
      <p>本編の50問と、照合に使う16尺度31問は重複しません。ただし、似た内容や同じ時点での回答による相関が残ります。日本語は独自の試訳です。日本語話者での精度、出題順の影響、別の日にも同じ結果になるかは未検証です。</p>
      <details><summary>内訳を保留する条件</summary>
        <p>5つの軸から予測差の大きな比較を1組ずつ選び、差の大きい順の上位3組に限ります。別に確保した200人について、照合で向きが外れた比較の最大予測差を求め、外れがなければ0とします。その値の小さい方から181番目を厳密に超えた組だけが候補です。</p>
        <p>目標は全員の中で1組でも向きを外した人を10%以下にすることです。全員に同じ基準を当てはめられることが前提で、この版の実測値や一人ひとりの精度を保証しません。</p></details>
      <details><summary>出典・参考資料</summary>
        <p>リンクを開くと外部サイトに移動します。</p>
        <ul class="refs"><li><a href="https://ipip.ori.org/" target="_blank" rel="noreferrer">International Personality Item Pool</a>　質問項目の出典</li><li><a href="https://personality-project.org/r/html/spi.html" target="_blank" rel="noreferrer">SPIの公開標本と採点キー</a></li>
        <li><a href="https://pubmed.ncbi.nlm.nih.gov/2308076/" target="_blank" rel="noreferrer">Dickman（1990）</a>　少ない熟慮で動くことと状況の関係</li>
        <li><a href="https://www.impulsivity.org/measurement/upps-p/" target="_blank" rel="noreferrer">UPPS-P</a>　衝動性を複数の側面から見る考え方</li>
        <li><a href="https://arxiv.org/abs/2107.07511" target="_blank" rel="noreferrer">Angelopoulos &amp; Bates</a>　校正標本を使った順位の考え方</li>
        <li><a href="https://arxiv.org/abs/1705.08500" target="_blank" rel="noreferrer">Geifman &amp; El-Yaniv</a>　予測の保留と誤りの関係</li></ul>
        <p>本編とテーマはSPIからの抜粋と独自の日本語試訳です。特集は独自の設問です。個別の回答データは同梱していません。本編の分析版は09です。</p></details>
    </article>
    <a class="btn primary return" href="#test">テスト画面に戻る</a>`;
  // Repaint the graphs after any of the four interactive comparisons changes.
  for (const name of ['click','input','change']) root.addEventListener(name,()=>updateBars(root));
  const by=id=>root.querySelector('#'+id);
  function showDecisionGroup(){
    const r=decisionStats.rows.find(row=>row.score===Number(by('checkGroup').value));
    const [x,y]=r.hist.map(h=>h[3]+h[4]+h[5]);
    const draw=(label,n,color)=>bar(label,n/r.n,n+'人（'+pct(n/r.n)+'）',color);
    by('groupPattern').innerHTML=`<p><strong>${r.score}点だった${r.n}人</strong>のうち、次の質問に当てはまる側を選んだ人数です。</p>
      ${draw('新しいことを始めるのが好き',x,'')}
      ${draw('課題にすぐ取りかかる',y,'green')}
      <p class="fine">両方に当てはまる側は${r.both}人。「始めるのは好き」にだけ当てはまる側は${x-r.both}人でした。</p>`;
  }
  by('checkGroup').addEventListener('change',showDecisionGroup);
  showDecisionGroup();
  function course(mode) {
    const r=data.table[mode].select10, d=data.frozen[mode], m=data.matched[mode], s=data.stability[mode];
    root.querySelectorAll('[data-study]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.study===mode)));
    by('figures').innerHTML=`<div class="numberRow">
      <div><strong>${fixed(r.q)}</strong>本編の平均問数</div>
      <div><strong>${pct(r.coverage)}</strong>候補が出た割合</div>
      <div><strong>${fixed(r.per_shown)}</strong>候補ありの平均組数</div>
      </div>
      <p><b>候補が出た人のうち</b></p>
      ${bar('先頭1組の向きが一致',r.first_ok,pct(r.first_ok))}
      ${bar('全組の向きが一致',r.all_ok,pct(r.all_ok),'blue')}
      ${bar('全組で向きが一致し、照合差も0.5以上',r.all_clear,pct(r.all_clear),'green')}
      <p>先頭だけを確かめると平均${fixed(m.first_extra_if_shown[0])}問、全組なら平均${fixed(r.extra_shown)}問が追加されます。</p>
      <p class="summaryText">候補なしの人も含めた全員のうち、1組でも向きを外した割合は <b>${pct(r.any_error,2)}</b> でした。目標の10%を${r.any_error>.1?'上回って':'下回って'}います。</p>`;
    by('compareFigures').innerHTML=`<p>候補が出た同じ人に、上から何組まで出すかだけを変えました。比較する組の総数はそろえ、個々の順位はそのままです。</p>
      ${bar('組数を配り直すときの全組一致',m.shuffled_all[0],pct(m.shuffled_all[0],2),'blue')}
      ${bar('本人の予測差で決めた全組一致',r.all_ok,pct(r.all_ok,2))}
      <p>差は${fixed(m.matched_gain[0]*100)}ポイントです。個数を無作為に配り直した場合の期待値との比較です。実際に利用者を分けた実験ではなく、照合にかかる問数も完全には同じになりません。</p>`;
    by('fixedFigures').innerHTML=`<p>このテストは最初の分割で得たモデルを使っています。評価用800人のうち候補が出たのは${Math.round(d.coverage*800)}人。その中で、先頭一致は${pct(d.first_ok)}、全組一致は${pct(d.all_ok)}でした。全員中の不一致は${pct(d.any_error,2)}です。</p>
      <p>同じ人の回答でも、学習する人を変えると候補が変わります。3回のうち一度でも候補が出た人のうち、全3回で同じ組み合わせが選ばれたのは${pct(s.same_if_ever)}でした。順序と向きは数えていません。</p>`;
  }
  function update() {
    const s=data.groups[Number(by('units').value)-5];
    by('totalUnits').textContent=s.n+' 個';
    by('unitInfo').innerHTML=bar('改善量の保持率',s.share,pct(s.share))+
      `<p class="fine">平均の改善は${s.gain.toFixed(3)}ビット。全18組を等しく数えたときに、方向が一致した割合は${pct(s.pair)}です。</p>`;
  }
  by('units').addEventListener('input',update);
  root.querySelectorAll('[data-study]').forEach(b=>b.addEventListener('click',()=>course(b.dataset.study)));
  function stress(mode) {
    const m=data.step[mode],a=m.table.all,b=m.table.single,c=m.table.multi;
    root.querySelectorAll('[data-d-mode]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.dMode===mode)));
    by('stress').innerHTML=`<p>少なくとも1通りで差の向きが逆転したのは <b>${a.pairs}組中${a.flips}組（${pct(a.flips/a.pairs)}）</b> でした。</p>
      ${bar('片方を1問で測る組',b.flips/b.pairs,pct(b.flips/b.pairs))}
      ${bar('両方を2問以上で測る組',c.flips/c.pairs,pct(c.flips/c.pairs),'blue')}
      <p>初めの照合差が0.5以上だった${a.large}組に限ると、逆転したのは${a.largeFlips}組。すべて、片方を1問で測った比較でした。</p>`;
    by('stressResult').textContent='全候補を確かめたときの不一致は'+a.opposite+'組。絞り込むと、追加の質問は全員合計で'+m.totalCost+'問から'+m.actualCost+'問になり、'+m.benefit+'組の不一致が分かりました。同じ組数を無作為に選ぶと平均'+m.random.toFixed(1)+'組です。';
  }
  root.querySelectorAll('[data-d-mode]').forEach(b=>b.addEventListener('click',()=>stress(b.dataset.dMode)));
  function showThemeStats(){
    const rows=themeData.metrics[by('themeMode').value];
    const avg=(k,c)=>rows.reduce((sum,row)=>sum+row[k][c],0)/rows.length;
    by('themeStats').innerHTML=`<p>100点満点で予測と照合がずれた点数を、8テーマで平均しました。</p>
      ${bar('テーマ1問',avg(0,1)/100,avg(0,1).toFixed(1)+'点')}
      ${bar('テーマ2問',avg(1,1)/100,avg(1,1).toFixed(1)+'点','green')}
      <p>予測と照合の平均相関は、1問で${avg(0,0).toFixed(3)}、2問で${avg(1,0).toFixed(3)}。この値は、人ごとの得点がどれほど一緒に上下したかを示します。的中率には換算できません。</p>`;
    by('themeErrors').innerHTML=`<table class="topicStats"><thead><tr><th scope="col">テーマ</th><th scope="col">1問</th><th scope="col">2問</th></tr></thead><tbody>
      ${rows.map((row,i)=>`<tr><th scope="row">${themeData.themes[i].name}</th>${row.map(m=>`<td>${m[1].toFixed(1)}点</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  by('themeMode').addEventListener('change',showThemeStats);
  showThemeStats();
  stress('joint');update();course('joint');updateBars(root);
}
