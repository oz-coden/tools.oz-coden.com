// One set of view controls for the Markdown, web and comparison editors.
// Changing a view only affects layout. It never runs or replaces user content.
(() => {
    const workspace = document.getElementById('workspace');
    const buttons = Array.from(document.querySelectorAll('.view-switch button[data-view]'));
    for (const button of buttons) {
        button.addEventListener('click', () => {
            if (workspace.dataset.view === button.dataset.view) return;
            workspace.dataset.view = button.dataset.view;
            for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
            workspace.dispatchEvent(new Event('viewchange'));
        });
    }
    const moreActions = document.getElementById('more-actions');
    moreActions?.addEventListener('click', () => {
        moreActions.setAttribute('aria-expanded', String(moreActions.getAttribute('aria-expanded') !== 'true'));
    });
    const expand = document.getElementById('expand-workspace');
    expand.addEventListener('click', () => {
        const wide = document.body.classList.toggle('expanded-editor');
        expand.setAttribute('aria-pressed', String(wide));
        expand.title = wide ? '通常の表示に戻す' : '作業領域を広げる';
        if (wide) window.scrollTo(0, 0);
        else expand.scrollIntoView({ block: 'nearest' });
    });
})();
