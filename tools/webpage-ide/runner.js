// Only execute in an opaque sandbox. A standalone visit must never run supplied code.
(() => {
    const run = new URLSearchParams(location.search).get('run');
    if (!run || parent === window || window.origin !== 'null') return;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({data}) => {
        channel.port1.close();
        const html = buildPreview(data.html, data.css, data.js);
        document.open();
        document.write(html);
        document.close();
    };
    parent.postMessage(run, location.origin, [channel.port2]);
})();
