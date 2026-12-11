#!/usr/bin/env node
/**
 * Event Horizon — release packager.
 * Copies only the files the game needs at runtime into dist/ and stamps the
 * service worker's cache name with a hash of everything it serves, so every
 * release invalidates players' offline caches automatically.
 *
 * Usage: node tools/package.mjs [outDir=dist]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'dist');
const RUNTIME = ['index.html', 'manifest.json', 'sw.js', 'styles', 'src', 'assets'];

// The output folder is wiped first, so it must be a fresh subfolder that holds no source
const PROTECTED = [...RUNTIME, 'tools', '.git', 'node_modules'].map((p) => path.join(ROOT, p));
const overlaps = (p) => OUT === p || OUT.startsWith(p + path.sep) || p.startsWith(OUT + path.sep);
if (OUT === ROOT || !OUT.startsWith(ROOT + path.sep) || PROTECTED.some(overlaps)) {
    throw new Error(`Refusing to package into ${OUT}: use a subfolder of ${ROOT} that holds no source (default: dist)`);
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const hash = crypto.createHash('sha256');
const copied = [];
function copy(rel) {
    const src = path.join(ROOT, rel);
    const st = fs.statSync(src);
    if (st.isDirectory()) {
        for (const name of fs.readdirSync(src).sort()) copy(path.join(rel, name));
        return;
    }
    const dst = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    if (rel !== 'sw.js') {
        hash.update(rel);
        hash.update(fs.readFileSync(src));
    }
    copied.push(rel);
}
for (const rel of RUNTIME) copy(rel);

// Every file the service worker precaches must exist in the package.
const swPath = path.join(OUT, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');
const listed = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
const missing = listed.filter((p) => !fs.existsSync(path.join(OUT, p)));
if (missing.length) throw new Error(`sw.js precaches missing files: ${missing.join(', ')}`);

const stamp = hash.digest('hex').slice(0, 10);
const stamped = sw.replace(/const CACHE_NAME = '[^']*';/, `const CACHE_NAME = 'event-horizon-${stamp}';`);
if (stamped === sw) throw new Error('Could not find CACHE_NAME in sw.js');
fs.writeFileSync(swPath, stamped);

const bytes = copied.reduce((s, rel) => s + fs.statSync(path.join(OUT, rel)).size, 0);
console.log(`Packaged ${copied.length} files (${(bytes / 1048576).toFixed(2)} MiB) into ${path.relative(ROOT, OUT)}/ — cache ${stamp}`);
