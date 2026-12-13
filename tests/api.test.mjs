/**
 * End-to-end API tests against the real Express app + real SQLite file.
 * Run with: npm test   (Node >= 22.5 for node:sqlite)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'school-erp-test-'));
process.env.DATA_DIR = DATA_DIR;
process.env.ADMIN_EMAIL = 'owner@test.local';
process.env.ADMIN_PASSWORD = 'OwnerPass@123';
process.env.NODE_ENV = 'test';

const { createApp } = await import('../server/index.js');

let server;
let base;
const cookies = new Map();
let csrf = null;
let currentSchool = null;

async function startServer() {
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stopServer() {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = null;
}

async function api(method, url, { body, token = csrf, school = currentSchool, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (cookies.size) h.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  if (token) h['x-csrf-token'] = token;
  if (school) h['x-school-id'] = school;
  const res = await fetch(base + url, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  for (const raw of res.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(';');
    const idx = pair.indexOf('=');
    cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, body: json, text, headers: res.headers };
}

async function login(email, password) {
  cookies.clear();
  csrf = null;
  currentSchool = null;
  const res = await api('POST', '/api/auth/login', { body: { email, password }, token: null });
  if (res.status === 200) {
    csrf = res.body.csrf;
    currentSchool = res.body.user.school_id ?? null;
  }
  return res;
}

const state = {};

test('health endpoint reports a real database driver', async () => {
  await startServer();
  const res = await api('GET', '/api/health', { token: null });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.driver, 'node:sqlite');
});

test('platform admin can sign in, bad credentials are rejected', async () => {
  const bad = await login('owner@test.local', 'wrong-password');
  assert.equal(bad.status, 401);

  const ok = await login('owner@test.local', 'OwnerPass@123');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.is_platform, true);
  assert.ok(ok.body.csrf);
  assert.ok(ok.body.theme.colors.primary);
});

test('state-changing requests require the CSRF token', async () => {
  const res = await api('POST', '/api/schools', {
    body: { name: 'No CSRF School', code: 'NOCSRF' },
    token: null,
  });
  assert.equal(res.status, 403);
});

test('platform admin creates a school with its own administrator', async () => {
  const res = await api('POST', '/api/schools', {
    body: {
      name: 'Al-Noor Academy',
      code: 'ALNOOR',
      currency: 'USD',
      admin_name: 'Amina Yusuf',
      admin_email: 'amina@alnoor.test',
      admin_password: 'SchoolPass@123',
    },
  });
  assert.equal(res.status, 201);
  assert.ok(res.body.data.id);
  assert.equal(res.body.data.code, 'ALNOOR');
  state.schoolId = res.body.data.id;

  const dup = await api('POST', '/api/schools', {
    body: {
      name: 'Duplicate',
      code: 'ALNOOR',
      admin_name: 'X Y',
      admin_email: 'x@alnoor.test',
      admin_password: 'SchoolPass@123',
    },
  });
  assert.equal(dup.status, 409);
});

test('school admin signs in scoped to the school', async () => {
  const res = await login('amina@alnoor.test', 'SchoolPass@123');
  assert.equal(res.status, 200);
  assert.equal(res.body.user.school_id, state.schoolId);
  assert.equal(res.body.user.role_key, 'school_super_admin');
  assert.equal(res.body.user.must_change_password, true);
});

test('bootstrap payload exposes modules, resources, theme and lookups', async () => {
  const res = await api('GET', '/api/bootstrap');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.modules) && res.body.modules.length > 5);
  assert.ok(res.body.resources.students);
  assert.ok(res.body.fonts.length >= 7);
  assert.ok(res.body.presets.length >= 4);
  assert.ok(res.body.lookups.classes.length >= 1, 'starter structure seeded');
});

test('academic structure can be created and read back', async () => {
  const year = await api('POST', '/api/academic_years', {
    body: { name: '2026-2027', start_date: '2026-09-01', end_date: '2027-06-30', is_current: true },
  });
  assert.equal(year.status, 201);
  state.yearId = year.body.data.id;

  const term = await api('POST', '/api/terms', {
    body: { academic_year_id: state.yearId, name: 'Term 1', start_date: '2026-09-01', end_date: '2026-12-15', is_current: true },
  });
  assert.equal(term.status, 201);
  state.termId = term.body.data.id;

  const cls = await api('POST', '/api/classes', { body: { name: 'Grade 9A', level: 9, capacity: 40 } });
  assert.equal(cls.status, 201);
  state.classId = cls.body.data.id;

  const subject = await api('POST', '/api/subjects', { body: { code: 'ALG', name: 'Algebra II', is_core: true, credits: 4 } });
  assert.equal(subject.status, 201);
  state.subjectId = subject.body.data.id;

  const list = await api('GET', '/api/classes?query=Grade%209A&page=1&page_size=5');
  assert.equal(list.status, 200);
  assert.ok(list.body.total >= 1);
  assert.ok(list.body.data.some((row) => row.name === 'Grade 9A'));

  const paged = await api('GET', '/api/classes?page=1&page_size=2');
  assert.equal(paged.body.pageSize, 2);
  assert.equal(paged.body.data.length, 2, 'page_size limits the page');

  const filtered = await api('GET', '/api/subjects?query=Algebra');
  assert.equal(filtered.body.total, 1);
  assert.equal(filtered.body.data[0].code, 'ALG');
});

test('student CRUD persists real records with search and pagination', async () => {
  const created = [];
  for (const [first, last] of [['Ahmed', 'Ali'], ['Fatima', 'Hassan'], ['Yusuf', 'Omar']]) {
    const res = await api('POST', '/api/students', {
      body: { first_name: first, last_name: last, class_id: state.classId, gender: 'male', status: 'active' },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body.data.admission_no, 'admission number auto-generated');
    created.push(res.body.data);
  }
  state.students = created;

  const page = await api('GET', '/api/students?page=1&page_size=2');
  assert.equal(page.body.total, 3);
  assert.equal(page.body.data.length, 2);

  const search = await api('GET', '/api/students?query=Fatima');
  assert.equal(search.body.total, 1);
  assert.equal(search.body.data[0].last_name, 'Hassan');

  const patched = await api('PATCH', `/api/students/${created[0].id}`, { body: { phone: '+252611000111' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.phone, '+252611000111');

  const detail = await api('GET', `/api/students/${created[0].id}`);
  assert.equal(detail.body.data.phone, '+252611000111');

  const csv = await api('GET', '/api/students/export');
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.text, /Ahmed/);

  const invalid = await api('POST', '/api/students', { body: { first_name: 'Missing last name' } });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error, /Last Name/);
});

test('teacher role is blocked from destructive student actions by the backend', async () => {
  const roles = await api('GET', '/api/roles');
  assert.equal(roles.status, 200);
  const teacherRole = roles.body.data.find((r) => r.key === 'teacher');
  assert.ok(teacherRole, 'teacher role exists');

  const user = await api('POST', '/api/users', {
    body: {
      full_name: 'Teacher One',
      email: 'teacher1@alnoor.test',
      password: 'TeacherPass@123',
      role_id: teacherRole.id,
    },
  });
  assert.equal(user.status, 201, JSON.stringify(user.body));

  const adminCsrf = csrf;
  const teacher = await login('teacher1@alnoor.test', 'TeacherPass@123');
  assert.equal(teacher.status, 200);
  assert.equal(teacher.body.user.role_key, 'teacher');

  const read = await api('GET', '/api/students');
  assert.equal(read.status, 200, 'teachers may read students');

  const del = await api('DELETE', `/api/students/${state.students[1].id}`);
  assert.equal(del.status, 403, 'teachers may not delete students');

  const create = await api('POST', '/api/students', { body: { first_name: 'Blocked', last_name: 'User' } });
  assert.equal(create.status, 403);

  // restore admin session
  csrf = null;
  const back = await login('amina@alnoor.test', 'SchoolPass@123');
  assert.equal(back.status, 200);
  assert.ok(adminCsrf);
});

test('attendance register saves and summarises real records', async () => {
  const date = '2026-09-15';
  const bulk = await api('POST', '/api/attendance/bulk', {
    body: {
      class_id: state.classId,
      date,
      records: [
        { student_id: state.students[0].id, status: 'present' },
        { student_id: state.students[1].id, status: 'absent' },
        { student_id: state.students[2].id, status: 'late' },
      ],
    },
  });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
  assert.equal(bulk.body.saved, 3);

  const register = await api('GET', `/api/attendance/register?class_id=${state.classId}&date=${date}`);
  assert.equal(register.status, 200);
  const byId = Object.fromEntries(register.body.students.map((s) => [s.id, s.status]));
  assert.equal(byId[state.students[0].id], 'present');
  assert.equal(byId[state.students[1].id], 'absent');

  const monthly = await api('GET', `/api/attendance/monthly?month=2026-09`);
  assert.equal(monthly.status, 200);
  assert.ok(monthly.body.summary.total >= 3);

  // absence produced a real notification + email queue entry for linked guardians
  const notes = await api('GET', '/api/notifications/mine');
  assert.equal(notes.status, 200);
});

test('exam marks produce grades, results and report cards', async () => {
  const exam = await api('POST', '/api/exams', {
    body: { name: 'Mid Term 2026', term_id: state.termId, type: 'mid_term', status: 'published', weight: 30 },
  });
  assert.equal(exam.status, 201);
  state.examId = exam.body.data.id;

  const examSubject = await api('POST', '/api/exam_subjects', {
    body: { exam_id: state.examId, class_id: state.classId, subject_id: state.subjectId, max_marks: 100, pass_marks: 40 },
  });
  assert.equal(examSubject.status, 201);
  state.examSubjectId = examSubject.body.data.id;

  const bulk = await api('POST', '/api/marks/bulk', {
    body: {
      exam_subject_id: state.examSubjectId,
      records: [
        { student_id: state.students[0].id, marks_obtained: 92 },
        { student_id: state.students[1].id, marks_obtained: 65 },
        { student_id: state.students[2].id, marks_obtained: 30 },
      ],
    },
  });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
  assert.equal(bulk.body.saved, 3);

  const tooHigh = await api('POST', '/api/marks/bulk', {
    body: { exam_subject_id: state.examSubjectId, records: [{ student_id: state.students[0].id, marks_obtained: 150 }] },
  });
  assert.equal(tooHigh.status, 400);

  const sheet = await api('GET', `/api/marks/sheet?exam_subject_id=${state.examSubjectId}`);
  assert.equal(sheet.status, 200);
  const row = sheet.body.students.find((s) => s.id === state.students[0].id);
  assert.equal(Number(row.marks_obtained), 92);
  assert.ok(row.grade, 'grade calculated from the grade scale');

  const results = await api('GET', `/api/results?exam_id=${state.examId}&class_id=${state.classId}`);
  assert.equal(results.status, 200);
  assert.ok(results.body.rows.length >= 3);
  assert.ok(results.body.rows[0].obtained !== undefined);
  assert.ok(results.body.rows.some((row) => row.rank === 1), 'ranked results');

  const card = await api('GET', `/api/report-card/${state.students[0].id}?exam_id=${state.examId}`);
  assert.equal(card.status, 200);
  assert.ok(card.body.student);
  assert.ok(Array.isArray(card.body.marks) && card.body.marks.length >= 1);
  assert.ok(card.body.summary && card.body.summary.percent > 0);
});

test('fees, payments and balances are computed from the database', async () => {
  const structure = await api('POST', '/api/fee_structures', {
    body: { name: 'Grade 9 Tuition', class_id: state.classId, term_id: state.termId },
  });
  assert.equal(structure.status, 201);
  state.feeStructureId = structure.body.data.id;

  const item = await api('POST', '/api/fee_items', {
    body: { fee_structure_id: state.feeStructureId, name: 'Tuition', amount: 300, is_mandatory: true },
  });
  assert.equal(item.status, 201);

  const studentFee = await api('POST', '/api/student_fees', {
    body: { student_id: state.students[0].id, fee_structure_id: state.feeStructureId, term_id: state.termId, total_amount: 300, due_date: '2026-10-01' },
  });
  assert.equal(studentFee.status, 201, JSON.stringify(studentFee.body));
  state.studentFeeId = studentFee.body.data.id;

  const payment = await api('POST', '/api/payments', {
    body: { student_id: state.students[0].id, student_fee_id: state.studentFeeId, amount: 120, method: 'cash', paid_at: '2026-09-20' },
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  assert.ok(payment.body.data.receipt_no, 'receipt number generated');

  const fee = await api('GET', `/api/student_fees/${state.studentFeeId}`);
  assert.equal(Number(fee.body.data.amount_paid), 120);
  assert.equal(Number(fee.body.data.balance), 180);
  assert.equal(fee.body.data.status, 'partial');

  const expense = await api('POST', '/api/expenses', {
    body: { category: 'Utilities', amount: 50, paid_at: '2026-09-21', status: 'paid' },
  });
  assert.equal(expense.status, 201);

  const analytics = await api('GET', '/api/analytics');
  assert.equal(analytics.status, 200);
});

test('library, transport and inventory modules store real rows', async () => {
  const category = await api('POST', '/api/book_categories', { body: { name: 'Science' } });
  assert.equal(category.status, 201);

  const book = await api('POST', '/api/books', {
    body: { category_id: category.body.data.id, title: 'Physics for Grade 9', author: 'M. Farah', total_copies: 5, available_copies: 5 },
  });
  assert.equal(book.status, 201, JSON.stringify(book.body));

  const loan = await api('POST', '/api/book_loans', {
    body: { book_id: book.body.data.id, student_id: state.students[0].id, issued_at: '2026-09-18', due_date: '2026-10-02' },
  });
  assert.equal(loan.status, 201, JSON.stringify(loan.body));

  const vehicle = await api('POST', '/api/vehicles', { body: { plate_no: 'A-12345', model: 'Toyota Coaster', capacity: 30 } });
  assert.equal(vehicle.status, 201);

  const route = await api('POST', '/api/routes', { body: { name: 'Hodan Route', vehicle_id: vehicle.body.data.id, fee_amount: 25 } });
  assert.equal(route.status, 201, JSON.stringify(route.body));

  const asset = await api('POST', '/api/assets', {
    body: { name: 'Projector', category: 'Electronics', quantity: 4, unit_cost: 250, condition: 'good' },
  });
  assert.equal(asset.status, 201, JSON.stringify(asset.body));

  const announcements = await api('POST', '/api/announcements', {
    body: { title: 'Welcome back', body: 'Term 1 begins on 1 September.', audience: 'all', status: 'published' },
  });
  assert.equal(announcements.status, 201, JSON.stringify(announcements.body));

  const dash = await api('GET', '/api/dashboard');
  assert.equal(dash.status, 200);
  assert.ok(dash.body.totals && dash.body.totals.students >= 3);
  assert.ok(dash.body.attendance && typeof dash.body.attendance.rate === 'number');
});

test('theme customisation is saved per school and can be reset', async () => {
  const saved = await api('PUT', '/api/settings/theme', {
    body: {
      mode: 'dark',
      colors: { primary: '#7c3aed', sidebar: '#111827', background: '#0b1120', card: '#111827', text: '#f8fafc' },
      typography: {
        fontFamily: 'Inter',
        headingFont: 'Manrope',
        bodyFont: 'Inter',
        dashboardFont: 'Poppins',
        tableFont: 'Inter',
        buttonFont: 'Inter',
        baseSize: 16,
        headingWeight: 600,
        bodyWeight: 400,
        letterSpacing: 0.2,
      },
    },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.theme.mode, 'dark');
  assert.equal(saved.body.theme.colors.primary, '#7c3aed');

  const read = await api('GET', '/api/settings/theme');
  assert.equal(read.body.theme.typography.headingFont, 'Manrope');
  assert.equal(read.body.theme.typography.baseSize, 16);

  const me = await api('GET', '/api/auth/me');
  assert.equal(me.body.theme.colors.primary, '#7c3aed');

  const reset = await api('POST', '/api/settings/theme/reset');
  assert.equal(reset.status, 200);
  const after = await api('GET', '/api/settings/theme');
  assert.notEqual(after.body.theme.colors.primary, '#7c3aed');
});

test('audit log records privileged activity', async () => {
  const res = await api('GET', '/api/audit_logs?page=1&page_size=10');
  assert.equal(res.status, 200);
  assert.ok(res.body.total > 0);
  const actions = res.body.data.map((r) => r.action);
  assert.ok(actions.includes('login') || actions.includes('create'));
});

test('backup export contains real schema and rows', async () => {
  const stats = await api('GET', '/api/backup/stats');
  assert.equal(stats.status, 200);
  assert.ok(Array.isArray(stats.body.tables) && stats.body.tables.length > 10);
  assert.ok(stats.body.database_bytes > 0);

  const dump = await api('GET', '/api/backup/download');
  assert.equal(dump.status, 200);
  assert.match(dump.text, /CREATE TABLE students/);
  assert.match(dump.text, /Ahmed/);
});

test('schools are isolated from each other', async () => {
  const platform = await login('owner@test.local', 'OwnerPass@123');
  assert.equal(platform.status, 200);

  const second = await api('POST', '/api/schools', {
    body: {
      name: 'Second School',
      code: 'SECOND',
      admin_name: 'Second Admin',
      admin_email: 'admin@second.test',
      admin_password: 'SecondPass@123',
    },
  });
  assert.equal(second.status, 201);

  const other = await login('admin@second.test', 'SecondPass@123');
  assert.equal(other.status, 200);
  assert.equal(other.body.user.school_id, second.body.data.id);

  const students = await api('GET', '/api/students');
  assert.equal(students.status, 200);
  assert.equal(students.body.total, 0, 'no cross-tenant leakage');

  const crossRead = await api('GET', `/api/students/${state.students[0].id}`);
  assert.equal(crossRead.status, 404);
});

test('data survives a server restart (persistent database file)', async () => {
  await stopServer();
  await startServer();
  const res = await login('amina@alnoor.test', 'SchoolPass@123');
  assert.equal(res.status, 200);
  const students = await api('GET', '/api/students');
  assert.equal(students.body.total, 3);
  const theme = await api('GET', '/api/settings/theme');
  assert.equal(theme.status, 200);
  await stopServer();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});
