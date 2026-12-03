import { icon } from './icons.js';
import { toast } from './ui.js';

let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  document.getElementById('bp-install-popup')?.remove();
  document.getElementById('bp-top-install')?.classList.add('hidden');
  toast('BandPilot App installed!');
});

export function isAppInstalled() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  );
}

export function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

export function showInstallGuideModal() {
  document.getElementById('bp-install-modal')?.remove();
  const ios = isIosDevice();
  const modal = document.createElement('div');
  modal.id = 'bp-install-modal';
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]';
  modal.innerHTML = `
    <div class="bp-enter neu-raised w-full max-w-sm space-y-4 rounded-[26px] p-6" role="dialog" aria-modal="true" aria-label="Install BandPilot App">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <span class="neu-raised-sm grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('smartphone', 'h-5 w-5')}</span>
          <div>
            <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">Download BandPilot</h3>
            <p class="text-xs text-[var(--bp-ink-secondary)]">1-tap full-screen app on your home screen</p>
          </div>
        </div>
        <button type="button" id="bp-im-close" class="neu-raised-sm grid h-8 w-8 place-items-center rounded-xl text-[var(--bp-ink-secondary)] cursor-pointer">${icon('x', 'h-4 w-4')}</button>
      </div>

      <ol class="neu-inset space-y-2.5 rounded-2xl p-4 text-xs leading-relaxed text-[var(--bp-ink-primary)]">
        ${ios ? `
          <li><strong>1.</strong> Tap the <strong>Share</strong> button (<span class="font-mono">↑</span>) at the bottom of Safari.</li>
          <li><strong>2.</strong> Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          <li><strong>3.</strong> Tap <strong>Add</strong> — BandPilot will open like a native app.</li>
        ` : `
          <li><strong>1.</strong> Tap your browser menu (<strong>⋮</strong> on Android or <strong>⊕</strong> in Chrome/Edge address bar).</li>
          <li><strong>2.</strong> Choose <strong>Install App</strong> or <strong>Add to Home Screen</strong>.</li>
          <li><strong>3.</strong> Launch BandPilot anytime straight from your home screen.</li>
        `}
      </ol>

      <button type="button" id="bp-im-ok" class="btn btn-primary w-full py-2.5 text-xs">Got it</button>
    </div>`;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#bp-im-close').onclick = close;
  modal.querySelector('#bp-im-ok').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };
}

export async function triggerAppInstall() {
  if (isAppInstalled()) {
    toast('BandPilot is already installed!');
    return;
  }
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') {
      document.getElementById('bp-install-popup')?.remove();
      document.getElementById('bp-top-install')?.classList.add('hidden');
    }
    return;
  }
  showInstallGuideModal();
}

/**
 * Prominent Download App pop-up when a user opens the platform and hasn't installed the app.
 * Standalone notice (not inside Notification Center).
 */
export function mountInstallCornerPopup() {
  if (isAppInstalled()) return;
  if (sessionStorage.getItem('bp-install-popup-dismissed') === '1') return;
  if (document.getElementById('bp-install-popup')) return;

  const pop = document.createElement('div');
  pop.id = 'bp-install-popup';
  pop.className = 'bp-enter neu-raised fixed right-3 top-[4.75rem] z-40 w-80 max-w-[calc(100vw-1.5rem)] rounded-[24px] border border-[var(--bp-lime-start)]/40 p-4 sm:right-6';
  pop.innerHTML = `
    <div class="flex items-start gap-3">
      <span class="neu-raised-sm grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-[var(--bp-lime-start)]">
        ${icon('smartphone', 'h-5 w-5')}
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-2">
          <p class="font-display text-sm font-bold uppercase tracking-wide text-[var(--bp-ink-primary)]">Download BandPilot App</p>
          <button type="button" id="bp-ip-close" class="text-[var(--bp-ink-muted)] hover:text-[var(--bp-ink-primary)] cursor-pointer" aria-label="Dismiss install popup">${icon('x', 'h-4 w-4')}</button>
        </div>
        <p class="mt-1 text-xs leading-snug text-[var(--bp-ink-secondary)]">Install BandPilot directly to your device in one click — no need to search Chrome menus.</p>
        <div class="mt-3 flex items-center gap-2">
          <button type="button" id="bp-ip-install" class="btn btn-primary px-3.5 py-2 text-xs">
            ${icon('download', 'h-3.5 w-3.5')}<span>Download App</span>
          </button>
          <button type="button" id="bp-ip-later" class="btn btn-quiet px-2 py-1.5 text-xs">Later</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(pop);

  const dismiss = () => {
    sessionStorage.setItem('bp-install-popup-dismissed', '1');
    pop.remove();
  };
  pop.querySelector('#bp-ip-close').onclick = dismiss;
  pop.querySelector('#bp-ip-later').onclick = dismiss;
  pop.querySelector('#bp-ip-install').onclick = () => triggerAppInstall();
}
