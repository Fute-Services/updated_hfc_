import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadAll, getStatus, isStandalone, markInstalled, storageInfo } from './offlineStore';
import type { OfflineStatus, Progress } from './offlineStore';

// Shown only inside the installed app, or on the website when the URL has ?offline
// (e.g. https://hiranandanifortunecity.com/?offline). Normal website visitors never see it.

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);

// The offline-app build (npm run build:offline) sets VITE_OFFLINE_APP=1: there the panel is always on.
// In a normal browser tab it shows nothing (install with the browser's Install button); the full download starts by itself only
// inside the installed app (after the user has installed it). The normal website build is unaffected.
const OFFLINE_APP = import.meta.env.VITE_OFFLINE_APP === '1';

type BeforeInstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function OfflinePanel() {
  const [installed, setInstalled] = useState(() => isStandalone());
  const [enabled] = useState(() => OFFLINE_APP || isStandalone() || new URLSearchParams(location.search).has('offline'));
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).has('offline'));
  const [status, setStatus] = useState<OfflineStatus | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [space, setSpace] = useState<{ quota: number; usage: number } | null>(null);
  const [installEvt, setInstallEvt] = useState<BeforeInstallPrompt | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!('caches' in window)) { setMessage('This browser cannot store the app offline.'); return; }
    try { setStatus(await getStatus()); } catch (e) { setMessage(String(e)); }
    const s = await storageInfo(); setSpace({ quota: s.quota, usage: s.usage });
  }, []);

  useEffect(() => { if (enabled) refresh(); }, [enabled, refresh]);

  useEffect(() => {
    const onPrompt = (e: Event) => { setInstallEvt(e as BeforeInstallPrompt); }; // keep the browser's own install prompt
    window.addEventListener('beforeinstallprompt', onPrompt);
    // after "Install", the page continues inside the app window: start from there
    const onInstalled = () => { markInstalled(); setInstallEvt(null); setInstalled(true); };
    window.addEventListener('appinstalled', onInstalled);
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMode = () => setInstalled(isStandalone());
    mq?.addEventListener?.('change', onMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      mq?.removeEventListener?.('change', onMode);
    };
  }, []);

  const start = async () => {
    setRunning(true); setMessage('');
    const ctrl = new AbortController(); abortRef.current = ctrl;
    try {
      const p = await downloadAll(setProgress, ctrl.signal);
      if (ctrl.signal.aborted) setMessage('Paused. Tap "Resume" to continue from where it stopped.');
      else if (p.failed) setMessage(`${p.failed} file(s) could not be downloaded. Check the internet and tap "Resume".`);
      else setMessage('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    setRunning(false);
    await refresh();
  };

  const pause = () => abortRef.current?.abort();

  // Only inside the installed app the full download starts by itself (and resumes after a restart)
  // as soon as the app is opened with internet. A normal browser tab never downloads by itself.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!installed || autoStarted.current || running || !status?.manifest) return;
    if (status.missing.length === 0 || !navigator.onLine) return;
    autoStarted.current = true;
    start();
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled) return null;

  const total = status?.manifest?.total ?? 0;
  const done = running && progress ? progress.doneBytes : status?.doneBytes ?? 0;
  const pct = total ? Math.floor((done / total) * 100) : 0;
  const complete = !!status?.manifest && status.missing.length === 0;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Offline-app build opened in a normal browser tab: show nothing and download nothing.
  // The user installs with the browser's own Install button; the download starts inside the installed app.
  if (OFFLINE_APP && !installed) return null;

  // Small floating button. Hidden inside the installed app once everything is downloaded.
  if (!open) {
    if (complete && installed) return null;
    if (running) {
      // clearly visible banner while the offline download runs
      return (
        <button
          onClick={() => setOpen(true)}
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[99999] w-[min(92vw,420px)] rounded-xl bg-black/85 text-white px-4 py-2 shadow-2xl text-left"
          style={{ fontFamily: 'system-ui, sans-serif' }}
        >
          <div className="flex justify-between text-xs font-semibold mb-1">
            <span>Downloading for offline use… {pct}%</span>
            <span>{mb(done)} / {mb(total)}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/25 overflow-hidden">
            <div className="h-full bg-[#fdaf17] transition-all" style={{ width: `${pct}%` }} />
          </div>
        </button>
      );
    }
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-3 left-3 z-[99999] rounded-full bg-black/75 text-white text-xs font-semibold px-3 py-2 shadow-lg"
      >
        {running ? `Downloading ${pct}%` : status?.manifest && status.doneCount > 0 && !complete ? 'Update / resume offline download' : 'Download for offline'}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-4" style={{ fontFamily: 'system-ui, sans-serif' }}>
      <div className="w-full max-w-md rounded-2xl bg-white text-gray-900 p-5 shadow-2xl">
        <div className="flex items-center gap-3 mb-3">
          <img src="/icons/icon-192.png" alt="" className="w-10 h-10 rounded-lg" />
          <div>
            <div className="font-bold text-base leading-tight">Hiranandani Communities</div>
            <div className="text-xs text-gray-500">Offline app</div>
          </div>
          <button onClick={() => setOpen(false)} className="ml-auto text-gray-500 text-xl leading-none px-2" aria-label="Close">×</button>
        </div>

        {!status?.manifest && !message && <p className="text-sm">Checking…</p>}

        {status?.manifest && (
          <>
            <div className="h-3 w-full rounded-full bg-gray-200 overflow-hidden">
              <div className="h-full bg-[#fdaf17] transition-all" style={{ width: `${complete ? 100 : pct}%` }} />
            </div>
            <div className="flex justify-between text-xs text-gray-600 mt-1">
              <span>{complete ? 100 : pct}%</span>
              <span>{mb(done)} / {mb(total)}</span>
            </div>
            <p className="text-sm mt-3">
              {complete
                ? 'Offline ready ✅ Everything is on this device. The app works without internet.'
                : running
                  ? 'Downloading… Keep this screen open and the device on Wi-Fi.'
                  : status.doneCount > 0
                    ? `${status.missing.length} file(s) still to download (new or updated content).`
                    : `Download everything once (${mb(total)}) to use the app without internet.`}
            </p>
            {!status.online && !complete && <p className="text-xs text-red-600 mt-1">No internet right now.</p>}
          </>
        )}

        {message && <p className="text-sm text-red-600 mt-2">{message}</p>}

        {space && space.quota > 0 && total > 0 && !complete && space.quota - space.usage < total - done && (
          <p className="text-xs text-red-600 mt-2">Not enough free space on this device ({mb(space.quota - space.usage)} available).</p>
        )}

        <div className="flex gap-2 mt-4">
          {!complete && !running && status?.manifest && (
            <button onClick={start} className="flex-1 rounded-lg bg-black text-white text-sm font-semibold py-2">
              {status.doneCount > 0 ? 'Resume' : 'Download for offline'}
            </button>
          )}
          {running && (
            <button onClick={pause} className="flex-1 rounded-lg bg-gray-200 text-sm font-semibold py-2">Pause</button>
          )}
          {complete && (
            <button onClick={refresh} className="flex-1 rounded-lg bg-gray-200 text-sm font-semibold py-2">Check for updates</button>
          )}
        </div>

        {!installed && (
          <div className="mt-4 border-t pt-3 text-xs text-gray-600">
            {installEvt ? (
              <button
                onClick={async () => { await installEvt.prompt(); setInstallEvt(null); }}
                className="w-full rounded-lg border border-black text-black text-sm font-semibold py-2"
              >
                Install app on this device
              </button>
            ) : isIOS ? (
              <>To install on iPhone / iPad: open this page in <b>Safari</b>, tap <b>Share</b> → <b>Add to Home Screen</b>.</>
            ) : (
              <>To install: open the browser menu (⋮) → <b>Install app</b> / <b>Add to Home screen</b>.</>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
