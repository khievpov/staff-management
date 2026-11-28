// Staff Management System — zero-dependency Node.js server (Node 22.5+)
// REST API backed by SQLite (built-in node:sqlite) + static frontend.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'staff.db');
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------- Database ----------
const db = new DatabaseSync(DB_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS staff (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id  TEXT    NOT NULL UNIQUE,
    first_name   TEXT    NOT NULL,
    last_name    TEXT    NOT NULL,
    email        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    phone        TEXT,
    department   TEXT    NOT NULL,
    position     TEXT    NOT NULL,
    salary       REAL    NOT NULL DEFAULT 0,
    hire_date    TEXT    NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'Active',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
  );
`);

const DEPARTMENTS = ['Engineering', 'Sales', 'Marketing', 'Finance', 'Human Resources', 'Operations', 'Support'];
const STATUSES = ['Active', 'On Leave', 'Terminated'];
const SORTABLE = ['employee_id', 'first_name', 'last_name', 'email', 'department', 'position', 'salary', 'hire_date', 'status', 'created_at'];

// Seed sample data on first run
if (db.prepare('SELECT COUNT(*) AS n FROM staff').get().n === 0) {
  const seed = [
    ['EMP-0001', 'Sophea', 'Chan', 'sophea.chan@example.com', '+855 12 345 678', 'Engineering', 'Senior Developer', 2400, '2021-03-15', 'Active'],
    ['EMP-0002', 'Daniel', 'Okafor', 'daniel.okafor@example.com', '+1 555 0102', 'Sales', 'Account Executive', 1800, '2022-07-01', 'Active'],
    ['EMP-0003', 'Mei', 'Tanaka', 'mei.tanaka@example.com', '+81 90 1234 5678', 'Marketing', 'Marketing Lead', 2100, '2020-11-20', 'On Leave'],
    ['EMP-0004', 'Lucas', 'Moreau', 'lucas.moreau@example.com', '+33 6 12 34 56 78', 'Finance', 'Accountant', 1700, '2023-01-09', 'Active'],
    ['EMP-0005', 'Aisha', 'Rahman', 'aisha.rahman@example.com', '+44 7700 900123', 'Human Resources', 'HR Manager', 2200, '2019-05-27', 'Active'],
    ['EMP-0006', 'Tom', 'Becker', 'tom.becker@example.com', '+49 151 2345678', 'Operations', 'Logistics Coordinator', 1500, '2022-02-14', 'Terminated'],
    ['EMP-0007', 'Vanna', 'Sok', 'vanna.sok@example.com', '+855 97 765 432', 'Support', 'Support Specialist', 1200, '2024-04-02', 'Active'],
    ['EMP-0008', 'Priya', 'Nair', 'priya.nair@example.com', '+91 98765 43210', 'Engineering', 'QA Engineer', 1900, '2023-08-21', 'Active'],
  ];
  const ins = db.prepare(`INSERT INTO staff (employee_id, first_name, last_name, email, phone, department, position, salary, hire_date, status)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of seed) ins.run(...row);
}

// ---------- Validation ----------
function validate(input, { partial = false } = {}) {
  const errors = {};
  const out = {};
  const str = (k) => (input[k] === undefined || input[k] === null ? undefined : String(input[k]).trim());

  const required = ['employee_id', 'first_name', 'last_name', 'email', 'department', 'position', 'salary', 'hire_date'];
  for (const k of required) {
    const v = str(k);
    if (!partial && !v) errors[k] = 'This field is required';
    else if (partial && v === '') errors[k] = 'This field cannot be empty';
  }

  for (const k of ['employee_id', 'first_name', 'last_name', 'email', 'phone', 'department', 'position', 'hire_date', 'status']) {
    const v = str(k);
    if (v !== undefined) out[k] = v;
  }

  if (out.employee_id && !/^[A-Za-z0-9-]{2,20}$/.test(out.employee_id)) errors.employee_id = 'Use 2–20 letters, digits or dashes';
  if (out.first_name && out.first_name.length > 50) errors.first_name = 'Max 50 characters';
  if (out.last_name && out.last_name.length > 50) errors.last_name = 'Max 50 characters';
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) errors.email = 'Invalid email address';
  if (out.phone && !/^[+\d\s()-]{5,25}$/.test(out.phone)) errors.phone = 'Invalid phone number';
  if (out.department && !DEPARTMENTS.includes(out.department)) errors.department = 'Unknown department';
  if (out.position && out.position.length > 80) errors.position = 'Max 80 characters';
  if (out.status && !STATUSES.includes(out.status)) errors.status = 'Unknown status';
  if (out.hire_date && (!/^\d{4}-\d{2}-\d{2}$/.test(out.hire_date) || isNaN(Date.parse(out.hire_date)))) errors.hire_date = 'Use YYYY-MM-DD';

  const sal = str('salary');
  if (sal !== undefined && sal !== '') {
    const n = Number(sal);
    if (!Number.isFinite(n) || n < 0) errors.salary = 'Must be a non-negative number';
    else out.salary = Math.round(n * 100) / 100;
  }

  if (!partial && !out.status) out.status = 'Active';
  return { errors, data: out };
}

// ---------- HTTP helpers ----------
function send(res, status, body) {
  const json = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(json);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) { reject(Object.assign(new Error('Payload too large'), { status: 413 })); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function uniqueError(err) {
  const m = String(err && err.message);
  if (!m.includes('UNIQUE')) return null;
  if (m.includes('employee_id')) return { employee_id: 'Employee ID already exists' };
  if (m.includes('email')) return { email: 'Email already in use' };
  return { _: 'Duplicate value' };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function serveStatic(req, res, pathname) {
  const file = path.normalize(path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

// ---------- Route handlers ----------
function listStaff(q) {
  const where = [];
  const params = {};
  if (q.get('search')) {
    where.push(`(first_name LIKE $s OR last_name LIKE $s OR email LIKE $s OR employee_id LIKE $s OR position LIKE $s
               OR (first_name || ' ' || last_name) LIKE $s)`);
    params.s = `%${q.get('search')}%`;
  }
  if (q.get('department')) { where.push('department = $d'); params.d = q.get('department'); }
  if (q.get('status')) { where.push('status = $st'); params.st = q.get('status'); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sort = SORTABLE.includes(q.get('sort')) ? q.get('sort') : 'created_at';
  const order = q.get('order') === 'asc' ? 'ASC' : 'DESC';
  const limit = Math.min(Math.max(parseInt(q.get('limit')) || 10, 1), 100);
  const page = Math.max(parseInt(q.get('page')) || 1, 1);

  const total = db.prepare(`SELECT COUNT(*) AS n FROM staff ${whereSql}`).get(params).n;
  const rows = db.prepare(`SELECT * FROM staff ${whereSql} ORDER BY ${sort} ${order}, id ${order} LIMIT $lim OFFSET $off`)
    .all({ ...params, lim: limit, off: (page - 1) * limit });
  return { data: rows, meta: { total, page, limit, pages: Math.max(Math.ceil(total / limit), 1) } };
}

function stats() {
  const totals = db.prepare(`SELECT COUNT(*) AS total,
      SUM(status = 'Active') AS active, SUM(status = 'On Leave') AS on_leave, SUM(status = 'Terminated') AS terminated,
      ROUND(AVG(CASE WHEN status != 'Terminated' THEN salary END), 2) AS avg_salary FROM staff`).get();
  const byDept = db.prepare(`SELECT department, COUNT(*) AS count FROM staff WHERE status != 'Terminated' GROUP BY department ORDER BY count DESC`).all();
  return { ...totals, by_department: byDept };
}

async function handleApi(req, res, url) {
  const parts = url.pathname.replace(/\/+$/, '').split('/').slice(2); // ['staff', ':id']
  const [resource, idRaw] = parts;

  if (resource === 'meta' && req.method === 'GET') return send(res, 200, { departments: DEPARTMENTS, statuses: STATUSES });
  if (resource === 'stats' && req.method === 'GET') return send(res, 200, stats());
  if (resource !== 'staff') return send(res, 404, { error: 'Not found' });

  if (idRaw === undefined) {
    if (req.method === 'GET') return send(res, 200, listStaff(url.searchParams));
    if (req.method === 'POST') {
      const { errors, data } = validate(await readBody(req));
      if (Object.keys(errors).length) return send(res, 422, { error: 'Validation failed', fields: errors });
      try {
        const cols = Object.keys(data);
        const r = db.prepare(`INSERT INTO staff (${cols.join(',')}) VALUES (${cols.map((c) => '$' + c).join(',')})`).run(data);
        return send(res, 201, db.prepare('SELECT * FROM staff WHERE id = ?').get(r.lastInsertRowid));
      } catch (e) {
        const u = uniqueError(e);
        if (u) return send(res, 409, { error: 'Duplicate value', fields: u });
        throw e;
      }
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) return send(res, 400, { error: 'Invalid id' });
  const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
  if (!existing) return send(res, 404, { error: 'Staff member not found' });

  switch (req.method) {
    case 'GET':
      return send(res, 200, existing);
    case 'PUT':
    case 'PATCH': {
      const { errors, data } = validate(await readBody(req), { partial: req.method === 'PATCH' });
      if (Object.keys(errors).length) return send(res, 422, { error: 'Validation failed', fields: errors });
      if (!Object.keys(data).length) return send(res, 400, { error: 'Nothing to update' });
      try {
        const sets = Object.keys(data).map((c) => `${c} = $${c}`).join(', ');
        db.prepare(`UPDATE staff SET ${sets}, updated_at = datetime('now') WHERE id = $id`).run({ ...data, id });
        return send(res, 200, db.prepare('SELECT * FROM staff WHERE id = ?').get(id));
      } catch (e) {
        const u = uniqueError(e);
        if (u) return send(res, 409, { error: 'Duplicate value', fields: u });
        throw e;
      }
    }
    case 'DELETE':
      db.prepare('DELETE FROM staff WHERE id = ?').run(id);
      res.writeHead(204).end();
      return;
    default:
      return send(res, 405, { error: 'Method not allowed' });
  }
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method === 'GET') return serveStatic(req, res, url.pathname);
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Internal server error' });
  }
});

server.listen(PORT, () => console.log(`Staff Management System running at http://localhost:${PORT}`));
