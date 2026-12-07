import { icon } from './icons.js';
import { toast } from './ui.js';

const APP_URL = 'https://gulomovakramjon.github.io/IELTLS-online-platform/';
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  document.getElementById('bp-install-modal')?.remove();
  document.getElementById('bp-top-install')?.classList.add('hidden');
  document.getElementById('bp-app-banner')?.remove();
  toast('BandPilot App installed!');
});

export function isAppInstalled() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  );
}

export function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isSamsungBrowser() {
  return /SamsungBrowser/i.test(navigator.userAgent || '');
}

export function isMiBrowser() {
  return /MiuiBrowser|XiaoMi/i.test(navigator.userAgent || '');
}

export function isMobileDevice() {
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isIosDevice();
}

function isMacOs() {
  const ua = navigator.userAgent || '';
  return /Mac/i.test(navigator.platform || ua) && !isIosDevice();
}

function downloadDesktopShortcut() {
  const mac = isMacOs();
  const filename = mac ? 'BandPilot.webloc' : 'BandPilot.url';
  const content = mac
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>${APP_URL}</string></dict></plist>`
    : `[InternetShortcut]\r\nURL=${APP_URL}\r\n`;
  const blob = new Blob([content], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
  toast(`Downloaded ${filename} — open it anytime to launch BandPilot!`);
}

export function showInstallGuideModal() {
  document.getElementById('bp-install-modal')?.remove();
  const ios = isIosDevice();
  const samsung = isSamsungBrowser();
  const mi = isMiBrowser();

  let badgeTitle = 'Install BandPilot App';
  let stepsHtml = '';

  if (ios) {
    badgeTitle = 'Install on iPhone / iPad';
    stepsHtml = `
      <li><strong>1.</strong> Tap the <strong>Share</strong> icon (<span class="font-mono font-bold">↑</span>) at the bottom of Safari.</li>
      <li><strong>2.</strong> Scroll down and tap <strong>Add to Home Screen</strong>.</li>
      <li><strong>3.</strong> Tap <strong>Add</strong> in the top-right corner to launch BandPilot full-screen.</li>`;
  } else if (samsung) {
    badgeTitle = 'Install in Samsung Internet';
    stepsHtml = `
      <li><strong>1.</strong> Tap the <strong>Menu</strong> icon (<span class="font-mono font-bold">≡</span>) at the bottom-right of Samsung Internet.</li>
      <li><strong>2.</strong> Tap <strong>Add page to</strong> → <strong>Home screen</strong> (or <strong>Install</strong>).</li>
      <li><strong>3.</strong> Confirm <strong>Add</strong> to place BandPilot on your home screen.</li>`;
  } else if (mi) {
    badgeTitle = 'Install in Mi Browser';
    stepsHtml = `
      <li><strong>1.</strong> Tap the <strong>Menu</strong> icon (<span class="font-mono font-bold">≡</span>) at the bottom bar of Mi Browser.</li>
      <li><strong>2.</strong> Tap <strong>Add to Home screen</strong> (or <strong>Shortcut</strong>).</li>
      <li><strong>3.</strong> Confirm <strong>Add</strong> — BandPilot will open directly like an app.</li>`;
  } else {
    badgeTitle = 'Install BandPilot App';
    stepsHtml = `
      <li><strong>1.</strong> Tap your browser menu (<strong>⋮</strong> on Android or <strong>⊕</strong> in Chrome/Edge address bar).</li>
      <li><strong>2.</strong> Select <strong>Install App</strong> or <strong>Add to Home Screen</strong>.</li>
      <li><strong>3.</strong> Launch BandPilot anytime straight from your home screen.</li>`;
  }

  const modal = document.createElement('div');
  modal.id = 'bp-install-modal';
  modal.className = 'fixed inset-0 z-[80] flex items-end justify-center bg-black/50 backdrop-blur-[2px] md:items-center md:p-4';
  modal.innerHTML = `
    <div class="bp-enter neu-raised w-full space-y-4 rounded-t-3xl border-t border-[var(--bp-border)] p-5 pb-safe md:max-w-sm md:rounded-[26px] md:border md:p-6" role="dialog" aria-modal="true" aria-label="${badgeTitle}">
      <div class="flex justify-center pb-1 md:hidden">
        <span class="h-1.5 w-10 rounded-full bg-[var(--bp-border)]"></span>
      </div>
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <span class="neu-raised-sm grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-[var(--bp-lime-start)]">${icon('smartphone', 'h-5 w-5')}</span>
          <div>
            <h3 class="font-display text-xl font-bold uppercase text-[var(--bp-ink-primary)]">${badgeTitle}</h3>
            <p class="text-xs text-[var(--bp-ink-secondary)]">1-tap full-screen IELTS CDI access</p>
          </div>
        </div>
        <button type="button" id="bp-im-close" class="neu-raised-sm grid h-9 w-9 place-items-center rounded-xl text-[var(--bp-ink-secondary)] cursor-pointer" aria-label="Close">${icon('x', 'h-4 w-4')}</button>
      </div>

      <ol class="neu-inset space-y-2.5 rounded-2xl p-4 text-xs leading-relaxed text-[var(--bp-ink-primary)]">
        ${stepsHtml}
      </ol>

      <button type="button" id="bp-im-ok" class="btn btn-primary min-h-[44px] w-full py-2.5 text-xs">Got it</button>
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
  // 1. Native Chrome / Edge / Samsung Internet install prompt
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') {
      document.getElementById('bp-top-install')?.classList.add('hidden');
      document.getElementById('bp-app-banner')?.remove();
    }
    return;
  }
  // 2. iOS Safari, Samsung Internet, Mi Browser, or Mobile fallback -> tailored visual bottom sheet
  if (isMobileDevice()) {
    showInstallGuideModal();
    return;
  }
  // 3. Desktop fallback when beforeinstallprompt is unavailable -> instant .url / .webloc shortcut download
  downloadDesktopShortcut();
}

// Keep export for backward compatibility (deduplicated — no floating corner popup spam)
export function mountInstallCornerPopup() {
  /* Deduplicated: single clean Download App button in Desktop header & Mobile Home/Settings */
}
