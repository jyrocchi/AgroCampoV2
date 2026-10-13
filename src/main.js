import './heroui.css';
import './style.css';
import './theme.css';
import './navigation.css';
import { openSidebar, closeSidebar, mountSidebar } from './sidebar.js';
import { initializeInstallTracking, installationControl, requestInstallation } from './pwa-install.js';
import { initializeTheme, themeButton, toggleTheme, applyHeroStyles } from './theme.js';
import { registerSW } from 'virtual:pwa-register';
import { get, set } from 'idb-keyval';
import { cloud, supabase, load, save, saveWorker, signInWithRut, enqueue, queue, syncQueue, getDashboardSummary, getReportPage, getAllReports, getPhotoUrl } from './store.js';
import { REPORT_PAGE_SIZE } from './report-query.js';
import './reports.css';
import { uid, defaultTasks, normalizeRut, validRut, localDay, periodRange } from './domain.js';
import { optimizePhoto, formatPhotoSize } from './images.js';
initializeTheme();
registerSW({ immediate: true });
const app = document.querySelector('#app');
let data, user, role = 'admin', page = 'dashboard', busy = false;
const editingStages = new Set();
const filters = { period: 'month', day: localDay(), field: '', worker: '' };
const navigationPages = ['dashboard', 'fields', 'workers', 'admins', 'reports'];
let viewVersion = 0, reportVersion = 0, photoVersion = 0, reportAbort = null, printAbort = null, preparingPrint = false;
const reportPage = { page: 0, rows: [], total: null, hasNext: false, loading: false };
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = value => value ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium' }).format(new Date(value.length === 10 ? `${value}T15:00:00Z` : value)) : 'Sin registros';
const activeFields = () => data.fields.filter(f => f.active);
const activeWorkers = () => data.workers.filter(w => w.active && w.role !== 'admin');
const currentTask = f => f.tasks.find(t => t.id === f.current_task)?.name || 'Por iniciar';
function toast(message, error = false) { const box = document.querySelector('#toast'); if (!box) return; box.textContent = message; box.className = `toast visible ${error ? 'error' : ''}`; clearTimeout(toast.timer); toast.timer = setTimeout(() => box.className = 'toast', 6500); }
function button(label, action, id = '', kind = 'secondary') { return `<button class="${kind}" data-action="${action}" data-id="${escape(id)}">${label}</button>`; }
function iconButton(icon, label, action, id) { return `<button class="icon-button" data-action="${action}" data-id="${escape(id)}" aria-label="${escape(label)}" title="${escape(label)}">${icon}</button>`; }
function shell(content) {
  const mobile = role === 'worker';
  closeSidebar(false);
  const home = mobile ? '#entry' : '#dashboard';
  const brand = `<a class="brand" href="${home}" translate="no"><img src="/icon.svg" width="38" height="38" alt=""/>AgroCamp</a>`;
  app.innerHTML = `<div class="layout ${mobile ? 'worker-layout' : ''}">
    <div class="mobile-appbar"><button type="button" id="open-menu" class="secondary menu-button" data-action="open-menu" aria-label="Abrir menú" aria-controls="app-sidebar" aria-expanded="false"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>${brand}</div>
    <aside id="app-sidebar" class="app-sidebar" aria-label="Menú principal">
      <div class="sidebar-heading">${brand}<button type="button" id="close-menu" class="secondary drawer-close" data-action="close-menu" aria-label="Cerrar menú"><span aria-hidden="true">×</span></button></div>
      <span class="brand-sub">GESTIÓN AGRÍCOLA</span>
      <nav aria-label="Secciones">${mobile ? '<a class="selected" href="#entry">＋ Registrar jornada</a>' : [['dashboard', '◈', 'Resumen'], ['workers', '♧', 'Trabajadores'], ['admins', '◇', 'Administradores'], ['reports', '▤', 'Reportes']].map(([key, icon, label]) => `<a href="#${key}" class="${page === key ? 'selected' : ''}"><span aria-hidden="true">${icon}</span> ${label}</a>`).join('')}</nav>
      <div class="aside-bottom">${themeButton()}<span class="connection ${navigator.onLine ? '' : 'offline'}">● ${navigator.onLine ? 'Conectado' : 'Sin conexión'}</span><p>${cloud ? 'Supabase conectado' : 'Demostración · datos en este dispositivo'}</p><div class="install-control">${installationControl()}</div>${!cloud ? button(mobile ? 'Ver administrador' : 'Vista trabajador', 'switch') : button('Cerrar sesión', 'logout')}</div>
    </aside>
    <button type="button" class="drawer-backdrop" data-action="close-menu" aria-label="Cerrar menú" tabindex="-1" hidden></button>
    <main><header><div><span class="eyebrow">${mobile ? 'REGISTRO EN TERRENO' : 'PANEL ADMINISTRATIVO'}</span><h1>${mobile ? 'Mi jornada' : ({ dashboard: 'Tu campo, al día', fields: 'Administrar campos', workers: 'Tu equipo', admins: 'Administradores', reports: 'Reportes de actividad' }[page])}</h1></div><span class="today">${date(localDay())}</span></header>${!cloud ? '<div class="demo-banner">Modo demostración: los datos se guardan solo en este navegador. Configura Supabase para compartirlos entre dispositivos.</div>' : ''}${content}<footer>AgroCamp · Cultivando una gestión más simple</footer></main>
  </div><div id="toast" class="toast" role="status" aria-live="polite"></div><dialog id="modal"></dialog>`;
  app.onclick = handleClick;
  applyHeroStyles(app);
  mountSidebar();
}
function refreshInstallControl() {
  for (const element of document.querySelectorAll('.install-control')) { element.innerHTML = installationControl(); applyHeroStyles(element); }
}
async function render() {
  if (!data) return;
  if (page !== 'reports' || role !== 'admin') { reportAbort?.abort(); printAbort?.abort(); reportVersion++; }
  const version = ++viewVersion, currentPage = page;
  if (role === 'worker') return renderEntry(version);
  if (page === 'dashboard' || page === 'fields') {
    try {
      const summary = await getDashboardSummary();
      if (version !== viewVersion || currentPage !== page || role !== 'admin' || !data) return;
      data.fields = summary.fields; data.reports = summary.recent; data.dashboard = summary;
      data.lastByField = summary.last_by_field;
    } catch (error) {
      if (version !== viewVersion || !data) return;
      shell(`<div class="empty"><h2>No se pudo actualizar el resumen</h2><p>${escape(error.message)}</p>${button('Reintentar', 'refresh-view', '', 'primary')}</div>`); return;
    }
  }
  if (page === 'dashboard') {
    const progressing = activeFields().filter(f => f.current_task && !f.closed).length;
    shell(`<div class="metrics"><article><span>Campos activos</span><strong>${activeFields().length}</strong><small>Un lugar para cada cultivo</small></article><article><span>En proceso</span><strong>${progressing}</strong><small>Etapas que siguen avanzando</small></article><article><span>Trabajadores</span><strong>${data.dashboard?.workers ?? activeWorkers().length}</strong><small>Personas en tu equipo</small></article><article><span>Registros de hoy</span><strong>${data.dashboard?.today_count ?? 0}</strong><small>Información desde terreno</small></article></div><div class="section-title"><h2>Estado de los campos</h2><a href="#fields">Administrar campos →</a></div><div class="field-grid">${activeFields().map(f => fieldCard(f)).join('') || empty('Añade tu primer campo para comenzar.')}</div><div class="section-title"><h2>Últimos registros</h2><a href="#reports">Ver todos →</a></div>${reportTable(data.reports)}`);
  } else if (page === 'fields') {
    shell(`<div class="section-title"><p>Etapas independientes para cada campo. El historial se conserva al archivar.</p><div class="section-actions">${button('＋ Agregar campo', 'new-field', '', 'primary')}${button('← Volver al resumen', 'leave-fields')}</div></div><div class="field-grid">${activeFields().map(f => fieldCard(f, true)).join('') || empty('Todavía no hay campos activos.')}</div>`);
  } else if (page === 'workers' || page === 'admins') renderPeople(page === 'admins' ? 'admin' : 'worker');
  else await renderReports();
}
function renderPeople(accountRole) {
  const admin = accountRole === 'admin';
  const accounts = admin ? data.workers.filter(w => w.active && w.role === 'admin') : activeWorkers();
  const pending = admin ? (data.profiles || []).filter(p => p.role === 'admin' && !data.workers.some(w => w.user_id === p.id)) : [];
  shell(`<div class="section-title"><p>${admin ? 'El RUT identifica la cuenta; sus permisos se verifican en el servidor.' : 'Administra las personas que registran el trabajo diario.'}</p>${button(admin ? '＋ Añadir administrador' : '＋ Añadir trabajador', admin ? 'new-admin' : 'new-worker', '', 'primary')}</div>${pending.length ? '<div class="demo-banner">Las cuentas creadas con correo deben asociarse a un RUT para usar el nuevo ingreso. Su contraseña actual se conserva.</div>' : ''}<div class="table-wrap"><table><thead><tr><th>${admin ? 'Administrador' : 'Trabajador'}</th><th>RUT</th><th>N.º celular</th><th>Acciones</th></tr></thead><tbody>${accounts.map(w => `<tr><td><strong>${escape(w.name)}</strong>${cloud && w.user_id === user.id ? '<small>Tu cuenta</small>' : ''}</td><td>${escape(w.rut)}</td><td>${escape(w.phone)}</td><td class="actions">${button('Editar', admin ? 'edit-admin' : 'edit-worker', w.id)}${cloud && w.user_id === user.id ? '' : button('Eliminar', admin ? 'archive-admin' : 'archive-worker', w.id, 'danger')}</td></tr>`).join('')}${pending.map(p => `<tr><td><strong>${p.id === user?.id ? 'Mi cuenta actual' : 'Administrador existente'}</strong></td><td>Por asociar</td><td>—</td><td>${button('Asociar RUT', 'bind-admin', p.id)}</td></tr>`).join('')}${!accounts.length && !pending.length ? `<tr><td colspan="4">No hay ${admin ? 'administradores' : 'trabajadores'} activos.</td></tr>` : ''}</tbody></table></div>`);
}
function accountForm(accountRole, id, bindUser = false) {
  const current = data.workers.find(w => w.id === id);
  const linked = bindUser ? { id: uid(), user_id: id, active: true, role: 'admin' } : null;
  const account = current || linked;
  const label = accountRole === 'admin' ? 'administrador' : 'trabajador';
  const needsPassword = cloud && !account;
  modal(bindUser ? 'Asociar RUT al administrador' : `${current ? 'Editar' : 'Añadir'} ${label}`, `<label>RUT<input name="rut" value="${escape(current?.rut || '')}" ${current && cloud ? 'readonly' : ''} required/></label><label>Nombre completo<input name="name" value="${escape(current?.name || '')}" maxlength="150" required/></label><label>N.º celular<input name="phone" type="tel" value="${escape(current?.phone || '')}" maxlength="30" required/></label>${cloud ? `<label>${needsPassword ? 'Contraseña inicial' : 'Nueva contraseña (opcional)'}<input name="password" type="password" minlength="8" ${needsPassword ? 'required' : ''} autocomplete="new-password"/></label>` : ''}`, async values => {
    const rut = normalizeRut(values.get('rut'));
    if (!validRut(rut)) throw new Error('RUT no válido.');
    if (data.workers.some(w => w.rut === rut && w.id !== account?.id)) throw new Error('Este RUT ya está registrado.');
    await saveWorker({ ...(account || { id: uid(), active: true }), role: accountRole, rut, name: values.get('name').trim(), phone: values.get('phone').trim() }, values.get('password') || undefined);
  });
}
function fieldCard(f, edit = false) {
  const tasks = f.tasks.filter(t => t.active), index = tasks.findIndex(t => t.id === f.current_task);
  const last = data.lastByField?.find(r => r.field_id === f.id && r.cycle === f.cycle);
  const completed = f.closed ? tasks.length : Math.max(0, index);
  const percent = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
  const editing = edit && editingStages.has(f.id);
  return `<article class="field-card"><div class="card-heading"><span class="field-icon">▦</span><span class="badge ${f.closed ? 'complete' : f.current_task ? 'progress' : ''}">${f.closed ? 'Ciclo cerrado' : f.current_task ? 'En proceso' : 'Por iniciar'}</span></div><div class="field-progress"><div class="progress-caption"><span>${completed} de ${tasks.length} etapas completadas</span><strong>${percent}%</strong></div><div class="progress-track" role="progressbar" aria-label="Avance de ${escape(f.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${completed} de ${tasks.length} etapas completadas"><div class="progress-fill" style="width:${percent}%"></div></div></div><div class="field-title"><h2>${escape(f.name)}</h2>${edit ? iconButton('✎', `Editar nombre de ${f.name}`, 'edit-field', f.id) : ''}</div><p class="muted">Ciclo ${f.cycle}</p><div class="stage"><small>ETAPA ACTUAL</small><strong>${escape(currentTask(f))}</strong></div><ol class="steps">${tasks.map((t, i) => `<li class="${f.closed || i < index ? 'done' : i === index ? 'current' : ''}"><span>${f.closed || i < index ? '✓' : i + 1}</span><div class="step-name">${escape(t.name)}</div>${editing ? `<div class="stage-tools">${iconButton('✎', `Editar etapa ${t.name}`, 'edit-task', `${f.id}:${t.id}`)}${iconButton('×', `Borrar etapa ${t.name}`, 'archive-task', `${f.id}:${t.id}`)}</div>` : ''}</li>`).join('')}</ol><div class="card-note"><span>Última actividad · ${date(last?.work_day)}</span><p>${escape(last?.notes || 'Los registros de terreno aparecerán aquí.')}</p></div>${edit ? `<div class="card-actions">${button('＋ Etapa', 'new-task', f.id)}<button class="${editing ? 'primary' : 'secondary'}" data-action="toggle-stage-edit" data-id="${f.id}" aria-pressed="${editing}">Editar/Borrar etapas</button>${button(f.closed ? 'Nuevo ciclo' : 'Cerrar ciclo', f.closed ? 'new-cycle' : 'close-cycle', f.id)}${button('Eliminar', 'archive-field', f.id, 'danger')}</div>` : ''}</article>`;
}
function empty(message) { return `<div class="empty"><span>♧</span><h3>${message}</h3><p>Todo comienza con un primer registro.</p></div>`; }
function reportTable(reports) {
  if (!reports.length) return empty('No hay registros en este período.');
  return `<div class="table-wrap"><table><thead><tr><th>Fecha / registro</th><th>Trabajador / responsable</th><th>Campo / etapa</th><th>Observaciones</th><th>Foto</th></tr></thead><tbody>${reports.map(r => {
    const closure = r.kind === 'cycle_closed';
    return `<tr class="${closure ? 'cycle-closure-row' : ''}"><td>${r.work_day ? date(r.work_day) : 'Fecha de cierre no disponible'}<small>${r.recovered ? 'Cierre anterior recuperado' : `${closure ? 'Cerrado' : 'Recibido'}: ${date(r.created_at)}`}</small></td><td><strong>${escape(r.worker_name)}</strong>${r.rut ? `<small>${escape(r.rut)}</small>` : ''}</td><td><strong>${escape(r.field_name)}</strong><small>${escape(r.task_name)} · Ciclo ${r.cycle}</small>${closure ? '<span class="badge complete closure-badge">Ciclo completado</span>' : ''}</td><td class="notes">${escape(r.notes || 'Sin observaciones')}</td><td>${r.photo_path || (!cloud && r.photo) ? button('Ver foto', 'photo', r.id) : '—'}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function reportCriteria() {
  const [start, end] = periodRange(filters.period, filters.day);
  return { start, end, field: filters.field, worker: filters.worker };
}
async function renderReports() {
  shell(`<div class="report-filters"><label>Período<select id="period">${[['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']].map(([v, l]) => `<option value="${v}" ${filters.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Fecha de referencia<input id="filter-day" type="date" value="${filters.day}" required/></label><label>Campo<select id="filter-field"><option value="">Todos los campos</option>${data.fields.map(f => `<option value="${f.id}" ${filters.field === f.id ? 'selected' : ''}>${escape(f.name)}</option>`).join('')}</select></label><label>Trabajador<select id="filter-worker"><option value="">Todo el equipo</option>${data.workers.map(w => `<option value="${w.id}" ${filters.worker === w.id ? 'selected' : ''}>${escape(w.name)}</option>`).join('')}</select></label>${button('Actualizar', 'refresh-reports')}${button('Imprimir / PDF', 'print', '', 'primary')}</div><section id="report-results" aria-live="polite"></section>`);
  for (const [id, key] of [['period', 'period'], ['filter-day', 'day'], ['filter-field', 'field'], ['filter-worker', 'worker']]) document.getElementById(id).onchange = event => {
    if (event.target.value || key !== 'day') { filters[key] = event.target.value; reportPage.page = 0; updateReportPage(); }
  };
  await updateReportPage();
}
async function updateReportPage() {
  const slot = document.querySelector('#report-results'); if (!slot || page !== 'reports' || role !== 'admin') return;
  reportAbort?.abort(); reportAbort = new AbortController();
  const signal = reportAbort.signal, version = ++reportVersion;
  reportPage.loading = true; slot.setAttribute('aria-busy', 'true');
  slot.innerHTML = '<p class="hint">Cargando registros…</p>';
  const print = document.querySelector('[data-action="print"]'); if (print) print.disabled = true;
  try {
    const criteria = reportCriteria();
    const result = await getReportPage(criteria, { page: reportPage.page, signal });
    if (version !== reportVersion || !slot.isConnected || page !== 'reports' || role !== 'admin' || !data) return;
    if (result.total != null && reportPage.page > 0 && reportPage.page * REPORT_PAGE_SIZE >= result.total) { reportPage.page = Math.max(0, Math.ceil(result.total / REPORT_PAGE_SIZE) - 1); return updateReportPage(); }
    Object.assign(reportPage, result, { loading: false }); data.reports = result.rows;
    const from = result.rows.length ? reportPage.page * REPORT_PAGE_SIZE + 1 : 0, to = reportPage.page * REPORT_PAGE_SIZE + result.rows.length;
    const total = result.total == null ? (result.hasNext ? `${to}+` : to) : result.total;
    slot.innerHTML = `<div class="print-heading"><h2>AgroCamp · Reporte de actividad</h2><p>${date(criteria.start)} — ${date(criteria.end)} · Mostrando ${from}–${to} de ${total} registros · ${escape(data.fields.find(f => f.id === filters.field)?.name || 'Todos los campos')} · ${escape(data.workers.find(w => w.id === filters.worker)?.name || 'Todo el equipo')}</p></div>${reportTable(result.rows)}<div class="report-pagination" aria-label="Paginación de registros"><button type="button" class="secondary" data-action="reports-prev" ${reportPage.page === 0 ? 'disabled' : ''}>← Anterior</button><span>Página ${reportPage.page + 1}${result.total != null ? ` de ${Math.max(1, Math.ceil(result.total / REPORT_PAGE_SIZE))}` : ''}</span><button type="button" class="secondary" data-action="reports-next" ${!result.hasNext ? 'disabled' : ''}>Siguiente →</button></div>`;
    applyHeroStyles(slot);
  } catch (error) {
    if (signal.aborted || version !== reportVersion || !slot.isConnected) return;
    reportPage.loading = false;
    slot.innerHTML = `<div class="empty"><h2>No se pudieron cargar los registros</h2><p>${escape(error.message)}</p>${button('Reintentar', 'refresh-reports', '', 'primary')}</div>`; applyHeroStyles(slot);
  } finally {
    if (version === reportVersion && slot.isConnected) { slot.setAttribute('aria-busy', 'false'); if (print) print.disabled = preparingPrint; }
  }
}
async function printReports(target) {
  if (preparingPrint || reportPage.loading) return;
  preparingPrint = true; target.disabled = true; printAbort = new AbortController();
  const actor = user?.id, criteria = reportCriteria();
  const field = data.fields.find(f => f.id === criteria.field)?.name || 'Todos los campos';
  const worker = data.workers.find(w => w.id === criteria.worker)?.name || 'Todo el equipo';
  let handedToPrinter = false, cleanup = null;
  try {
    toast('Preparando reporte completo…');
    const rows = await getAllReports(criteria, { signal: printAbort.signal });
    if (cloud) { const { data: session } = await supabase.auth.getSession(); if (session.session?.user.id !== actor) return; }
    if (printAbort.signal.aborted || role !== 'admin' || page !== 'reports' || user?.id !== actor || !data) return;
    document.querySelector('#print-report')?.remove();
    const area = document.createElement('section'); area.id = 'print-report'; area.className = 'print-only';
    area.innerHTML = `<div class="print-heading"><h2>AgroCamp · Reporte de actividad</h2><p>${date(criteria.start)} — ${date(criteria.end)} · ${rows.length} registros · ${escape(field)} · ${escape(worker)}</p></div>${reportTable(rows)}`;
    document.body.append(area); document.body.classList.add('printing-report');
    cleanup = () => { area.remove(); document.body.classList.remove('printing-report'); preparingPrint = false; if (target.isConnected) target.disabled = false; };
    window.addEventListener('afterprint', cleanup, { once: true });
    handedToPrinter = true;
    window.print();
  } catch (error) { cleanup?.(); handedToPrinter = false; if (!printAbort.signal.aborted) toast(error.message, true); }
  finally { if (!handedToPrinter) { preparingPrint = false; if (target.isConnected) target.disabled = false; } }
}
async function showPhoto(report, force = false) {
  if (!report) throw new Error('Actualiza los registros para volver a abrir la foto.');
  const dialog = document.querySelector('#modal'), version = ++photoVersion;
  dialog.classList.add('photo-dialog'); dialog.setAttribute('aria-labelledby', 'photo-title');
  dialog.innerHTML = `<h2 id="photo-title">${escape(report.field_name)} · ${escape(report.task_name)}</h2><div id="photo-content"><p class="photo-loading" role="status">Cargando foto…</p></div><div class="photo-footer"><button class="secondary" type="button" id="close-photo">Cerrar</button></div>`;
  applyHeroStyles(dialog);
  dialog.onclick = event => { if (!event.target.closest('.full-photo,[data-action="retry-photo"]')) dialog.close(); };
  if (!dialog.open) dialog.showModal();
  const unavailable = message => {
    if (!dialog.isConnected || !dialog.open || version !== photoVersion) return;
    document.querySelector('#photo-content').innerHTML = `<p class="hint" role="alert">${escape(message)}</p>${button('Reintentar', 'retry-photo', report.id)}`; applyHeroStyles(dialog);
  };
  try {
    const url = await getPhotoUrl(report, { force });
    if (!dialog.isConnected || !dialog.open || version !== photoVersion) return;
    const image = document.createElement('img'); image.className = 'full-photo'; image.alt = `Foto del entorno registrada por ${report.worker_name}`;
    image.onerror = () => unavailable('No se pudo cargar la foto. Revisa la conexión y vuelve a intentar.');
    image.src = url; document.querySelector('#photo-content').replaceChildren(image);
  } catch (error) { unavailable(error.message); }
}
async function renderEntry(version) {
  const pending = (await queue()).filter(r => !cloud || r.user_id === user?.id);
  if (version !== viewVersion || role !== 'worker' || !data) return;
  const worker = cloud ? data.workers.find(w => w.user_id === user.id) : null;
  shell(`<div class="entry-intro"><h2>Registra el trabajo de hoy</h2><p>Unos pocos datos para mantener al equipo conectado.</p></div><form id="entry-form" class="entry-form"><label>RUT del trabajador<input name="rut" placeholder="12.345.678-5" value="${escape(worker?.rut || '')}" ${cloud ? 'readonly' : ''} required autocomplete="username"/></label><label>Campo<select name="field" required><option value="">Selecciona un campo</option>${activeFields().filter(f => !f.closed).map(f => `<option value="${f.id}">${escape(f.name)}</option>`).join('')}</select></label><label>Etapa realizada<select name="task" required><option value="">Primero selecciona un campo</option></select></label><div id="stage-help" class="hint">La etapa permanecerá en proceso hasta que comience la siguiente.</div><label>Fecha de trabajo<input name="day" type="date" value="${localDay()}" max="${localDay()}" required/></label><label>Observaciones<textarea name="notes" maxlength="2000" rows="3" placeholder="Ej.: Falta regar el sector norte."></textarea></label><label class="photo-picker">Foto del entorno<input name="photo" type="file" accept="image/*" aria-describedby="photo-status" required/><span>Usa las opciones de cámara, galería o archivos de tu celular</span></label><p id="photo-status" class="hint" role="status" aria-live="polite">La foto se optimizará antes de enviarla (máximo 300 KB).</p><img id="photo-preview" class="photo-preview" alt="Vista previa de la foto optimizada" hidden/><button class="primary submit" type="submit">Enviar registro →</button><p class="hint">Si no hay señal, se guardará pendiente en este dispositivo.</p></form><section class="pending"><div class="section-title"><h2>Pendientes de envío (${pending.length})</h2>${button('Sincronizar', 'sync')}</div>${pending.map(r => `<div class="pending-item"><strong>${escape(r.field_name)} · ${date(r.work_day)}</strong><span>${escape(r.error || 'Pendiente de conexión')}</span>${button('Descartar', 'discard', r.id, 'danger')}</div>`).join('') || '<p class="muted">Todos tus registros están enviados.</p>'}</section>`);
  const form = document.querySelector('#entry-form');
  const preview = document.querySelector('#photo-preview'), photoStatus = document.querySelector('#photo-status');
  const submit = form.querySelector('[type=submit]');
  let selectedFile = null, preparation = null, selection = 0;
  function preparePhoto(file) {
    const version = ++selection;
    selectedFile = file; preview.hidden = true; preview.removeAttribute('src');
    if (!file) { preparation = null; photoStatus.textContent = 'La foto se optimizará antes de enviarla (máximo 300 KB).'; submit.disabled = busy; return; }
    submit.disabled = true; photoStatus.textContent = 'Optimizando foto…';
    preparation = optimizePhoto(file);
    preparation.then(photo => {
      if (version !== selection || !form.isConnected) return;
      preview.src = photo.dataUrl; preview.hidden = false;
      photoStatus.textContent = `Foto optimizada: ${photo.width} × ${photo.height} · ${formatPhotoSize(photo.bytes)} (original: ${formatPhotoSize(photo.originalBytes)}).`;
    }).catch(error => {
      if (version !== selection || !form.isConnected) return;
      form.elements.photo.value = ''; selectedFile = null; preparation = null;
      photoStatus.textContent = error.message; toast(error.message, true);
    }).finally(() => { if (version === selection && form.isConnected) submit.disabled = busy; });
  }
  form.elements.field.onchange = () => {
    const field = data.fields.find(f => f.id === form.elements.field.value);
    const tasks = field?.tasks.filter(t => t.active) || [], current = tasks.findIndex(t => t.id === field?.current_task);
    const available = current < 0 ? tasks.slice(0, 1) : tasks.slice(current, current + 2);
    form.elements.task.innerHTML = '<option value="">Selecciona una etapa</option>' + available.map(t => `<option value="${t.id}">${escape(t.name)}</option>`).join('');
  };
  form.elements.photo.onchange = () => preparePhoto(form.elements.photo.files[0]);
  form.onsubmit = async event => {
    event.preventDefault(); if (busy) return; busy = true; form.querySelector('[type=submit]').disabled = true;
    try {
      const rut = normalizeRut(form.elements.rut.value); if (!validRut(rut)) throw new Error('Revisa el RUT: el dígito verificador no coincide.');
      const worker = data.workers.find(w => w.rut === rut && w.active && w.role !== 'admin'); if (!worker) throw new Error('El trabajador no está registrado o está eliminado.');
      const file = form.elements.photo.files[0];
      if (!preparation || selectedFile !== file) preparePhoto(file);
      if (!preparation) throw new Error('Selecciona una foto del entorno.');
      const photo = await preparation;
      if (selectedFile !== file || form.elements.photo.files[0] !== file) throw new Error('La foto cambió. Espera a que se prepare y vuelve a enviar.');
      const field = data.fields.find(f => f.id === form.elements.field.value);
      const report = { id: uid(), user_id: user?.id, rut, field_id: field.id, field_name: field.name, cycle: field.cycle, task_id: form.elements.task.value, work_day: form.elements.day.value, notes: form.elements.notes.value.trim(), photo: photo.dataUrl };
      await enqueue(report);
      if (navigator.onLine) await syncQueue(user?.id);
      data = await load(); await render();
      const remains = (await queue()).some(r => r.id === report.id);
      toast(remains ? 'Registro guardado pendiente de envío. Revisa la lista de pendientes.' : 'Registro recibido. La etapa está en proceso.');
    } catch (error) { toast(error.message, true); } finally { busy = false; if (form.isConnected) form.querySelector('[type=submit]').disabled = false; }
  };
}
function modal(title, content, submit) {
  const existingDialog = document.querySelector('#modal'); existingDialog.classList.remove('photo-dialog'); existingDialog.onclick = null; existingDialog.removeAttribute('aria-labelledby');
  const dialog = document.querySelector('#modal'); dialog.innerHTML = `<form id="modal-form"><div class="modal-heading"><h2>${title}</h2><button type="button" aria-label="Cerrar" id="close-modal">×</button></div>${content}<div class="modal-footer"><button type="button" id="cancel-modal" class="secondary">Cancelar</button><button type="submit" class="primary">Guardar</button></div><p id="modal-error" role="alert"></p></form>`;
  applyHeroStyles(dialog);
  dialog.showModal(); document.querySelector('#close-modal').onclick = document.querySelector('#cancel-modal').onclick = () => dialog.close();
  document.querySelector('#modal-form').onsubmit = async event => { event.preventDefault(); const btn = event.target.querySelector('[type=submit]'); btn.disabled = true; try { await submit(new FormData(event.target)); dialog.close(); data = await load(); await render(); toast('Cambios guardados.'); } catch (error) { document.querySelector('#modal-error').textContent = error.message; btn.disabled = false; } };
}
async function handleClick(event) {
  const target = event.target.closest('[data-action]'); if (!target) return;
  const { action, id } = target.dataset;
  try {
    if (action === 'open-menu') { openSidebar(); return; }
    if (action === 'close-menu') { closeSidebar(); return; }
    if (action === 'theme') { toggleTheme(); return; }
    if (action === 'install') {
      closeSidebar();
      const result = await requestInstallation();
      if (result === 'installed') toast('Aplicación instalada.');
      else if (result === 'accepted') toast('Instalación solicitada.');
      else if (result === 'unavailable') toast('En Chrome/Edge: menú → Instalar AgroCamp. En iPhone: Safari → Compartir → Añadir a inicio.');
      return;
    }
    if (action === 'switch') { role = role === 'admin' ? 'worker' : 'admin'; await render(); return; }
    if (action === 'leave-fields') { editingStages.clear(); page = 'dashboard'; if (location.hash !== '#dashboard') location.hash = 'dashboard'; else await render(); return; }
    if (action === 'logout') { reportAbort?.abort(); printAbort?.abort(); viewVersion++; await supabase.auth.signOut(); user = null; data = null; login(); return; }
    if (action === 'print') {
      await printReports(target);
      return;
    }
    if (action === 'refresh-view') { await refreshView(); return; }
    if (action === 'refresh-reports') { await updateReportPage(); return; }
    if (action === 'reports-next' || action === 'reports-prev') { if (reportPage.loading) return; reportPage.page = Math.max(0, reportPage.page + (action === 'reports-next' ? 1 : -1)); await updateReportPage(); return; }
    if (action === 'toggle-stage-edit') { if (editingStages.has(id)) editingStages.delete(id); else editingStages.add(id); await render(); return; }
    if (action === 'sync') { target.disabled = true; const sent = await syncQueue(user?.id); data = await load(); await render(); toast(`${sent} registros enviados.`); return; }
    if (action === 'discard') { if (confirm('¿Descartar este registro pendiente y su fotografía?')) { await set('agrocamp-queue', (await queue()).filter(r => r.id !== id || (cloud && r.user_id !== user?.id))); await render(); } return; }
    if (action === 'photo' || action === 'retry-photo') {
      const r = data.reports.find(r => r.id === id);
      await showPhoto(r, action === 'retry-photo');
      return;
    }
    if (action === 'new-field' || action === 'edit-field') {
      const f = data.fields.find(f => f.id === id);
      modal(f ? 'Editar nombre del campo' : 'Agregar campo', `<label>Nombre<input name="name" value="${escape(f?.name || '')}" maxlength="100" required/></label>`, values => save('fields', { ...(f || { id: uid(), active: true, tasks: defaultTasks(), current_task: null, cycle: 1, closed: false }), name: values.get('name').trim() })); return;
    }
    if (['new-worker', 'edit-worker', 'new-admin', 'edit-admin', 'bind-admin'].includes(action)) {
      accountForm(action.includes('admin') ? 'admin' : 'worker', id, action === 'bind-admin'); return;
    }
    if (action === 'archive-worker' || action === 'archive-admin') { const w = data.workers.find(w => w.id === id); if (!confirm(`¿Eliminar a ${w.name} del equipo? Se conservará su historial de trabajo.`)) return; await saveWorker({ ...w, active: false }); }
    else {
      const [fieldId, taskId] = id.split(':'); const f = data.fields.find(f => f.id === fieldId); if (!f) return;
      if (action === 'archive-field') { if (!confirm(`¿Eliminar ${f.name}? Se conservarán sus registros históricos.`)) return; await save('fields', { ...f, active: false }); }
      if (action === 'new-task' || action === 'edit-task') {
        const task = f.tasks.find(t => t.id === taskId);
        modal(task ? 'Editar etapa' : 'Añadir etapa', `<label>Nombre de la etapa<input name="name" value="${escape(task?.name || '')}" maxlength="100" required/></label><p class="hint">Las nuevas etapas se agregan al final del orden de trabajo.</p>`, values => save('fields', { ...f, tasks: task ? f.tasks.map(t => t.id === taskId ? { ...t, name: values.get('name').trim() } : t) : [...f.tasks, { id: uid(), name: values.get('name').trim(), active: true }] })); return;
      }
      if (action === 'archive-task') { const tasks = f.tasks.filter(t => t.active), current = tasks.findIndex(t => t.id === f.current_task), chosen = tasks.findIndex(t => t.id === taskId); if (chosen <= current && current >= 0) throw new Error('Solo puedes retirar etapas que aún no han comenzado en este ciclo.'); if (tasks.length === 1) throw new Error('El campo necesita al menos una etapa.'); if (!confirm('¿Retirar esta etapa? El historial se conservará.')) return; await save('fields', { ...f, tasks: f.tasks.map(t => t.id === taskId ? { ...t, active: false } : t) }); }
      if (action === 'close-cycle') { if (!f.current_task) throw new Error('El ciclo aún no ha comenzado.'); if (f.current_task !== f.tasks.filter(t => t.active).at(-1)?.id) throw new Error('El cierre está disponible cuando se llega a la última etapa.'); if (!confirm('¿Cerrar el ciclo y completar la última etapa?')) return; await save('fields', { ...f, closed: true }); }
      if (action === 'new-cycle') { if (!confirm('¿Iniciar un nuevo ciclo? Se conservará el anterior.')) return; await save('fields', { ...f, cycle: f.cycle + 1, current_task: null, stage_started: null, closed: false }); }
    }
    data = await load(); await render(); toast(action === 'close-cycle' ? 'Ciclo completado. Fin de ciclo añadido a los registros.' : 'Cambios guardados.');
  } catch (error) { toast(error.message, true); }
}
function login() {
  viewVersion++; reportVersion++; reportAbort?.abort(); printAbort?.abort(); photoVersion++;
  document.querySelector('#print-report')?.remove(); document.body.classList.remove('printing-report');
  preparingPrint = false;
  closeSidebar(false);
  const setup = new URLSearchParams(location.search).get('configurar') === '1';
  app.innerHTML = `<div class="login"><img src="/icon.svg" alt=""/><h1>${setup ? 'Configurar acceso por RUT' : 'Bienvenido a AgroCamp'}</h1><p>${setup ? 'Acceso de transición para asociar un RUT a tu cuenta existente.' : 'Ingresa con tu RUT. Tu cuenta abrirá la vista correspondiente.'}</p><form id="login-form"><label>${setup ? 'Correo del administrador existente' : 'RUT'}<input name="identity" ${setup ? 'type="email"' : 'placeholder="12.345.678-5"'} required autocomplete="username"/></label><label>Contraseña<input name="password" type="password" required autocomplete="current-password"/></label><button class="primary" type="submit">Ingresar →</button><p id="login-error" role="alert"></p></form></div>`;
  document.querySelector('.login').insertAdjacentHTML('afterbegin', `<div class="login-theme">${themeButton()}</div>`);
  applyHeroStyles(app);
  app.onclick = handleClick;
  document.querySelector('#login-form').onsubmit = async event => {
    event.preventDefault(); const form = event.target, btn = form.querySelector('button'); btn.disabled = true;
    try {
      if (setup) { const { error } = await supabase.auth.signInWithPassword({ email: form.elements.identity.value.trim(), password: form.elements.password.value }); if (error) throw error; }
      else { const rut = normalizeRut(form.elements.identity.value); if (!validRut(rut)) throw new Error('Revisa el RUT: el dígito verificador no coincide.'); await signInWithRut(rut, form.elements.password.value); }
      await start();
    } catch (error) { document.querySelector('#login-error').textContent = error.message; btn.disabled = false; }
  };
}
async function start() {
  try {
    if (cloud) {
      const { data: session } = await supabase.auth.getSession(); if (!session.session) return login(); user = session.session.user;
      let profile = await get(`agrocamp-profile-${user.id}`);
      if (navigator.onLine || !profile) {
        const result = await supabase.from('profiles').select('role').eq('id', user.id).single();
        if (result.error) throw new Error('Esta cuenta no tiene un perfil habilitado. Consulta la configuración de Supabase.');
        profile = result.data; await set(`agrocamp-profile-${user.id}`, profile);
      }
      role = profile.role;
    }
    data = await load({ fresh: true });
    const requestedPage = location.hash.slice(1);
    if (role === 'admin' && navigationPages.includes(requestedPage)) page = requestedPage;
    if (cloud) {
      const account = data.workers.find(w => w.user_id === user.id);
      if (account?.active === false) { await supabase.auth.signOut(); user = null; data = null; login(); document.querySelector('#login-error').textContent = 'Esta cuenta no está habilitada.'; return; }
      if (role === 'admin' && !account) page = 'admins';
    }
    await render();
  } catch (error) { app.innerHTML = `<div class="login"><h1>No pudimos cargar los datos</h1><p>${escape(error.message)}</p><button id="retry" class="primary">Reintentar</button></div>`; document.querySelector('#retry').onclick = start; }
}
initializeInstallTracking(refreshInstallControl);
window.addEventListener('hashchange', () => {
  closeSidebar(false);
  const next = location.hash.slice(1);
  if (role === 'worker') return;
  if (navigationPages.includes(next) && next !== page) { page = next; render(); }
});
async function refreshView() {
  if (!data) return;
  if (page === 'workers' || page === 'admins' || role === 'worker') data = await load({ fresh: true });
  await render();
}
function updateConnection() { const el = document.querySelector('.connection'); if (el) { el.textContent = `● ${navigator.onLine ? 'Conectado' : 'Sin conexión'}`; el.classList.toggle('offline', !navigator.onLine); } }
window.addEventListener('online', async () => { updateConnection(); if (!data) return; if (role === 'worker') { const sent = await syncQueue(user?.id); if (sent) toast(`${sent} registros pendientes enviados.`); } try { data = await load(); if (role === 'admin' && !document.querySelector('dialog[open]') && !document.documentElement.classList.contains('drawer-open')) await render(); } catch { toast('Conexión recuperada. No se pudo actualizar todavía.', true); } });
window.addEventListener('offline', updateConnection);
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && data && navigator.onLine && role === 'worker') { const sent = await syncQueue(user?.id); if (sent) toast(`${sent} registros pendientes enviados.`); try { data = await load(); } catch { /* cached view remains usable */ } } });
setInterval(async () => { if (!data || role !== 'admin' || preparingPrint || document.querySelector('dialog[open]') || document.documentElement.classList.contains('drawer-open') || document.visibilityState !== 'visible' || !navigator.onLine) return; try { if (page === 'reports') await updateReportPage(); else await refreshView(); } catch { /* next poll retries */ } }, 60000);
start();
