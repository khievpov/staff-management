// Browser-only backend used when no server is available (e.g. GitHub Pages).
// Mirrors the REST API in server.js, storing records in localStorage.
(function () {
  const KEY = 'staff-management:v1';
  const DEPARTMENTS = ['Engineering', 'Sales', 'Marketing', 'Finance', 'Human Resources', 'Operations', 'Support'];
  const STATUSES = ['Active', 'On Leave', 'Terminated'];
  const SORTABLE = ['employee_id', 'first_name', 'last_name', 'email', 'department', 'position', 'salary', 'hire_date', 'status', 'created_at'];
  const FIELDS = ['employee_id', 'first_name', 'last_name', 'email', 'phone', 'department', 'position', 'hire_date', 'status'];
  const REQUIRED = ['employee_id', 'first_name', 'last_name', 'email', 'department', 'position', 'salary', 'hire_date'];

  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

  function seed() {
    const t = now();
    const rows = [
      ['EMP-0001', 'Sophea', 'Chan', 'sophea.chan@example.com', '+855 12 345 678', 'Engineering', 'Senior Developer', 2400, '2021-03-15', 'Active'],
      ['EMP-0002', 'Daniel', 'Okafor', 'daniel.okafor@example.com', '+1 555 0102', 'Sales', 'Account Executive', 1800, '2022-07-01', 'Active'],
      ['EMP-0003', 'Mei', 'Tanaka', 'mei.tanaka@example.com', '+81 90 1234 5678', 'Marketing', 'Marketing Lead', 2100, '2020-11-20', 'On Leave'],
      ['EMP-0004', 'Lucas', 'Moreau', 'lucas.moreau@example.com', '+33 6 12 34 56 78', 'Finance', 'Accountant', 1700, '2023-01-09', 'Active'],
      ['EMP-0005', 'Aisha', 'Rahman', 'aisha.rahman@example.com', '+44 7700 900123', 'Human Resources', 'HR Manager', 2200, '2019-05-27', 'Active'],
      ['EMP-0006', 'Tom', 'Becker', 'tom.becker@example.com', '+49 151 2345678', 'Operations', 'Logistics Coordinator', 1500, '2022-02-14', 'Terminated'],
      ['EMP-0007', 'Vanna', 'Sok', 'vanna.sok@example.com', '+855 97 765 432', 'Support', 'Support Specialist', 1200, '2024-04-02', 'Active'],
      ['EMP-0008', 'Priya', 'Nair', 'priya.nair@example.com', '+91 98765 43210', 'Engineering', 'QA Engineer', 1900, '2023-08-21', 'Active'],
    ];
    return {
      nextId: rows.length + 1,
      staff: rows.map((r, i) => ({
        id: i + 1, employee_id: r[0], first_name: r[1], last_name: r[2], email: r[3], phone: r[4],
        department: r[5], position: r[6], salary: r[7], hire_date: r[8], status: r[9], created_at: t, updated_at: t,
      })),
    };
  }

  let memory = null; // fallback when localStorage is unavailable
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    if (!memory) { memory = seed(); save(memory); }
    return memory;
  }
  function save(db) {
    memory = db;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
  }

  function fail(status, error, fields) {
    throw Object.assign(new Error(error), { status, fields });
  }

  function validate(input, partial) {
    const errors = {};
    const out = {};
    const str = (k) => (input[k] === undefined || input[k] === null ? undefined : String(input[k]).trim());
    for (const k of REQUIRED) {
      const v = str(k);
      if (!partial && !v) errors[k] = 'This field is required';
      else if (partial && v === '') errors[k] = 'This field cannot be empty';
    }
    for (const k of FIELDS) { const v = str(k); if (v !== undefined) out[k] = v; }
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
    if (out.phone === '') out.phone = null;
    if (!partial && !out.status) out.status = 'Active';
    if (Object.keys(errors).length) fail(422, 'Validation failed', errors);
    return out;
  }

  function checkUnique(db, data, selfId) {
    for (const s of db.staff) {
      if (s.id === selfId) continue;
      if (data.employee_id && s.employee_id === data.employee_id) fail(409, 'Duplicate value', { employee_id: 'Employee ID already exists' });
      if (data.email && s.email.toLowerCase() === data.email.toLowerCase()) fail(409, 'Duplicate value', { email: 'Email already in use' });
    }
  }

  function list(db, q) {
    let rows = db.staff.slice();
    const search = (q.get('search') || '').toLowerCase();
    if (search) {
      rows = rows.filter((s) => [s.first_name, s.last_name, s.email, s.employee_id, s.position, `${s.first_name} ${s.last_name}`]
        .some((v) => String(v).toLowerCase().includes(search)));
    }
    if (q.get('department')) rows = rows.filter((s) => s.department === q.get('department'));
    if (q.get('status')) rows = rows.filter((s) => s.status === q.get('status'));
    const sort = SORTABLE.includes(q.get('sort')) ? q.get('sort') : 'created_at';
    const dir = q.get('order') === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const x = a[sort], y = b[sort];
      const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base' });
      return (c || a.id - b.id) * dir;
    });
    const limit = Math.min(Math.max(parseInt(q.get('limit')) || 10, 1), 100);
    const page = Math.max(parseInt(q.get('page')) || 1, 1);
    const total = rows.length;
    return { data: rows.slice((page - 1) * limit, page * limit), meta: { total, page, limit, pages: Math.max(Math.ceil(total / limit), 1) } };
  }

  function stats(db) {
    const s = db.staff;
    const current = s.filter((x) => x.status !== 'Terminated');
    const byDept = {};
    for (const x of current) byDept[x.department] = (byDept[x.department] || 0) + 1;
    return {
      total: s.length,
      active: s.filter((x) => x.status === 'Active').length,
      on_leave: s.filter((x) => x.status === 'On Leave').length,
      terminated: s.filter((x) => x.status === 'Terminated').length,
      avg_salary: current.length ? Math.round((current.reduce((a, x) => a + x.salary, 0) / current.length) * 100) / 100 : null,
      by_department: Object.entries(byDept).map(([department, count]) => ({ department, count })).sort((a, b) => b.count - a.count),
    };
  }

  // Same contract as fetch-based api(): resolves with the JSON body, throws {message,status,fields}.
  async function handle(path, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const url = new URL(path, 'http://local');
    const [resource, idRaw] = url.pathname.split('/').filter(Boolean);
    const body = opts.body ? JSON.parse(opts.body) : {};
    const db = load();

    if (resource === 'meta') return { departments: DEPARTMENTS, statuses: STATUSES };
    if (resource === 'stats') return stats(db);
    if (resource !== 'staff') fail(404, 'Not found');

    if (idRaw === undefined) {
      if (method === 'GET') return list(db, url.searchParams);
      if (method === 'POST') {
        const data = validate(body, false);
        checkUnique(db, data, null);
        const t = now();
        const row = { id: db.nextId++, phone: null, ...data, created_at: t, updated_at: t };
        db.staff.push(row);
        save(db);
        return row;
      }
      fail(405, 'Method not allowed');
    }

    const id = Number(idRaw);
    const row = db.staff.find((s) => s.id === id);
    if (!row) fail(404, 'Staff member not found');
    if (method === 'GET') return { ...row };
    if (method === 'PUT' || method === 'PATCH') {
      const data = validate(body, method === 'PATCH');
      checkUnique(db, data, id);
      Object.assign(row, data, { updated_at: now() });
      save(db);
      return { ...row };
    }
    if (method === 'DELETE') {
      db.staff = db.staff.filter((s) => s.id !== id);
      save(db);
      return null;
    }
    fail(405, 'Method not allowed');
  }

  function reset() { save(seed()); }

  window.LocalApi = { handle, reset };
})();
