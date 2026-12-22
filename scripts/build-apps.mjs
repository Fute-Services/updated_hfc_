// Builds Elena, Ebony and Golden Willows for the offline app: each one under its own path
// (/elena/, /ebony/, /golden-willows/) with videos / tours / images taken from /media.
// Output goes to <MEDIA_ROOT>/Apps/<name>, which scripts/link-media.mjs links into public/.
// Each repo must be on its "offline-pwa" branch and have run `npm install` once.
// Usage: npm run build:apps
import { execSync } from 'node:child_process';
import path from 'node:path';

const MEDIA_ROOT = process.env.MEDIA_ROOT || 'D:/FortuneCity';
const APPS_ROOT = process.env.APPS_ROOT || path.join(MEDIA_ROOT, 'Codebases');

const APPS = [
  { name: 'elena', dir: 'elena' },
  { name: 'ebony', dir: 'ebony' },
  { name: 'golden-willows', dir: 'golden-willows-/main' },
];

for (const app of APPS) {
  const cwd = path.join(APPS_ROOT, app.dir);
  const outDir = path.join(MEDIA_ROOT, 'Apps', app.name);
  console.log(`\n== ${app.name}  (${cwd})`);
  execSync(`npx tsc -b && npx vite build --base=/${app.name}/ --outDir "${outDir}" --emptyOutDir`, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, VITE_MEDIA_BASE: '/media', VITE_HOME_URL: '/' },
  });
}
console.log('\nAll apps built. Run "npm run media:link" once if the links in public/ are missing.');
