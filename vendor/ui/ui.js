/* Copyright (c) 2026 oz-coden. All rights reserved. */
(function () {
    'use strict';
    const key = 'oz-theme';
    const read = (name, fallback = null) => {
        try { return localStorage.getItem(name) ?? fallback; } catch (_) { return fallback; }
    };
    const write = (name, value) => {
        try { localStorage.setItem(name, value); return true; } catch (_) { return false; }
    };
    const readJSON = (name, fallback) => {
        try { return JSON.parse(read(name, 'null')) ?? fallback; } catch (_) { return fallback; }
    };
    const media = matchMedia('(prefers-color-scheme: dark)');
    let preference = 'auto';
    function applyTheme(value) {
        preference = ['dark', 'light'].includes(value) ? value : 'auto';
        const theme = preference === 'auto' ? (media.matches ? 'dark' : 'light') : preference;
        document.documentElement.dataset.theme = theme;
        document.querySelectorAll('select[data-oz-theme]').forEach(select => {
            select.value = preference;
        });
        window.dispatchEvent(new CustomEvent('themeChanged', { detail: theme }));
    }
    media.addEventListener('change', () => {
        if (preference === 'auto') applyTheme('auto');
    });
    document.addEventListener('change', event => {
        if (!event.target.matches('select[data-oz-theme]')) return;
        applyTheme(event.target.value);
        write(key, preference);
    });
    async function copyText(text) {
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
        const input = document.createElement('textarea');
        input.value = text;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        try { if (!document.execCommand('copy')) throw new Error('コピーできませんでした。'); }
        finally { input.remove(); }
    }
    const group='.oz-group';
    function closeMenus(except){
      for(const d of document.querySelectorAll('.oz-group details[open]')){
        if(!except?.contains(d)) d.open=false;
      }
    }
    document.addEventListener('pointerover',e=>{
      const g=e.target.closest(group);
      if(e.pointerType!=='mouse'||!g||g.contains(e.relatedTarget))return;
      closeMenus(g);
      g.querySelector('details').open=true;
    });
    document.addEventListener('pointerout',e=>{
      const g=e.target.closest(group);
      if(e.pointerType==='mouse'&&g&&!g.contains(e.relatedTarget)&&!g.contains(document.activeElement))
        g.querySelector('details').open=false;
    });
    for(const event of ['click','focusin'])document.addEventListener(event,e=>closeMenus(e.target.closest(group)));
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape')return;
      const d=document.querySelector('.oz-group details[open]');
      if(d?.contains(document.activeElement)) d.querySelector('summary').focus();
      closeMenus();
    });

    let catalog;
    function openSearch(opener){
      const en=document.documentElement.lang==='en';
      const t=(ja,english)=>en?english:ja;
      const dialog=document.createElement('dialog');
      dialog.className='oz-search';
      dialog.setAttribute('aria-label',opener.title);
      dialog.innerHTML='<form><input type="search" autocomplete="off" autofocus><button type="button"></button></form><output role="status"></output><div class="oz-results"></div>';
      const input=dialog.querySelector('input'), status=dialog.querySelector('output'), results=dialog.lastElementChild;
      input.placeholder=t('作品・教材・ツール・ゲームを検索','Search projects, lessons, tools and games');
      input.setAttribute('aria-label',opener.title);
      const close=dialog.querySelector('button');
      close.textContent=t('閉じる','Close');
      close.onclick=()=>dialog.close();
      dialog.onclose=()=>{dialog.remove();opener.focus({preventScroll:true})};
      dialog.onclick=e=>{
        const r=dialog.getBoundingClientRect();
        if(e.target===dialog&&(e.clientY>r.bottom||e.clientY<r.top||e.clientX<r.left||e.clientX>r.right))dialog.close();
      };
      const message=opener.parentElement.querySelector('.oz-message');
      if(message)message.textContent='';
      document.body.append(dialog);
      dialog.showModal();
      input.focus();
      status.textContent=t('読み込み中…','Loading…');
      const normalize=s=>s.normalize('NFKC').toLowerCase().trim();
      let items=[];
      function update(){
        const words=normalize(input.value).split(/\s+/).filter(Boolean);
        const hits=items.filter(x=>words.every(w=>x.text.includes(w)));
        const score=x=>words.reduce((n,w)=>n+(x.key===w?5:x.key.includes(w)?2:0),0);
        if(words.length)hits.sort((a,b)=>score(b)-score(a));
        status.textContent=hits.length?t(hits.length+'件 · 検索語は送信されません',hits.length+' results · Local search'):t('該当なし。別の言葉で検索してください。','No matches. Try another term.');
        results.replaceChildren(...hits.map(({row:[type,title,summary,url]})=>{
          const a=document.createElement('a'), tag=document.createElement('small'), desc=document.createElement('span');
          tag.textContent=type;
          desc.textContent=summary;
          a.href=url;
          a.append(tag,title,desc);
          if(location.hostname==='tools.oz-coden.com'){a.target='_blank';a.rel='noopener noreferrer'}
          return a;
        }));
        results.scrollTop=0;
      }
      dialog.querySelector('form').onsubmit=e=>{e.preventDefault();results.querySelector('a')?.click()};
      dialog.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.isComposing)return;
        if(e.key==='Escape'){e.preventDefault();dialog.close();return}
        const next=e.key==='ArrowDown', prev=e.key==='ArrowUp';
        if(!next&&!prev)return;
        if(e.target===input&&next){e.preventDefault();results.firstElementChild?.focus()}
        else if(results.contains(e.target)){e.preventDefault();(next?e.target.nextElementSibling:e.target.previousElementSibling||input)?.focus()}
      });
      catalog??=fetch('https://oz-coden.com/search-index.json',{credentials:'omit',referrerPolicy:'no-referrer'})
        .then(r=>{if(!r.ok)throw Error();return r.json()});
      catalog.then(rows=>{
        items=rows.map(row=>({row,key:normalize(row[1]),text:normalize(row.join(' '))}));
        input.oninput=update;
        update();
      }).catch(()=>{
        catalog=null;
        status.textContent=t('検索データを取得できません。閉じて再度お試しください。','Search unavailable. Close and try again.');
      });
    }
    document.addEventListener('click',async e=>{
      const search=e.target.closest('.oz-find');
      if(search&&!document.querySelector('script[src^="/_share/mine.js"]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
        e.preventDefault();
        openSearch(search);
        return;
      }
      const button=e.target.closest('[data-page-copy]');
      if(!button)return;
      const message=button.nextElementSibling;
      const url=new URL(location.href);
      url.hash=url.search='';
      if(location.hostname==='play.oz-coden.com'&&new URLSearchParams(location.search).get('mode')==='expert')url.search='?mode=expert';
      const anchor=location.hash.slice(1);
      if(location.hostname==='oz-coden.com'&&/^(?:citation|(?:part|section|obj|term|source)-[a-z0-9-]+)$/.test(anchor)
          &&document.getElementById(anchor))url.hash=location.hash;
      clearTimeout(button.timer);
      try{
        await copyText(url.href);
        message.textContent=document.documentElement.lang==='en'?'URL copied':'URLをコピーしました';
      }catch{message.textContent=url.href}
      button.timer=setTimeout(()=>{message.textContent=''},3000);
    });

    window.OzUI = Object.freeze({ read, write, readJSON, copyText });
    applyTheme(read(key));
    document.addEventListener('DOMContentLoaded', () => {
        for (const control of document.querySelectorAll('.ui-theme, [data-oz-open], [data-page-copy]')) control.hidden = false;
        for (const button of document.querySelectorAll('.ui-copy[data-path]')) {
            const message = button.nextElementSibling;
            const url = new URL(button.dataset.path, 'https://link.oz-coden.com').href;
            let timer;
            button.hidden = false;
            button.onclick = async () => {
                clearTimeout(timer);
                try {
                    await copyText(url);
                    button.classList.add('is-copied');
                    message.textContent = 'コピーしました';
                    timer = setTimeout(() => {
                        button.classList.remove('is-copied');
                        message.textContent = '';
                    }, 2200);
                } catch {
                    button.classList.remove('is-copied');
                    message.textContent = 'コピー用URL　' + url;
                }
            };
        }
        applyTheme(preference);
    });
    window.addEventListener('storage', event => { if (event.key === key || event.key === null) applyTheme(event.newValue); });
  document.addEventListener('click', event => {
    const target = event.target;
    const opener = target.closest('[data-oz-open]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.ozOpen);
      if (dialog?.matches('dialog[data-oz-info]') && !dialog.open) dialog.showModal();
      return;
    }
    const dialog = target.closest('dialog[data-oz-info]');
    if (!dialog) return;
    if (target.closest('[data-oz-close]')) {
      dialog.close();
    } else if (target === dialog) {
      const rect = dialog.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) dialog.close();
    }
  });
})();
