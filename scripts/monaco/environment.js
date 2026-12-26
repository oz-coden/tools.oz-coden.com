// All generated modules and workers live in the same asset directory.
const files = MONACO_WORKERS;
globalThis.MonacoEnvironment = {
    getWorker(_, label) {
        const file = { html: files.html, css: files.css, javascript: files.ts, typescript: files.ts }[label] || files.editor;
        return new Worker(new URL(file, import.meta.url), { type: 'module', name: label });
    }
};
