// Staff Management System — frontend (vanilla JS)
const $ = (s, el = document) => el.querySelector(s);
const state = { page: 1, limit: 10, sort: 'created_at', order: 'desc', search: '', department: '', status: '', editingId: null, viewing: null };
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 'server' = Node/SQLite backend (npm start); 'local' = browser storage (static hosting such as GitHub Pages)
let mode = 'server';

async function detectMode() {
  try {
    const res = await fetch('/api/meta', { headers: { Accept: 'application/json' } });
    if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) return 'server';
  } catch {}
  return 'local';
}

async function api(path, opts = {}) {
  if (mode === 'local') return window.LocalApi.handle(path, opts);
  const res = await fetch('/api' + path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || res.statusText), { fields: body.fields, status: res.status });
  return body;
}

function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3200);
}

function avatar(s, cls = '') {
  const hue = [...s.email].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return `<span class="avatar ${cls}" style="background:hsl(${hue} 55% 48%)">${esc(s.first_name[0] + s.last_name[0])}</span>`;
}
const badge = (st) => `<span class="badge ${st.replace(' ', '-')}">${esc(st)}</span>`;

// ---------- READ ----------
async function loadStats() {
  const s = await api('/stats');
  $('#stats').innerHTML = [
    ['Total staff', s.total ?? 0], ['Active', s.active ?? 0], ['On leave', s.on_leave ?? 0],
    ['Avg. salary', s.avg_salary ? money.format(s.avg_salary) : '—'],
  ].map(([l, v]) => `<div class="stat"><div class="label">${l}</div><div class="value">${v}</div></div>`).join('');
}

async function loadStaff() {
  const q = new URLSearchParams({ page: state.page, limit: state.limit, sort: state.sort, order: state.order });
  for (const k of ['search', 'department', 'status']) if (state[k]) q.set(k, state[k]);
  const { data, meta } = await api('/staff?' + q);
  if (data.length === 0 && state.page > 1) { state.page = meta.pages; return loadStaff(); }

  $('#rows').innerHTML = data.map((s) => `
    <tr data-id="${s.id}">
      <td>${esc(s.employee_id)}</td>
      <td><div class="person">${avatar(s)}<div><div>${esc(s.first_name)} ${esc(s.last_name)}</div><div class="email">${esc(s.email)}</div></div></div></td>
      <td>${esc(s.department)}</td>
      <td>${esc(s.position)}</td>
      <td class="num">${money.format(s.salary)}</td>
      <td>${esc(s.hire_date)}</td>
      <td>${badge(s.status)}</td>
      <td class="actions">
        <button class="btn sm" data-act="view">View</button>
        <button class="btn sm" data-act="edit">Edit</button>
        <button class="btn sm" data-act="delete">Delete</button>
      </td>
    </tr>`).join('');
  $('#empty').hidden = data.length > 0;

  const from = meta.total ? (meta.page - 1) * meta.limit + 1 : 0;
  $('#pageInfo').textContent = `Showing ${from}–${from + data.length - (data.length ? 1 : 0)} of ${meta.total} · Page ${meta.page} of ${meta.pages}`;
  $('#prev').disabled = meta.page <= 1;
  $('#next').disabled = meta.page >= meta.pages;

  document.querySelectorAll('th[data-sort]').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.sort === state.sort);
    th.classList.toggle('desc', th.dataset.sort === state.sort && state.order === 'desc');
  });
}

const refresh = () => Promise.all([loadStaff(), loadStats()]).catch((e) => toast(e.message, 'error'));

async function openView(id) {
  const s = await api('/staff/' + id);
  state.viewing = s;
  $('#viewAvatar').outerHTML = avatar(s, 'lg').replace('class="avatar', 'id="viewAvatar" class="avatar');
  $('#viewName').textContent = `${s.first_name} ${s.last_name}`;
  $('#viewRole').textContent = `${s.position} · ${s.department}`;
  const fields = [['Employee ID', s.employee_id], ['Status', badge(s.status), true], ['Email', s.email], ['Phone', s.phone || '—'],
    ['Salary', money.format(s.salary) + ' / month'], ['Hire date', s.hire_date], ['Created', s.created_at + ' UTC'], ['Last updated', s.updated_at + ' UTC']];
  $('#viewBody').innerHTML = fields.map(([k, v, raw]) => `<dt>${k}</dt><dd>${raw ? v : esc(v)}</dd>`).join('');
  $('#viewDialog').showModal();
}

// ---------- CREATE / UPDATE ----------
const form = $('#staffForm');

function clearErrors() {
  form.querySelectorAll('label').forEach((l) => { l.classList.remove('invalid'); $('.err', l).textContent = ''; });
  $('#formErr').textContent = '';
}

function showErrors(fields = {}) {
  for (const [name, msg] of Object.entries(fields)) {
    const input = form.elements[name];
    if (input) { const l = input.closest('label'); l.classList.add('invalid'); $('.err', l).textContent = msg; }
    else $('#formErr').textContent = msg;
  }
  const first = form.querySelector('label.invalid input, label.invalid select');
  if (first) first.focus();
}

function clientValidate(d) {
  const e = {};
  for (const k of ['employee_id', 'first_name', 'last_name', 'email', 'department', 'position', 'salary', 'hire_date']) if (!d[k]) e[k] = 'This field is required';
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) e.email = 'Invalid email address';
  if (d.salary && Number(d.salary) < 0) e.salary = 'Must be a non-negative number';
  return e;
}

async function openForm(id = null) {
  form.reset();
  clearErrors();
  state.editingId = id;
  $('#formTitle').textContent = id ? 'Edit staff' : 'Add staff';
  $('#saveBtn').textContent = id ? 'Save changes' : 'Create';
  if (id) {
    const s = await api('/staff/' + id);
    for (const k of Object.keys(s)) if (form.elements[k]) form.elements[k].value = s[k] ?? '';
  } else {
    form.elements.hire_date.value = new Date().toISOString().slice(0, 10);
    form.elements.status.value = 'Active';
  }
  $('#formDialog').showModal();
  form.elements.employee_id.focus();
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  clearErrors();
  const data = Object.fromEntries(new FormData(form));
  for (const k in data) data[k] = data[k].trim();
  const errs = clientValidate(data);
  if (Object.keys(errs).length) return showErrors(errs);

  const btn = $('#saveBtn');
  btn.disabled = true;
  try {
    if (state.editingId) {
      await api('/staff/' + state.editingId, { method: 'PUT', body: JSON.stringify(data) });
      toast('Staff member updated');
    } else {
      await api('/staff', { method: 'POST', body: JSON.stringify(data) });
      toast('Staff member created');
    }
    $('#formDialog').close();
    refresh();
  } catch (e) {
    if (e.fields) showErrors(e.fields); else $('#formErr').textContent = e.message;
  } finally {
    btn.disabled = false;
  }
});

// ---------- DELETE ----------
let pendingDelete = null;
function confirmDelete(id, name) {
  pendingDelete = id;
  $('#confirmText').textContent = `This will permanently remove ${name} from the system.`;
  $('#confirmDialog').showModal();
}
$('#confirmDelete').addEventListener('click', async () => {
  try {
    await api('/staff/' + pendingDelete, { method: 'DELETE' });
    toast('Staff member deleted');
    $('#confirmDialog').close();
    refresh();
  } catch (e) { toast(e.message, 'error'); }
});

// ---------- Events ----------
$('#addBtn').addEventListener('click', () => openForm());
$('#viewEdit').addEventListener('click', () => { $('#viewDialog').close(); openForm(state.viewing.id); });
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

$('#rows').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-act]');
  if (!btn) return;
  const tr = btn.closest('tr');
  const id = Number(tr.dataset.id);
  const run = { view: () => openView(id), edit: () => openForm(id), delete: () => confirmDelete(id, $('.person div div', tr).textContent) }[btn.dataset.act];
  Promise.resolve(run()).catch((e) => toast(e.message, 'error'));
});

document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  if (state.sort === th.dataset.sort) state.order = state.order === 'asc' ? 'desc' : 'asc';
  else { state.sort = th.dataset.sort; state.order = 'asc'; }
  loadStaff();
}));

let searchTimer;
$('#search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; loadStaff(); }, 250);
});
$('#filterDept').addEventListener('change', (e) => { state.department = e.target.value; state.page = 1; loadStaff(); });
$('#filterStatus').addEventListener('change', (e) => { state.status = e.target.value; state.page = 1; loadStaff(); });
$('#pageSize').addEventListener('change', (e) => { state.limit = Number(e.target.value); state.page = 1; loadStaff(); });
$('#prev').addEventListener('click', () => { state.page--; loadStaff(); });
$('#next').addEventListener('click', () => { state.page++; loadStaff(); });

// ---------- Init ----------
(async () => {
  mode = await detectMode();
  if (mode === 'local') {
    $('#demoBanner').hidden = false;
    $('#resetDemo').addEventListener('click', () => {
      window.LocalApi.reset();
      state.page = 1;
      refresh();
      toast('Demo data reset');
    });
  }
  const { departments, statuses } = await api('/meta');
  const opts = (arr) => arr.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  $('#filterDept').insertAdjacentHTML('beforeend', opts(departments));
  $('#filterStatus').insertAdjacentHTML('beforeend', opts(statuses));
  form.elements.department.innerHTML = '<option value="">Select…</option>' + opts(departments);
  form.elements.status.innerHTML = opts(statuses);
  refresh();
})().catch((e) => toast('Failed to load: ' + e.message, 'error'));
