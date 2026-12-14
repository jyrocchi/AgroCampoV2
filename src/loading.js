import './loading.css';

export const spinner = '<span class="loading-spinner" aria-hidden="true"></span>';
const pending = new Map();
let indicator;

export function beginLoading(message = 'Procesando…', button) {
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.id = 'loading-status';
    indicator.className = 'loading-status';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');
    indicator.setAttribute('aria-atomic', 'true');
    indicator.innerHTML = `${spinner}<span></span>`;
    document.body.append(indicator);
  }
  const token = Symbol();
  pending.set(token, message);
  indicator.lastElementChild.textContent = message;
  indicator.hidden = false;
  const original = button && { html: button.innerHTML, disabled: button.disabled };
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.insertAdjacentHTML('afterbegin', spinner);
  }
  return () => {
    if (!pending.delete(token)) return;
    indicator.hidden = !pending.size;
    if (pending.size) indicator.lastElementChild.textContent = [...pending.values()].at(-1);
    if (button) {
      button.innerHTML = original.html;
      button.disabled = original.disabled;
      button.removeAttribute('aria-busy');
    }
  };
}

export async function withLoading(message, task, button) {
  const finish = beginLoading(message, button);
  try { return await task(); } finally { finish(); }
}
