// Download manager for the offline app.
// Every file of the built site is listed in /offline-manifest.json (made by scripts/gen-offline-manifest.mjs).
// We copy those files into Cache Storage; public/sw.js then serves them when there is no internet.

export const CACHE = 'hfc-offline-v1';
const INDEX_KEY = '/__offline-index.json';       // url -> content hash of what is already downloaded
const MANIFEST_KEY = '/__offline-manifest.json'; // last manifest seen, so status works offline
const DOWNLOAD_HEADER = 'X-HFC-Offline';         // tells sw.js to go to the network, not the cache

export type OfflineFile = { u: string; s: number; r: string };
export type OfflineManifest = { version: string; total: number; count: number; files: OfflineFile[] };
export type OfflineStatus = {
  manifest: OfflineManifest | null;
  online: boolean;           // could the latest manifest be fetched
  doneBytes: number;
  doneCount: number;
  missing: OfflineFile[];    // not downloaded yet, or changed since
};
export type Progress = { doneBytes: number; totalBytes: number; doneCount: number; totalCount: number; failed: number };

const abs = (u: string) => location.origin + u;

async function readJson<T>(cache: Cache, key: string): Promise<T | null> {
  const res = await cache.match(abs(key));
  return res ? ((await res.json()) as T) : null;
}

async function writeJson(cache: Cache, key: string, data: unknown) {
  await cache.put(abs(key), new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
}

async function latestManifest(cache: Cache): Promise<{ manifest: OfflineManifest | null; online: boolean }> {
  try {
    const res = await fetch('/offline-manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const manifest = (await res.json()) as OfflineManifest;
    await writeJson(cache, MANIFEST_KEY, manifest);
    return { manifest, online: true };
  } catch {
    return { manifest: await readJson<OfflineManifest>(cache, MANIFEST_KEY), online: false };
  }
}

export async function getStatus(): Promise<OfflineStatus> {
  const cache = await caches.open(CACHE);
  const { manifest, online } = await latestManifest(cache);
  const index = (await readJson<Record<string, string>>(cache, INDEX_KEY)) || {};
  if (!manifest) return { manifest: null, online, doneBytes: 0, doneCount: 0, missing: [] };
  const missing = manifest.files.filter((f) => index[f.u] !== f.r);
  const doneBytes = manifest.total - missing.reduce((t, f) => t + f.s, 0);
  return { manifest, online, doneBytes, doneCount: manifest.count - missing.length, missing };
}

export async function storageInfo() {
  let persisted = false;
  try { persisted = (await navigator.storage?.persist?.()) ?? false; } catch { /* not supported */ }
  let quota = 0, usage = 0;
  try { const e = await navigator.storage?.estimate?.(); quota = e?.quota ?? 0; usage = e?.usage ?? 0; } catch { /* ignore */ }
  return { persisted, quota, usage };
}

// Big files (videos) are downloaded at most 2 at a time, so phones do not run out of memory.
const BIG = 20 * 1024 * 1024;
let bigActive = 0;
const bigWaiters: Array<() => void> = [];
async function bigSlot(size: number): Promise<() => void> {
  if (size < BIG) return () => {};
  while (bigActive >= 2) await new Promise<void>((r) => bigWaiters.push(r));
  bigActive++;
  return () => { bigActive--; bigWaiters.shift()?.(); };
}

/** Downloads one file completely and returns it ready to be stored. */
async function fetchOne(f: OfflineFile, signal: AbortSignal): Promise<Response> {
  // a file that stops arriving is aborted and tried again (generous limit: at least ~50 KB/s)
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, 60000 + f.s / 50);
  const release = await bigSlot(f.s);
  try {
    const res = await fetch(f.u, { cache: 'no-store', headers: { [DOWNLOAD_HEADER]: '1' }, signal: ctrl.signal });
    if (!res.ok) { res.body?.cancel().catch(() => {}); throw new Error(`${res.status} ${f.u}`); }
    // the host answers unknown paths with index.html (SPA) - that is a missing file, not the real one
    const type = res.headers.get('Content-Type') || '';
    if (type.includes('text/html') && !/\.html?$/i.test(f.u)) { res.body?.cancel().catch(() => {}); throw new Error(`not found ${f.u}`); }
    // Read the whole file first, then store it. Storing straight from the network stream can stall
    // in Chrome on HTTP/2 hosts (Vercel, most CDNs).
    const body = await res.blob();
    if (f.s && body.size !== f.s) throw new Error(`incomplete ${f.u}`);
    return new Response(body, { status: 200, headers: res.headers });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    release();
  }
}

/** Downloads everything that is missing. Resumable: files already downloaded are skipped. */
export async function downloadAll(onProgress: (p: Progress) => void, signal: AbortSignal, concurrency = 6): Promise<Progress> {
  const cache = await caches.open(CACHE);
  const status = await getStatus();
  if (!status.manifest) throw new Error('Cannot reach the server. Connect to the internet and try again.');
  const index = (await readJson<Record<string, string>>(cache, INDEX_KEY)) || {};
  const queue = [...status.missing];
  const p: Progress = {
    doneBytes: status.doneBytes, totalBytes: status.manifest.total,
    doneCount: status.doneCount, totalCount: status.manifest.count, failed: 0,
  };
  onProgress({ ...p });

  let sinceSave = 0;
  const save = async () => { sinceSave = 0; await writeJson(cache, INDEX_KEY, index); };

  async function worker() {
    while (queue.length && !signal.aborted) {
      const f = queue.shift()!;
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok && !signal.aborted; attempt++) {
        try {
          const res = await fetchOne(f, signal);
          await cache.put(abs(f.u), res);
          ok = true;
        } catch {
          if (!signal.aborted) await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
      if (ok) {
        index[f.u] = f.r;
        p.doneBytes += f.s; p.doneCount += 1;
        if (++sinceSave >= 50) await save();
      } else if (!signal.aborted) {
        p.failed += 1;
      }
      onProgress({ ...p });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  await save();

  // remove files that are no longer part of the site
  if (!signal.aborted && p.failed === 0) {
    const wanted = new Set(status.manifest.files.map((f) => abs(f.u)));
    wanted.add(abs(INDEX_KEY)); wanted.add(abs(MANIFEST_KEY));
    for (const req of await cache.keys()) {
      if (!wanted.has(req.url)) await cache.delete(req);
    }
    for (const u of Object.keys(index)) if (!wanted.has(abs(u))) delete index[u];
    await save();
  }
  return p;
}

// The installed app always starts at /?app=1 (see manifest.webmanifest start_url); remember that,
// so the app window is recognised even where the display-mode check is not supported.
// sessionStorage (per window), so a normal browser tab is never treated as the installed app.
const INSTALLED_FLAG = 'hfc-installed-app';
try { if (new URLSearchParams(location.search).has('app')) sessionStorage.setItem(INSTALLED_FLAG, '1'); } catch { /* private mode */ }

export function markInstalled() {
  try { sessionStorage.setItem(INSTALLED_FLAG, '1'); } catch { /* private mode */ }
}

export function isStandalone(): boolean {
  let flagged = false;
  try { flagged = sessionStorage.getItem(INSTALLED_FLAG) === '1'; } catch { /* private mode */ }
  return flagged || ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay']
      .some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches)
    || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* site still works without it */ });
  });
}
