const mobile = matchMedia('(max-width: 650px)');
let opened = false;
let opener = null;

function syncSidebar() {
  const sidebar = document.querySelector('#app-sidebar');
  if (!sidebar) return;
  const hidden = mobile.matches && !opened;
  sidebar.inert = hidden;
  sidebar.dataset.open = String(opened && mobile.matches);
  if (hidden) sidebar.setAttribute('aria-hidden', 'true'); else sidebar.removeAttribute('aria-hidden');
  if (opened && mobile.matches) {
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
  } else {
    sidebar.removeAttribute('role');
    sidebar.removeAttribute('aria-modal');
  }
  const button = document.querySelector('#open-menu');
  button?.setAttribute('aria-expanded', String(opened && mobile.matches));
  const backdrop = document.querySelector('.drawer-backdrop');
  if (backdrop) backdrop.hidden = !opened || !mobile.matches;
  document.documentElement.classList.toggle('drawer-open', opened && mobile.matches);
  for (const element of document.querySelectorAll('.layout > main, .mobile-appbar')) element.inert = opened && mobile.matches;
}
export function closeSidebar(restoreFocus = true) {
  const wasOpened = opened;
  opened = false;
  syncSidebar();
  if (restoreFocus && wasOpened && opener?.isConnected) opener.focus();
  opener = null;
}
export function openSidebar() {
  if (!mobile.matches || !document.querySelector('#app-sidebar')) return;
  opener = document.querySelector('#open-menu');
  opened = true;
  syncSidebar();
  document.querySelector('#close-menu')?.focus();
}
export function mountSidebar() {
  opened = false;
  opener = null;
  syncSidebar();
  document.querySelector('#app-sidebar nav')?.addEventListener('click', event => {
    if (event.target.closest('a')) closeSidebar();
  });
}
document.addEventListener('keydown', event => {
  if (!opened || !mobile.matches) return;
  if (event.key === 'Escape') { event.preventDefault(); closeSidebar(); return; }
  if (event.key !== 'Tab') return;
  const sidebar = document.querySelector('#app-sidebar');
  const controls = [...sidebar.querySelectorAll('a[href],button:not(:disabled),[tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length && !element.closest('[inert]'));
  if (!controls.length) return;
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
const resize = () => { if (!mobile.matches) closeSidebar(false); else syncSidebar(); };
if (mobile.addEventListener) mobile.addEventListener('change', resize); else mobile.addListener(resize);
window.addEventListener('beforeprint', () => closeSidebar(false));
