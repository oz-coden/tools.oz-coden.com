/* Copyright (c) 2026 oz-coden. All rights reserved. */
import {menus} from './menus.mjs'
// Static markup shared by the directories, tools and error pages.
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;')

// Use the same geometry for the header, favicon and sharing images.
export function monogram(ink='currentColor',accent='var(--blue)') {
  return `<circle cx="10" cy="14" r="8" stroke="${ink}"/><path d="M15 6h11L14 22h12" stroke="${accent}"/>`
}
export const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke-width="3"><style>svg{color:#191c21;--blue:#235fbd}@media(prefers-color-scheme:dark){svg{color:#eff1f3;--blue:#8fbaff}}</style>${monogram()}</svg>`
export const iconLink = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon)}">`

const origin='https://oz-coden.com/'
const rootFor=lang=>lang==='en'?origin+'en/':origin
export function crumbs(items,lang='ja'){
  return `<nav class="oz-trail" aria-label="${lang==='en'?'Breadcrumb':'パンくず'}">${[[rootFor(lang),'Home'],...items].map(([url,label])=>url?`<a href="${esc(url)}">${esc(label)}</a>`:`<span aria-current="page">${esc(label)}</span>`).join('<i aria-hidden="true">/</i>')}</nav>`
}

const mainId='oz-main'
export const mainTarget=`id="${mainId}" tabindex="-1"`

export function header({site,source,home,lang='ja',share=true,englishBlog=true}) {
  const en=lang==='en'
  const t=(ja,english)=>en?english:ja
  const menu=(id,label,items)=>{
    const base=id==='home'?rootFor(lang):`https://${id}.oz-coden.com/`
    const url=site===id&&home?(site==='home'&&en?'/en/':home):base
    return `<div class="oz-group"><a href="${esc(url)}"${site===id?' aria-current="true"':''}>${label}</a>
      <details><summary aria-label="${label}${t(' のメニュー',' menu')}"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.6" fill="none"/></svg></summary>
      <div class="oz-drop">${items.map(([path,name])=>`<a href="${esc(new URL(path,base).href)}">${esc(name)}</a>`).join('')}</div></details></div>`
  }
  const icon=path=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
  const search=t('サイト横断検索','Search all sites')
  const copy=t('ページのURLをコピー','Copy page URL')
  return `<a class="oz-skip" href="#${mainId}">${t('本文へ移動','Skip to main content')}</a>
  <header class="ui-header">
    <a class="ui-brand" href="${rootFor(lang)}" aria-label="oz-coden">
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none" stroke-width="3">${monogram()}</svg><span>oz-coden</span>
    </a>
    <nav class="ui-nav" aria-label="${t('共通ナビゲーション','Site navigation')}">
      <div class="oz-sections">
      ${menu('home','Home',[
        ['projects/',t('作品','Projects')],['research/',t('研究','Research')],[englishBlog?'blog/':origin+'blog/',t('ブログ',englishBlog?'Blog':'Blog (JA)')],['learn/',t('学ぶ','Learn')],
        ['about/',t('自己紹介','About')],['contact/',t('連絡先','Contact')],['https://github.oz-coden.com/','GitHub Pages'],['https://share.oz-coden.com/','Share']])}
      ${menu('papers','Papers',[['en/','English'],['ja/',t('日本語','Japanese')]])}
      ${menu('tools','Tools',[['',t('ツール一覧','All tools')],...menus.tools.map(([path,ja,en])=>[path,t(ja,en)])])}
      ${menu('play','Play',[['errors/',t('エラー図鑑','Error games')],['awards/',t('実績と称号','Achievements')],...menus.play])}
      ${menu('link','Link',menus.link)}
      </div>
      <div class="oz-actions">
      <a class="oz-source" href="${esc(source)}" target="_blank" rel="noopener noreferrer" aria-label="${site==='home'?t('GitHub プロフィール','GitHub profile'):t('GitHub でソースコードを開く','Source on GitHub')}">GitHub</a>
      <a class="oz-icon oz-find" href="${rootFor(lang)}search/"${site==='tools'?' target="_blank" rel="noopener noreferrer"':''} aria-label="${search}" title="${search}">${icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>')}<span>${t('検索','Search')}</span></a>
${share&&site!=='share'?`<button type="button" hidden class="oz-icon" data-page-copy aria-label="${copy}" title="${copy}">${icon('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>')}</button><span class="oz-message" aria-live="polite"></span>`:''}

      <label class="ui-theme" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/></svg>
        <select data-oz-theme aria-label="${en?'Theme':'表示テーマ'}"><option value="auto">${en?'System':'端末に合わせる'}</option><option value="light">${en?'Light':'ライト'}</option><option value="dark">${en?'Dark':'ダーク'}</option></select>
      </label></div>
    </nav>
  </header>`
}

export function row({href, title, description, group, color='blue', copy=false, words='', recordId, descriptionLang}) {
  if (!['blue','green','orange','violet'].includes(color)) throw Error('Invalid accent')
  const url = esc(href)
  const card=copy?'link-card':recordId==null?'tool-card':'entry'
  const summary=descriptionLang?`<span lang="${esc(descriptionLang)}">${esc(description)}</span>`:esc(description)
  return `<div class="ui-entry"${words?` data-words="${esc(words)}"`:''}>
    <a href="${url}" class="ui-item ${card}"${recordId==null?'':` data-id="${esc(recordId)}"`} data-color="${color}">
      <span class="ui-eyebrow">${esc(group)}</span>
      <h2>${esc(title)}</h2><p>${summary}${recordId==null?'':' <span class="stats"></span>'}</p>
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
    <a href="${site==='home'?(lang==='en'?'/en/':'/'):rootFor(lang)}legal/">${lang==='en'?'Site policy':'このサイトについて'}</a>
    <a href="${site==='home'?(lang==='en'?'/en/':'/'):rootFor(lang)}legal/#section-privacy">${lang==='en'?'Privacy':'プライバシー'}</a>
    <a href="${current ? '/' : hub}">${current ? 'ツール一覧に戻る' : site==='play'?'エラー図鑑':lang==='en'?'Games & extras':'ゲームと小ネタ'}</a>
  </footer>`
}

// Only canonical public routes are supplied by the page generators.
export function sitemapFiles(origin,paths){
  const base=new URL(origin)
  if(base.protocol!=='https:'||base.origin!==origin)throw Error('Expected HTTPS origin')
  const routes=[...new Set(paths)]
  if(!routes.length)throw Error('Empty sitemap')
  const urls=routes.map(path=>{
    if(!/^\/(?:[a-z0-9_-]+\/)*$/.test(path))throw Error('Invalid canonical route: '+path)
    return '<url><loc>'+esc(origin+path)+'</loc></url>'
  })
  return {
    'sitemap.xml':'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('')+'</urlset>\n',
    'robots.txt':'User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n'
  }
}

// The main build renders PNGs from the same public catalogs as the menus.
export function cardPath(site,path){
  // GitHub Pages keeps its .html URLs. Use a directory for the image only.
  if(site==='github'&&/^\/[\w-]+\.html$/.test(path))path=path.slice(0,-5)+'/'
  if(!['play','tools','github'].includes(site)||!/^\/(?:[\w-]+\/)*$/.test(path))throw Error('Invalid sharing path')
  return '/og/'+site+path+'card.png'
}

export function directoryTags(site,path,title,description){
  const url='https://'+site+'.oz-coden.com'+path
  const tags={type:'website',site_name:'oz-coden',title,description,url,locale:'ja_JP',
    image:'https://oz-coden.com'+cardPath(site,path),'image:width':1200,'image:height':630,'image:alt':title}
  return `<link rel="canonical" href="${esc(url)}">
  ${Object.entries(tags).map(([name,value])=>`<meta property="og:${name}" content="${esc(value)}">`).join('\n  ')}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${esc(tags.image)}">
  <meta name="twitter:image:alt" content="${esc(title)}">`
}

export function directoryFilters({name,placeholder,group,choices=[],all,selectId='category',lang='ja'}){
  return `<div id="filters" hidden>
    <input type="search" id="query" aria-label="${esc(name)}" placeholder="${esc(placeholder)}">
    ${group?`<select id="${esc(selectId)}" aria-label="${esc(group)}"><option value="">${esc(all)}</option>${choices.map(v=>`<option>${esc(v)}</option>`).join('')}</select>`:''}
    <button type="button" class="ui-button" id="reset">${lang==='en'?'Clear':'クリア'}</button>
  </div>
  <p role="status" id="result"></p>`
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
  ${tools && !missing ? directoryTags('tools','/',title,description) : '<meta name="robots" content="noindex,follow">'}
  <meta name="description" content="${esc(missing?heading:description)}">
  <title>${missing?'404':esc(title)} | oz-coden</title>
  <script src="${root}vendor/ui/ui.js"></script>
  <link rel="stylesheet" href="${root}vendor/ui/ui.css">
</head>
<body>
  ${header({site,source,home:root,share:!missing})}
  <main ${mainTarget} class="ui-main ui-directory">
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
