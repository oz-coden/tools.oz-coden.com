const { gzipSync } = require('node:zlib');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

// Serve the whole build so that tools use their published paths and shared assets.
const root = path.resolve(__dirname, '../_site');
const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain',
    '.ttf': 'font/ttf'
};
function siteServer() {
    const server = createServer(async (req, res) => {
        let pathname;
        try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
        catch { return res.writeHead(400).end(); }
        if (pathname.endsWith('/')) pathname += 'index.html';
        const file = path.resolve(root, '.' + pathname);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {
            const data = await readFile(file);
            server.emit('asset', pathname, data);
            res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
            res.end(data);
        } catch (error) {
            const missing = ['ENOENT','EISDIR','ENOTDIR'].includes(error.code);
            res.writeHead(missing ? 404 : 500).end();
        }
    });
    return server;
}

// Count each requested Monaco file once, including imports inside workers.
// This estimates a warm cache across tab changes, not elapsed time or wire bytes.
function trackMonaco(server) {
    const assets = new Map();
    function record(pathname, data) {
        if (pathname.startsWith('/vendor/monaco/')) assets.set(pathname, data);
    }
    server.on('asset', record);
    return {
        report(stage) {
            let bytes = 0;
            for (const data of assets.values()) bytes += gzipSync(data).length;
            console.log('Monaco', stage, bytes, 'gzip bytes');
        },
        stop() { server.off('asset', record); }
    };
}
module.exports = { siteServer, root, trackMonaco };
