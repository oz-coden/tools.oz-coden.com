// The deployed zone uses automatic injection. No analytics tag or token in this build.
import {crumbs,directoryTags} from '../vendor/ui/site.mjs'
const beacon = 'https://static.cloudflareinsights.com/beacon.min.js'
const endpoint = 'https://tools.oz-coden.com/cdn-cgi/rum'
const escape = value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const local = '入力内容はこのブラウザ内で処理します。ツールから外部へ送信したり、下書きとして保存したりしません。'
const policies = {
    'irodori': {
        note: '回答と結果はこのページのメモリ内だけで処理し、外部に送信しません。再読み込みや画面を閉じると失われます。印刷やPDF保存を選んだ場合は手元に残ります。研究記事や外部資料を開くと、それぞれのページに接続します。'
    },
    '2d-code-generator': { library: 'NayukiのQR Code generator', images: 'blob:', note: local },
    'dummy-text-generator': { note: local },
    'json-visualizer': { note: local },
    'minecraft-datapack-to-kubejs': { note: local },
    'text-analyzer': { note: local },
    'keytandem': { worker: true, library: 'KeyTandem Core', note: local+' 作業ファイルには原文・翻訳や検査設定が平文で含まれます。' },
    'diff-merge': { worker: true, styles: true, note: local, library: 'Monaco Editor' },
    'random-re-visualizer': { worker: true, note: local, library: 'randexp.js' },
    'nexus-search': {
        warning: '検索を実行すると、検索語と詳細条件を選択中の検索エンジンに送信します。',
        note: '履歴・ブックマーク・設定はこのブラウザに保存します。ブックマークを開くと登録先に接続します。'
    },
    'markdown-editor': {
        worker: true, frame: true, styles: true, images: 'https: http:',
        warning: '外部画像は初期設定でオフです。オンにすると、画像の配信元に画像URLのリクエストが届きます。',
        note: '本文とファイル名はこのブラウザに自動保存します。変換時に本文を外部へ送信しません。',
        library: 'Marked・DOMPurify'
    },
    'webpage-ide': {
        worker: true, frame: true, styles: true,
        warning: 'プレビュー中はコードの指定先に通信できます。自動実行中も同様です。',
        note: '編集中のコードはこのブラウザに自動保存します。実行したコードは入力内容を外部へ送信できるため、信頼できるコードだけを実行してください。',
        library: 'Monaco Editor'
    },
    recovery: { note: 'このブラウザの下書きを読み出します。コードを実行したり外部に送信したりしません。' }
}

export function securityMeta(policy={}) {
    const rules = [
        "default-src 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'none'",
        "script-src 'self' "+beacon+" "+beacon+"/", "script-src-attr 'none'", 'connect-src https://oz-coden.com/search-index.json '+endpoint+' '+endpoint+'/',
        "font-src 'self' data:", "img-src 'self' data:"+(policy.images?' '+policy.images:''),
        "style-src 'self'"+(policy.styles?" 'unsafe-inline'":''),
        'worker-src '+(policy.worker?"'self'":"'none'"),
        'frame-src '+(policy.frame?"'self'":"'none'")
    ]
    return `<meta http-equiv="Content-Security-Policy" content="${rules.join('; ')}">
    <meta name="referrer" content="no-referrer">`
}

function editorViews(comparison) {
    const views = comparison
        ? [['split', '比較'], ['left', '左を編集'], ['right', '右を編集']]
        : [['split', '分割'], ['editor', '編集'], ['preview', 'プレビュー']]
    const buttons = views.map(([id, label]) =>
        `<button class="view-button" data-view="${id}" aria-pressed="${id === 'split'}" aria-controls="workspace" type="button">${label}</button>`)
    return `<div class="view-controls">
                <div class="view-switch ui-switch" role="group" aria-label="表示モード">${buttons.join('')}</div>
                <button type="button" class="ui-button" id="expand-workspace" aria-label="作業領域を広げる" aria-pressed="false" title="作業領域を広げる"><!-- TOOL_ICON expand --><!-- TOOL_ICON shrink --></button>
            </div>`
}

export function toolPage(html, tool, recovery) {
    const id = recovery ? 'recovery' : tool.slug
    const title=escape(recovery?'保存内容の復旧':tool.title)
    const description=escape(recovery?'プレビューやMonacoを起動せず、このブラウザに保存された3ファイルを取り出します。':tool.description)
    const editor = html.includes('<!-- EDITOR_VIEWS -->')
    const heading=`<div class="ui-heading">${crumbs([['../','Tools'],[null,recovery?'Web IDE 復旧':tool.title]])}<p class="ui-eyebrow">${escape(recovery?'Web IDE':tool.category)}</p>
            <h1>${title}</h1><p class="ui-description">${description}</p></div>`
    for (const slot of ['TOOL_HEAD','TOOL_HEADING','SITE_HEADER']) {
        if(html.split('<!-- '+slot+' -->').length!==2) throw Error('Expected one '+slot+' in '+id)
    }
    const policy = policies[id]
    if (!policy?.note) throw Error('Missing data handling policy: '+id)
    if (/http-equiv=["']Content-Security-Policy|\son\w+\s*=|<script(?![^>]*\bsrc=)/i.test(html))
        throw Error('Use shared CSP and external script files: '+id)
    const head = `<!doctype html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${description}">
    ${recovery ? '<meta name="robots" content="noindex">' : directoryTags('tools','/'+tool.slug+'/',tool.title,tool.description)}
    <title>${title} | oz-coden tools</title>
    ${securityMeta(policy)}
    <script src="../vendor/ui/ui.js"></script>
    <link rel="stylesheet" href="../vendor/ui/ui.css">
    <link rel="stylesheet" href="../vendor/ui/notice.css">
    <link rel="stylesheet" href="../vendor/ui/workspace.css">
    ${editor ? '<link rel="stylesheet" href="../vendor/ui/editor.css">\n    <script src="../vendor/ui/editor.js" defer></script>' : ''}
    ${recovery?'':'<link rel="stylesheet" href="style.css">'}`
    const disclosure = `<details class="tool-data">
        <summary>入力データと外部通信</summary>
        <p>${policy.note}</p>
        ${policy.warning?`<p>${policy.warning}</p>`:''}
        ${policy.library?`<p>${policy.library} はこのサイトから読み込みます。</p>`:''}
        <p>表示テーマはこのブラウザに保存します。利用状況の把握に <a href="https://www.cloudflare.com/web-analytics/" target="_blank" rel="noopener noreferrer">Cloudflare Web Analytics</a> を使う場合、ページのパスや読み込み時間などをCloudflareに送信します。ツールの入力内容を解析用に送ることはありません。</p>
    </details>`
    if (Boolean(policy.warning)!==html.includes('<!-- DATA_WARNING -->')) throw Error('Check warning placement: '+id)
    return html.replace('<!-- TOOL_HEAD -->',head)
        .replace('<!-- TOOL_HEADING -->',heading)
        .replace('<!-- EDITOR_VIEWS -->', () => editorViews(id === 'diff-merge'))
        .replace('<!-- DATA_WARNING -->',policy.warning||'')
        .replace('</main>',disclosure+'\n    </main>')
}
