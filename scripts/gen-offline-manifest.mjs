// Runs after `vite build`. Lists every file in dist/ (with size and content hash) in
// dist/offline-manifest.json. The "Download for offline" panel downloads exactly these files.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve(process.argv[2] || 'dist'); // build folder (default dist/)
const OUT = path.join(DIST, 'offline-manifest.json');
const SKIP = new Set(['offline-manifest.json', 'sw.js', '_redirects']);
// host config files: never served to browsers (IIS / Apache / Netlify), so never downloaded
const SKIP_NAME = new Set(['_redirects', '.htaccess', 'web.config', '_headers', 'vercel.json']);
const SKIP_EXT = /\.(txt|md|map)$/i;

function hashFile(file) {
  const h = crypto.createHash('sha1');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(4 * 1024 * 1024);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest('hex').slice(0, 12);
}

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const st = fs.statSync(full); // follows links
    if (st.isDirectory()) { walk(full); continue; }
    const rel = path.relative(DIST, full).split(path.sep).join('/');
    if (SKIP.has(rel) || SKIP_NAME.has(e.name.toLowerCase()) || SKIP_EXT.test(rel)) continue;
    // encode the way browsers encode request paths (spaces etc.), so cache keys match the real requests
    const u = '/' + rel.split('/').map((s) => encodeURI(s).replace(/#/g, '%23').replace(/\?/g, '%3F')).join('/');
    files.push({ u, s: st.size, r: hashFile(full) });
  }
})(DIST);

files.sort((a, b) => a.u.localeCompare(b.u));
const total = files.reduce((t, f) => t + f.s, 0);
const version = crypto.createHash('sha1').update(files.map((f) => f.u + f.r).join('|')).digest('hex').slice(0, 12);
fs.writeFileSync(OUT, JSON.stringify({ version, total, count: files.length, files }));
console.log(`offline-manifest.json: ${files.length} files, ${(total / 1e6).toFixed(1)} MB, version ${version}`);
