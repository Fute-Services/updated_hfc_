// Full offline-app build, kept entirely on the media drive (default D:/FortuneCity):
//   1. builds Elena, Ebony and Golden Willows        -> <MEDIA_ROOT>/Apps/<name>
//   2. links media + apps into public/ (junctions, no copies)
//   3. builds this site with everything inside        -> <MEDIA_ROOT>/Build/site
//   4. writes offline-manifest.json for the download panel
// Usage: npm run build:offline        (MEDIA_ROOT=E:/x npm run build:offline for another drive)
import { execSync } from 'node:child_process';
import path from 'node:path';

const MEDIA_ROOT = process.env.MEDIA_ROOT || 'D:/FortuneCity';
const OUT = path.join(MEDIA_ROOT, 'Build', 'site');
const run = (cmd) => { console.log(`\n> ${cmd}`); execSync(cmd, { stdio: 'inherit' }); };

run('node scripts/build-apps.mjs');
run('node scripts/link-media.mjs');
execSync(`npx tsc -b && npx vite build --outDir "${OUT}" --emptyOutDir`, { stdio: "inherit", env: { ...process.env, VITE_OFFLINE_APP: "1" } }); // offline-app mode: auto download
run(`node scripts/gen-offline-manifest.mjs "${OUT}"`);
console.log(`\nOffline build ready in ${OUT}`);
