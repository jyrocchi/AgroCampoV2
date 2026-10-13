export const currentTheme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
const label = () => currentTheme() === 'dark' ? 'Modo claro' : 'Modo nocturno';
const icon = () => currentTheme() === 'dark' ? '☀' : '☾';

export function themeButton() {
  return `<button type="button" class="secondary theme-toggle" data-action="theme" aria-label="Activar ${label().toLowerCase()}"><span aria-hidden="true">${icon()}</span><span>${label()}</span></button>`;
}
function updateControls() {
  for (const button of document.querySelectorAll('[data-action="theme"]')) {
    button.innerHTML = `<span aria-hidden="true">${icon()}</span><span>${label()}</span>`;
    button.setAttribute('aria-label', `Activar ${label().toLowerCase()}`);
  }
  document.documentElement.classList.toggle('dark', currentTheme() === 'dark');
  document.documentElement.classList.toggle('light', currentTheme() === 'light');
  document.documentElement.dataset.palette = 'mint';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', currentTheme() === 'dark' ? '#050606' : '#f4f5f5');
}
export function initializeTheme() {
  document.documentElement.dataset.theme = currentTheme();
  updateControls();
}
export function toggleTheme() {
  document.documentElement.dataset.theme = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('agrocamp-theme', currentTheme()); } catch { /* La elección visual funciona aunque el almacenamiento esté bloqueado. */ }
  updateControls();
}
export function applyHeroStyles(root) {
  for (const button of root.querySelectorAll('button')) {
    if (button.classList.contains('drawer-backdrop')) continue;
    const variant = button.classList.contains('primary') ? 'primary' : button.classList.contains('danger') || button.dataset.action === 'archive-task' ? 'danger-soft' : button.classList.contains('icon-button') || button.classList.contains('text-button') || button.id === 'close-modal' ? 'ghost' : 'secondary';
    button.classList.add('button', `button--${variant}`);
  }
  for (const card of root.querySelectorAll('.metrics article,.field-card,.entry-form,.login,.pending-item')) card.classList.add('card', 'card--default');
  for (const input of root.querySelectorAll('input:not([type="file"]):not([type="checkbox"])')) input.classList.add('input', 'input--primary');
  for (const textarea of root.querySelectorAll('textarea')) textarea.classList.add('textarea');
}
