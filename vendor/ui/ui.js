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
    window.OzUI = Object.freeze({ read, write, readJSON, copyText });
    applyTheme(read(key));
    document.addEventListener('DOMContentLoaded', () => {
        for (const control of document.querySelectorAll('.ui-theme, [data-oz-open]')) control.hidden = false;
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
