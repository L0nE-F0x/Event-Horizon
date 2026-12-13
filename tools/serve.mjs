// Local preview and browser tests use the same file types and cache behaviour.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.svg': 'image/svg+xml', '.png': 'image/png',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
};

export function startServer(root, port = 0) {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const pathname = req.url.split('?')[0];
            const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
            const type = MIME[path.extname(rel)];
            if (!type || rel.includes('..') || !/^(index\.html$|manifest\.json$|sw\.js$|(assets|src|styles)\/)/.test(rel)) {
                res.writeHead(404).end();
                return;
            }
            fs.readFile(path.join(root, rel), (err, data) => {
                if (err) return res.writeHead(404).end();
                res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
                res.end(data);
            });
        });
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
    });
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    const { port } = await startServer(path.resolve('dist'), Number(process.env.PORT || 4173));
    console.log('Event Horizon  •  http://127.0.0.1:' + port + '/');
}
