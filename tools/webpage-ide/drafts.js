'use strict';

// Serialize the comparison and write across editors and the recovery page.
// Keep the existing per-file storage keys, including intentionally empty files.
const IdeDrafts = (() => {
    const types = Object.keys(IdeFiles.names);
    const key = type => 'web_ide_' + type;
    const backup = type => 'web_ide_pending_' + type;
    function exclusive(callback) {
        if (navigator.locks) return navigator.locks.request('web-ide-drafts', callback);
        return Promise.resolve().then(callback);
    }
    function snapshot() {
        const saved = {}, codes = {};
        for (const type of types) {
            try { saved[type] = localStorage.getItem(key(type)); }
            catch { /* An unknown value must never be treated as an empty slot. */ }
            codes[type] = saved[type] ?? IdeFiles.defaults[type];
        }
        return { saved, codes, readable: types.every(type => Object.hasOwn(saved, type)) };
    }
    function pendingFiles() {
        const files = {};
        for (const type of types) {
            const value = sessionStorage.getItem(backup(type));
            if (value !== null) files[type] = value;
        }
        return files;
    }
    function changed(saved, type) {
        if (!Object.hasOwn(saved, type)) throw Error('Cannot verify draft');
        return localStorage.getItem(key(type)) !== saved[type];
    }
    async function clear(saved) {
        return exclusive(() => {
            // Check all files before removing any. A stale confirmation must
            // not erase another tab's work, even before its storage event.
            if (types.some(type => changed(saved, type))) return false;
            for (const type of types) {
                localStorage.removeItem(key(type));
                saved[type] = null;
            }
            return true;
        });
    }
    function editor(notify) {
        const { saved, codes } = snapshot();
        const conflicts = new Set(), failures = new Set(), unprotected = new Set();
        const queued = new Set();
        const state = { conflicts, failures, unprotected, queued, savedAt: null };
        function protect(type) {
            try { sessionStorage.setItem(backup(type), codes[type]); unprotected.delete(type); }
            catch { unprotected.add(type); }
        }
        function forget(type) {
            try { sessionStorage.removeItem(backup(type)); } catch { /* Storage may be disabled. */ }
            unprotected.delete(type);
        }
        for (const type of types) {
            if (!Object.hasOwn(saved, type)) failures.add(type);
            // Restore interrupted writes only in this tab. Never execute them
            // or copy them to shared storage on page load.
            let pending;
            try { pending = sessionStorage.getItem(backup(type)); } catch { continue; }
            if (pending === null) continue;
            if (pending === saved[type]) { forget(type); continue; }
            codes[type] = pending;
            conflicts.add(type);
        }
        function refresh() {
            for (const type of types) {
                try { if (changed(saved, type)) conflicts.add(type); }
                catch { failures.add(type); }
            }
            notify(state);
        }
        window.addEventListener('storage', event => {
            if (event.key === null || types.some(type => event.key === key(type))) refresh();
        });
        window.addEventListener('pageshow', refresh);
        window.addEventListener('beforeunload', event => {
            if (unprotected.size) { event.preventDefault(); event.returnValue = true; }
        });

        async function edit(type, value) {
            codes[type] = value;
            protect(type);
            if (conflicts.has(type) || queued.has(type)) { notify(state); return; }
            queued.add(type);
            notify(state);
            try {
                do {
                    await exclusive(() => {
                        if (conflicts.has(type) || changed(saved, type)) {
                            conflicts.add(type);
                            return;
                        }
                        // Coalesce edits made while waiting for the lock.
                        localStorage.setItem(key(type), codes[type]);
                        saved[type] = codes[type];
                        state.savedAt = new Date();
                        failures.delete(type);
                        forget(type);
                    });
                    // Another edit can arrive between the write and lock release.
                } while (!conflicts.has(type) && saved[type] !== codes[type]);
            } catch { failures.add(type); }
            finally { queued.delete(type); notify(state); }
        }
        async function reset() {
            if (queued.size || conflicts.size) return false;
            try {
                if (!await clear(saved)) { refresh(); return false; }
            } catch { refresh(); return false; }
            types.forEach(forget);
            failures.clear();
            state.savedAt = null;
            Object.assign(codes, IdeFiles.defaults);
            notify(state);
            return true;
        }
        function discard() {
            if (queued.size) return;
            types.forEach(forget);
            location.reload();
        }
        return { codes, edit, reset, discard, refresh };
    }
    return { snapshot, clear, editor, pendingFiles };
})();

