const displayModes = ['standalone', 'minimal-ui', 'window-controls-overlay'].map(mode => matchMedia(`(display-mode: ${mode})`));
let promptEvent = null;
let installedDuringSession = false;
let relatedAppInstalled = false;
let changed = () => {};

export function isAppInstalled() {
  return installedDuringSession || relatedAppInstalled || navigator.standalone === true || displayModes.some(mode => mode.matches);
}
export function installationControl() {
  if (isAppInstalled()) return '<span class="installed-status" role="status"><span aria-hidden="true">✓</span> Aplicación instalada</span>';
  return '<button type="button" class="secondary" data-action="install">Instalar aplicación</button>';
}
async function checkRelatedApps() {
  if (!navigator.getInstalledRelatedApps || isAppInstalled()) return;
  try {
    const apps = await navigator.getInstalledRelatedApps();
    const manifest = document.querySelector('link[rel="manifest"]')?.href;
    relatedAppInstalled = apps.some(app => app.platform === 'webapp' && app.url && new URL(app.url, location.href).href === manifest);
    changed();
  } catch { /* Algunos navegadores no permiten consultar aplicaciones relacionadas. */ }
}
export function initializeInstallTracking(onChange) {
  changed = onChange;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = isAppInstalled() ? null : event;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installedDuringSession = true;
    promptEvent = null;
    changed();
  });
  for (const mode of displayModes) {
    if (mode.addEventListener) mode.addEventListener('change', changed);
    else mode.addListener(changed);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { changed(); checkRelatedApps(); }
  });
  checkRelatedApps();
}
export async function requestInstallation() {
  if (isAppInstalled()) { changed(); return 'installed'; }
  if (!promptEvent) return 'unavailable';
  const event = promptEvent;
  promptEvent = null;
  await event.prompt();
  const choice = await event.userChoice;
  changed();
  return isAppInstalled() ? 'installed' : choice.outcome;
}
