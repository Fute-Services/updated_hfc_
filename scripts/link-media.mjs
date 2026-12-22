// Links the offline media (videos, 360 tours, images) and the built Elena / Ebony / Golden Willows apps into public/ without copying them.
// The media lives outside the repo (too big for git). Default location: D:/FortuneCity
// Usage: npm run media:link            (or  MEDIA_ROOT=E:/somewhere npm run media:link)
import fs from 'node:fs';
import path from 'node:path';

const MEDIA_ROOT = process.env.MEDIA_ROOT || 'D:/FortuneCity';
// links are created inside public/ (all of them are git-ignored)

// public/<link>  ->  <MEDIA_ROOT>/<source>
const LINKS = {
  // videos and 360 tours (shared by Fortune City, Elena, Ebony and Golden Willows)
  'media/videos/Arena': 'Videos/Arena',
  'media/videos/Club_House': 'Videos/Club_House',
  'media/videos/Golden_Willows': 'Videos/Golden_Willows',
  'media/videos/Elena': 'Videos/Elena',
  'media/videos/Ebony': 'Videos/Ebony',
  'media/tours/Entrance_360_Tour_VR10': '360_Tours/Entrance_360_Tour_VR10',
  'media/tours/Arena_Home_360_Tour': '360_Tours/Arena_Home_360_Tour',
  'media/tours/Location_360_Tour_HFC': '360_Tours/Location_360_Tour_HFC',
  'media/tours/Elena_360_Tour_EBONY': '360_Tours/Elena_360_Tour_EBONY',
  'media/tours/Ebony_360_Tour_VR06': '360_Tours/Ebony_360_Tour_VR06',
  'media/tours/Golden_Willows_Entrance_360_Tour_Panvel': '360_Tours/Golden_Willows_Entrance_360_Tour_Panvel',
  // Golden Willows images (normally on Cloudflare Images)
  'media/images/golden-willows': 'Images/Golden_Willows',
  // the other sites, built with their base path (see scripts/build-apps.mjs)
  'elena': 'Apps/elena',
  'ebony': 'Apps/ebony',
  'golden-willows': 'Apps/golden-willows',
};

let ok = 0;
for (const [link, src] of Object.entries(LINKS)) {
  const target = path.resolve(MEDIA_ROOT, src);
  const dest = path.join(path.resolve('public'), link);
  if (!fs.existsSync(target)) {
    console.warn(`missing source: ${target}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let st = null;
  try { st = fs.lstatSync(dest); } catch { /* not there yet */ }
  if (st) {
    if (!st.isSymbolicLink()) {               // a real folder/file: never delete it
      console.warn(`skipped (not a link, left untouched): ${dest}`);
      continue;
    }
    if (path.resolve(fs.readlinkSync(dest)) === target) { ok++; continue; } // already correct
    fs.unlinkSync(dest);                      // removes only the link, never the target's files
  }
  fs.symlinkSync(target, dest, 'junction');
  ok++;
}
console.log(`linked ${ok}/${Object.keys(LINKS).length} media folders into public/ (from ${MEDIA_ROOT})`);
