import { levels } from './levels.mjs'
import { mkdir, writeFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { directory, row, header, footer } from '../shared/ui/site.mjs'

const games = [
  [400,'Bad Request','ばらばらのリクエスト','文字を順番に選んで「REQUEST」を組み立てよう。','violet'],
  [403,'Forbidden','鍵はどこ？','1〜31のどれかが鍵。ヒントを頼りに5回以内で当てよう。','orange'],
  [404,'Not Found','迷子のページ','青い丸を矢印で動かして、迷路の出口まで案内しよう。','blue'],
  [410,'Gone','一度きりの道','通った足場は消えていく。斜線の壁を避け、すべての足場を通ってから出口へ。','green'],
  [418,"I'm not a teapot",'紅茶をぴったり','3杯分と5杯分のポットを使って、大きい方に紅茶を4杯分だけ残そう。','orange'],
  [429,'Too Many Requests','連打はお断り','1秒以上、2秒以内の間隔で、3回続けてリクエストを送ろう。','violet'],
  [483,"I'm not a freezer",'すべる冷凍庫','冷凍庫は壁まで滑り続ける。雪の結晶の上でぴったり止めよう。','blue'],
  [500,'Internal Server Error','サーバー復旧班','押したマスと上下左右の電源が切り替わる。9台すべてをオンにしよう。','green'],
  [503,'Service Unavailable','ただいま整備中','整備の手順を覚えて、表示を隠してから同じ順番で作業しよう。','violet'],
  [504,'Gateway Timeout','見えないストップウォッチ','2秒で時計が消えても心の中で数えて、5秒ちょうどで止めよう。誤差0.3秒まで。','orange']
]

export async function buildGames(output) {
  const root = join(output,'errors')
  await mkdir(root,{recursive:true})
  for (const name of ['game.js','game.css'])
    await copyFile(new URL(name,import.meta.url),join(root,name))
  const rows = games.map(([code,title,name,,color])=>row({
    href:'/errors/'+code+'/', title, description:name, group:String(code),color
  })).join('\n')
  await writeFile(join(root,'index.html'),directory({
    site:'tools', hub:true, title:'ゲームと小ネタ',
    description:'エラーコードを題材にした、ちょっとした遊び。どれからでもどうぞ。',
    rows, notice:'ここは遊び用のページです。実際にエラーが起きているわけではありません。'
  }))
  for (const [code,title,name,help,color] of games) {
    const dir = join(root,String(code))
    await mkdir(dir,{recursive:true})
    await writeFile(join(dir,'index.html'),`<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${code} · ${title} | ゲームと小ネタ</title>
  <script src="/vendor/ui/ui.js"></script>
  <link rel="stylesheet" href="/vendor/ui/ui.css">
  <link rel="stylesheet" href="/errors/game.css">
  <script defer src="/errors/game.js"></script>
</head>
<body>
  ${header({site:'tools',home:'/',source:'https://github.com/oz-coden/tools.oz-coden.com/tree/main/errors'})}
  <main class="ui-main play" data-code="${code}" style="--ink:var(--${color})">
    <a class="back" href="/errors/">← ゲームと小ネタ</a>
    <div class="ui-heading"><p class="ui-eyebrow">${code}</p><h1 lang="en">${title}</h1></div>
    <section class="ui-panel" aria-labelledby="game">
      <h2 id="game">${name}</h2><p class="ui-description">${help}</p>
      <noscript>このゲームには JavaScript が必要です。</noscript>
      <div id="board"></div>
      ${[404,410,483].includes(code)?'<script type="application/json" id="levels">'+JSON.stringify(levels(code))+'</script>':''}
      <div id="controls"></div>
      <p role="status" tabindex="-1" id="message"></p>
      <div class="replay"><button class="ui-button" id="reset" type="button" hidden>やり直す</button>
        <button class="ui-button" id="another" type="button" hidden>別の面へ</button>
      </div>
    </section>
  </main>
  ${footer('tools')}
</body></html>\n`)
  }
}
