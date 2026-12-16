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
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('コピーできませんでした。');
    }
    window.OzUI = Object.freeze({ read, write, readJSON, copyText });
    applyTheme(read(key));
    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-ui-header]').forEach(header => {
            const title = document.createElement('span');
            title.className = 'ui-header-title';
            title.textContent = header.dataset.title === 'Tools' ? '' : header.dataset.title || '';
            const nav = document.createElement('nav');
            nav.className = 'ui-nav';
            nav.setAttribute('aria-label', '共通ナビゲーション');
            const home = document.createElement('a');
            home.href = header.dataset.home || 'https://tools.oz-coden.com/';
            home.textContent = 'ツール一覧';
            if (header.dataset.home) nav.append(home);
            if (header.dataset.source) {
                const source = document.createElement('a');
                const url = new URL(header.dataset.source, location.href);
                if (url.protocol === 'https:') {
                    source.href = url.href;
                    source.textContent = 'GitHub';
                    source.target = '_blank';
                    source.rel = 'noopener noreferrer';
                    nav.append(source);
                }
            }
            const select = document.createElement('select');
            select.dataset.ozTheme = '';
            select.setAttribute('aria-label', '表示テーマ');
            select.add(new Option('端末に合わせる', 'auto'));
            select.add(new Option('ライト', 'light'));
            select.add(new Option('ダーク', 'dark'));
            nav.append(select);
            header.append(title, nav);
        });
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
