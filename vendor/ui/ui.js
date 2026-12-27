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
    // Only the three allowed display preferences can cross hosts.
    const shared = location.protocol === 'https:' && /^(?:(?:tools|play|link|share|github|papers)\.)?oz-coden\.com$/.test(location.hostname);
    function sharedTheme() {
        if (!shared) return null;
        try { return document.cookie.match(/(?:^|;\s*)oz-theme=(dark|light|auto)(?:;|$)/)?.[1] ?? null; }
        catch (_) { return null; }
    }
    function saveTheme(value) {
        if (!shared) return;
        try { document.cookie = 'oz-theme=' + value + '; Domain=oz-coden.com; Path=/; Max-Age=31536000; Secure; SameSite=Lax'; }
        catch (_) { /* Local storage and the current page remain usable. */ }
    }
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
        saveTheme(preference);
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
    const hovered=new WeakSet();
    // A click immediately after hover confirms the open menu. Subsequent
    // clicks, touch and keyboard activation use the native details toggle.
    document.addEventListener('click',e=>{
      const menu=e.target.closest('.oz-group summary')?.parentElement;
      if(menu && hovered.delete(menu) && menu.open && e.detail && e.pointerType!=='touch')e.preventDefault();
    });
    function closeMenus(except){
      for(const d of document.querySelectorAll('.oz-group details[open]')){
        if(!except?.contains(d)) d.open=false;
      }
    }
    document.addEventListener('pointerover',e=>{
      const g=e.target.closest(group);
      if(e.pointerType!=='mouse'||!g||g.contains(e.relatedTarget))return;
      closeMenus(g);
      const menu=g.querySelector('details');
      if(!menu.open){ hovered.add(menu); menu.open=true; }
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

    const normalize = text => text.normalize('NFKC').toLowerCase().trim();
    const words = text => normalize(text).split(/\s+/).filter(Boolean);
    const matches = (text, terms) => terms.every(term => text.includes(term));
    // Pair tools by their stable URL, even when two unrelated titles coincide.
    function searchItems(rows){
      const byUrl=new Map(rows.map(row=>[row[3],row]));
      const paired=new Set(), items=[];
      for(const row of rows){
        const slug=row[3].match(/^https:\/\/tools\.oz-coden\.com\/([\w-]+)\/$/)?.[1];
        const intro=slug && (byUrl.get('https://oz-coden.com/projects/'+slug+'/')||byUrl.get('https://oz-coden.com/en/projects/'+slug+'/'));
        if(intro)paired.add(intro);
        // The optional English preview holds the translated group, title and summary.
        const titles=[row[1],row[5]?.[1]].filter(Boolean).map(normalize);
        const text=normalize(row.concat(intro||[]).flat().join(' '));
        items.push({row,intro,titles,text});
      }
      return items.filter(item=>!paired.has(item.row));
    }
    function ranked(items,query){
      const terms=words(query);
      const score=({titles})=>terms.reduce((n,w)=>{
        if(titles.includes(w))return n+5;
        return titles.some(title=>title.includes(w))?n+2:n;
      },0);
      const hits=items.filter(x=>matches(x.text,terms));
      return terms.length ? hits.sort((a,b)=>score(b)-score(a)) : hits;
    }
    // Only explicit directory filters belong in history. Progress, files and
    // other form controls never enter the URL. Use stable select values.
    function bindDirectory(onChange,root=document.getElementById('filters'),extra=[]){
      const query=root.querySelector('input'), category=root.querySelector('select'), reset=root.querySelector('#reset');
      const fields=new Map([['q',query]]);
      if(category)fields.set('group',category);
      for(const el of extra)fields.set(el.dataset.filter,el);

      // Preserve native section URLs when no filters are active.
      function fragment(section){
        const params=new URLSearchParams();
        for(const [key,el] of fields){
          const value=el.type==='checkbox'?(el.checked?'1':''):el.value;
          if(value)params.set(key,value);
        }
        if(section&&params.size)params.set('section',section);
        return params.toString()||section||'';
      }
      function section(id){
        return id?.startsWith('section-')?document.getElementById(id):null;
      }
      function render(source=null){
        if(!source||root.contains(source))onChange();
        root.dispatchEvent(new CustomEvent('directorychange',{detail:source}));
      }
      function restore(){
        // Native jumps replace the fragment. Snapshot the filters on the
        // new history entry so Back/Forward also restores the preceding set.
        const hash=location.hash.slice(1);
        if(section(hash)&&history.state?.directoryFilters==null){
          history.replaceState({...history.state,directoryFilters:fragment(hash)},'');
        }
        const params=new URLSearchParams(history.state?.directoryFilters??hash);
        for(const [key,el] of fields){
          if(el.type==='checkbox')el.checked=params.get(key)==='1';
          else{
            el.value=params.get(key)||'';
            if(el.selectedIndex<0)el.selectedIndex=0;
          }
        }
        render();
        section(params.get('section'))?.scrollIntoView();
      }
      function update(source,push){
        const url=new URL(location.href);
        const hash=url.hash.slice(1);
        const jump=section(new URLSearchParams(hash).get('section')||hash);
        const directoryFilters=fragment(root.contains(source)?'':jump?.id);
        url.hash=directoryFilters;
        if(url.protocol!=='file:'&&url.href!==location.href){
          history[push?'pushState':'replaceState']({...history.state,directoryFilters},'',url);
        }
        render(source);
      }
      for(const el of fields.values()){
        const push=el.type!=='search';
        el.addEventListener(push?'change':'input',()=>update(el,push));
      }
      if(reset)reset.onclick=()=>{
        query.value='';
        if(category)category.value='';
        update(reset,true);
        query.focus();
      };
      window.addEventListener('popstate',restore);
      restore();
      root.hidden=false;
    }

    // A publication catalog can outlive a deployment of the main search index.
    const hasPapers=document.currentScript?.hasAttribute('data-paper-search');
    async function readCatalog(url){
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),5000);
      try{
        const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        if(!response.ok)throw Error('Index unavailable');
        const rows=await response.json();
        if(!Array.isArray(rows)||!rows.length||!rows.every(row=>
          Array.isArray(row)&&row.length>=4&&row.slice(0,4).every(v=>typeof v==='string')&&
          row[3].startsWith('https://')&&
          (row[5]==null||Array.isArray(row[5])&&row[5].length===3&&row[5].every(v=>typeof v==='string'))
        ))throw Error('Invalid index');
        return rows;
      }finally{clearTimeout(timeout)}
    }
    async function loadCatalog(){
      const remote=readCatalog('https://oz-coden.com/search-index.json');
      if(!hasPapers)return {rows:await remote};
      const [local,global]=await Promise.allSettled([readCatalog('/papers-index.json'),remote]);
      if(local.status==='rejected'&&global.status==='rejected')throw Error('No search index');
      if(local.status==='rejected')return {rows:global.value,partial:true};
      if(global.status==='rejected')return {rows:local.value,partial:true};
      const other=global.value.filter(row=>!row[3].startsWith('https://papers.oz-coden.com/')&&
        !row[3].startsWith('https://oz-coden.com/research/papers/'));
      return {rows:local.value.concat(other)};
    }
    function resultUrl(row,en){
      if(!en||!row[5]||row[6]==='summary'||!row[3].startsWith('https://oz-coden.com/'))return row[3];
      const url=new URL(row[3]);
      url.pathname='/en'+url.pathname;
      return url.href;
    }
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
      let items=[],partial=false;
      function update(){
        const hits=ranked(items,input.value);
        status.textContent=hits.length?t(hits.length+'件 · 検索語は送信されません',hits.length+' results · Local search'):t('該当なし。別の言葉で検索してください。','No matches. Try another term.');
        if(partial)status.textContent+=t('（取得できた索引のみ）',' (partial index)');
        results.replaceChildren(...hits.map(({row,intro})=>{
          const [type,title,summary]=en&&row[5]?row[5]:row;
          const url=resultUrl(row,en);
          const a=document.createElement('a'), tag=document.createElement('small'), desc=document.createElement('span');
          tag.textContent=en&&row[3].startsWith('https://oz-coden.com/')&&(!row[5]||row[6]==='summary')
            ?type+' · Japanese only':type;
          desc.textContent=summary;
          a.href=url;
          a.append(tag,title,desc);
          if(location.hostname==='tools.oz-coden.com'){a.target='_blank';a.rel='noopener noreferrer'}
          if(!intro)return a;
          const pair=document.createElement('div'),info=a.cloneNode(false);
          pair.className='oz-pair';
          info.href=resultUrl(intro,en);
          info.textContent=t('紹介','About');
          info.setAttribute('aria-label',title+t('の紹介',' overview'));
          pair.append(a,info);
          return pair;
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
        if(e.target===input&&next){e.preventDefault();results.querySelector('a')?.focus()}
        else if(results.contains(e.target)){
          e.preventDefault();
          const links=[...results.querySelectorAll('a')],index=links.indexOf(e.target);
          (next?links[index+1]:links[index-1]||input)?.focus();
        }
      });
      catalog??=loadCatalog();
      catalog.then(index=>{
        partial=!!index.partial;
        if(partial)catalog=null;
        items=searchItems(index.rows);
        input.oninput=update;
        update();
      }).catch(()=>{
        catalog=null;
        status.textContent=t('検索データを取得できません。閉じて再度お試しください。','Search unavailable. Close and try again.');
      });
    }
    // Rebuild instead of copying arbitrary query strings or search fragments.
    function pageUrl(anchor=location.hash.slice(1)){
      const url=new URL(location.href);
      url.hash=url.search='';
      if(location.hostname==='play.oz-coden.com'&&new URLSearchParams(location.search).get('mode')==='expert')url.search='?mode=expert';
      if(['oz-coden.com','papers.oz-coden.com'].includes(location.hostname)){
        if(/^(?:citation|(?:part|section|obj|term|source)-[a-z0-9-]+)$/.test(anchor)
            &&document.getElementById(anchor))url.hash=anchor;
      }
      return url.href;
    }
    document.addEventListener('click',async e=>{
      // Keep directory filters and deep links in the URL. Without scripts,
      // the anchor still moves focus to the native main landmark.
      const skip=e.target.closest('.oz-skip');
      if(skip&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
        const target=document.getElementById(skip.hash.slice(1));
        if(target){
          e.preventDefault();
          target.focus({preventScroll:true});
          target.scrollIntoView({block:'start'});
        }
        return;
      }
      const search=e.target.closest('.oz-find');
      if(search&&!document.querySelector('script[src^="/_share/mine.js"]')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
        e.preventDefault();
        openSearch(search);
        return;
      }
      const button=e.target.closest('[data-page-copy]');
      if(!button)return;
      const message=button.nextElementSibling;
      const url=pageUrl();
      clearTimeout(button.timer);
      try{
        await copyText(url);
        message.textContent=document.documentElement.lang==='en'?'URL copied':'URLをコピーしました';
      }catch{message.textContent=url}
      button.timer=setTimeout(()=>{message.textContent=''},3000);
    });

    window.OzUI = Object.freeze({ read, write, readJSON, copyText, pageUrl, normalize, words, matches, searchItems, ranked, bindDirectory });
    const initial = sharedTheme();
    applyTheme(initial ?? read(key));
    if (!initial && preference !== 'auto') saveTheme(preference);
    function refreshTheme(){
        const value = sharedTheme();
        if (value && value !== preference) applyTheme(value);
    }
    window.addEventListener('pageshow', refreshTheme);
    window.addEventListener('focus', refreshTheme);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshTheme(); });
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
    window.addEventListener('storage', event => { if (event.key === key || event.key === null) applyTheme(sharedTheme() ?? event.newValue); });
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
