/* Copyright (c) 2026 oz-coden. All rights reserved. */
// Static markup shared by the directories, tools and error pages.
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;')

// Use the same geometry for the header, favicon and sharing images.
export function monogram(ink='currentColor',accent='var(--blue)') {
  return `<circle cx="10" cy="14" r="8" stroke="${ink}"/><path d="M15 6h11L14 22h12" stroke="${accent}"/>`
}
export const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke-width="3"><style>svg{color:#191c21;--blue:#235fbd}@media(prefers-color-scheme:dark){svg{color:#eff1f3;--blue:#8fbaff}}</style>${monogram()}</svg>`
export const iconLink = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon)}">`

export function header({site, source, home, lang="ja"}) {
  const tools = site === 'tools'
  const en = lang === 'en'
  const nav = (id, href, name) =>
    `<a href="${esc(href)}"${site === id ? ' aria-current="true"' : ''}>${name}</a>`
  return `<header class="ui-header">
    <a class="ui-brand" href="https://oz-coden.com/" aria-label="${en?'oz-coden home':'oz-coden トップへ'}" title="${en?'oz-coden home':'oz-coden トップへ'}">
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none" stroke-width="3">
        ${monogram()}
      </svg><span>oz-coden</span>
    </a>
    <nav class="ui-nav" aria-label="${en?'Site navigation':'共通ナビゲーション'}">
      ${nav('tools',tools?home:'https://tools.oz-coden.com/',en?'Tools':'ツール一覧')}
      ${nav('link',site==='link'?home:'https://link.oz-coden.com/',en?'Links':'リンク集')}
      ${nav('play',site==='play'?home:'https://play.oz-coden.com/','Play')}
      <a href="${esc(source)}" target="_blank" rel="noopener noreferrer" aria-label="${site==='home'?(en?'GitHub profile':'GitHub プロフィール'):(en?'Source on GitHub':'GitHub でソースコードを開く')}">GitHub</a>
      <label class="ui-theme" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/></svg>
        <select data-oz-theme aria-label="${en?'Theme':'表示テーマ'}"><option value="auto">${en?'System':'端末に合わせる'}</option><option value="light">${en?'Light':'ライト'}</option><option value="dark">${en?'Dark':'ダーク'}</option></select>
      </label>
    </nav>
  </header>`
}

export function row({href, title, description, group, color='blue', copy=false}) {
  if (!['blue','green','orange','violet'].includes(color)) throw Error('Invalid accent')
  const url = esc(href)
  return `<div class="ui-entry">
    <a href="${url}" class="ui-item ${copy?'link-card':'tool-card'}" data-color="${color}">
      <span class="ui-eyebrow">${esc(group)}</span>
      <h2>${esc(title)}</h2><p>${esc(description)}</p>
      <span class="ui-arrow" aria-hidden="true">${copy?'↗':'→'}</span>
    </a>
    ${copy ? `<button hidden type="button" class="ui-copy" data-path="${url}" aria-label="${esc(title)} の短縮URLをコピー" title="短縮URLをコピー">
      <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4q0-1-2-1H5Q3 3 3 5v9q0 2 2 2"/></svg>
    </button><output class="ui-feedback" role="status"></output>` : ''}
  </div>`
}

export function footer(site, current = false, lang = 'ja') {
  const hub = site === 'play' ? '/errors/' : 'https://play.oz-coden.com/errors/'
  return `<footer class="ui-site-footer"><span>© oz-coden</span>
    ${site==='home'?`<a href="/legal/">${lang==='en'?'Site policy':'このサイトについて'}</a>`:''}
    <a href="${current ? '/' : hub}">${current ? 'ツール一覧に戻る' : site==='play'?'エラー図鑑':lang==='en'?'Games & extras':'ゲームと小ネタ'}</a>
  </footer>`
}

export function directory({site,title,description,rows,notice='',filters='',script='',missing=false,hub=false}) {
  const tools = site==='tools'
  const back = tools?'ツール一覧':'リンク一覧'
  const source = 'https://github.com/oz-coden/'+site+'.oz-coden.com'
  const root = missing || hub ? '/' : './'
  const heading = missing ? 'ページが見つかりません' : title
  return `<!doctype html>
<html lang="ja">
<head>
  ${iconLink}
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  ${tools && !missing ? '' : '<meta name="robots" content="noindex,follow">'}
  <meta name="description" content="${esc(missing?heading:description)}">
  <title>${missing?'404':esc(title)} | oz-coden</title>
  <script src="${root}vendor/ui/ui.js"></script>
  <link rel="stylesheet" href="${root}vendor/ui/ui.css">
</head>
<body>
  ${header({site,source,home:root})}
  <main class="ui-main ui-directory">
    <div class="ui-heading">
      ${missing?'<p class="ui-eyebrow">404</p>':''}
      <h1>${esc(heading)}<span aria-hidden="true">.</span></h1>
      <p class="ui-description">${esc(missing?'URLを確認するか、'+back+'から探してください。':description)}</p>
    </div>
    ${missing ? `<a class="ui-button" href="/">${back}に戻る</a>
    <p class="ui-note"><a href="https://play.oz-coden.com/errors/404/">迷路で遊ぶ</a></p>` : `
    ${filters}
    <div class="ui-list">${rows}</div>
    <p class="ui-note">${esc(notice)}</p>`}
  </main>
  ${footer(site,hub)}
  ${missing?'':script}
</body>
</html>\n`
}
