import express from 'express';
import { all, get, run, tx, uuid, nowIso } from '../db.js';
import { ACTIONS, MODULES, ROLE_SEEDS, hasPermission } from '../permissions.js';
import { requirePermission, audit, hashPassword, passwordProblem } from '../security.js';
import { ApiError, badRequest, conflict, notFound, parsePaging } from '../util.js';
import { createDefaultGradeScale, DEFAULT_GRADE_SCALE } from '../seed.js';

const router = express.Router();
const PLATFORM_ROLES = ROLE_SEEDS.filter((r) => r.category === 'platform').map((r) => r.key);
const portalSafe = (u) => ({ ...u, password_hash: undefined });

function roleFor(schoolId, roleId) {
  return get('SELECT * FROM roles WHERE id = ? AND (school_id = ? OR school_id IS NULL)', [roleId, schoolId ?? '__none__']);
}

function assertRoleAssignable(req, role) {
  if (!role) throw notFound('Role not found');
  if (PLATFORM_ROLES.includes(role.key) && !req.user.is_platform) {
    throw new ApiError(403, 'Only platform administrators can assign platform roles');
  }
  const mine = req.user.permissions ?? [];
  const theirs = JSON.parse(role.permissions);
  if (!mine.includes('*')) {
    for (const permission of theirs) {
      if (!mine.includes(permission)) {
        throw new ApiError(403, 'You cannot assign a role with permissions you do not hold');
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Users                                                              */
/* ------------------------------------------------------------------ */

router.get('/users', requirePermission('users', 'view'), (req, res) => {
  const { page, pageSize, offset } = parsePaging(req.query);
  const schoolId = req.schoolId;
  const query = String(req.query.query ?? '').trim();
  const where = [];
  const params = [];
  if (!req.user.is_platform || req.query.school_id) {
    where.push('u.school_id = ?');
    params.push(req.query.school_id && req.user.is_platform ? String(req.query.school_id) : schoolId);
  }
  if (query) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    params.push(`%${query}%`, `%${query}%`);
  }
  if (req.query.role_id) {
    where.push('u.role_id = ?');
    params.push(String(req.query.role_id));
  }
  if (req.query.status) {
    where.push('u.status = ?');
    params.push(String(req.query.status));
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.locale, u.role_id, u.school_id,
            u.last_login_at, u.must_change_password, r.name AS role_name, r.key AS role_key,
            s.name AS school_name
     FROM users u JOIN roles r ON r.id = u.role_id
     LEFT JOIN schools s ON s.id = u.school_id
     ${clause} ORDER BY u.full_name LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );
  const total = Number(
    get(`SELECT COUNT(*) AS c FROM users u ${clause}`, params)?.c ?? 0,
  );
  res.json({ data: rows, page, page_size: pageSize, total, total_pages: Math.ceil(total / pageSize) || 1 });
});

router.post('/users', requirePermission('users', 'create'), (req, res) => {
  const body = req.body ?? {};
  const email = String(body.email ?? '').trim().toLowerCase();
  const fullName = String(body.full_name ?? '').trim();
  const password = String(body.password ?? '');
  if (!fullName) throw badRequest('Full name is required');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw badRequest('A valid email is required');
  const problem = passwordProblem(password);
  if (problem) throw badRequest(problem);
  if (get('SELECT id FROM users WHERE lower(email) = ?', [email])) throw conflict('That email is already registered');
  const schoolId = body.school_id && req.user.is_platform ? String(body.school_id) : req.schoolId;
  const role = roleFor(schoolId, String(body.role_id ?? ''));
  assertRoleAssignable(req, role);
  if (!schoolId) throw badRequest('A school must be selected');
  const now = nowIso();
  const id = uuid();
  run(
    `INSERT INTO users (id, school_id, role_id, full_name, email, password_hash, phone, status, must_change_password,
      locale, staff_id, student_id, guardian_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      schoolId,
      role.id,
      fullName,
      email,
      hashPassword(password),
      body.phone ? String(body.phone) : null,
      body.status === 'inactive' ? 'inactive' : 'active',
      body.must_change_password ? 1 : 0,
      ['en', 'so', 'ar'].includes(body.locale) ? body.locale : 'en',
      body.staff_id ? String(body.staff_id) : null,
      body.student_id ? String(body.student_id) : null,
      body.guardian_id ? String(body.guardian_id) : null,
      now,
      now,
    ],
  );
  audit(req, { action: 'create_user', module: 'users', entity: 'users', entityId: id, details: { email, role: role.key } });
  res.status(201).json({ data: portalSafe(get('SELECT * FROM users WHERE id = ?', [id])) });
});

router.patch('/users/:id', requirePermission('users', 'edit'), (req, res) => {
  const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw notFound('User not found');
  if (!req.user.is_platform && target.school_id !== req.schoolId) throw new ApiError(403, 'User belongs to another school');
  if (target.id === req.user.id && req.body?.status === 'inactive') throw badRequest('You cannot deactivate your own account');
  const updates = [];
  const params = [];
  if (req.body?.full_name !== undefined) {
    updates.push('full_name = ?');
    params.push(String(req.body.full_name).slice(0, 120));
  }
  if (req.body?.phone !== undefined) {
    updates.push('phone = ?');
    params.push(req.body.phone ? String(req.body.phone).slice(0, 40) : null);
  }
  if (req.body?.locale !== undefined && ['en', 'so', 'ar'].includes(req.body.locale)) {
    updates.push('locale = ?');
    params.push(req.body.locale);
  }
  if (req.body?.role_id !== undefined) {
    const role = roleFor(req.schoolId, String(req.body.role_id));
    assertRoleAssignable(req, role);
    updates.push('role_id = ?');
    params.push(role.id);
  }
  if (req.body?.staff_id !== undefined) {
    updates.push('staff_id = ?');
    params.push(req.body.staff_id ? String(req.body.staff_id) : null);
  }
  if (req.body?.student_id !== undefined) {
    updates.push('student_id = ?');
    params.push(req.body.student_id ? String(req.body.student_id) : null);
  }
  if (req.body?.guardian_id !== undefined) {
    updates.push('guardian_id = ?');
    params.push(req.body.guardian_id ? String(req.body.guardian_id) : null);
  }
  if (!updates.length) throw badRequest('No changes supplied');
  params.push(nowIso(), target.id);
  run(`UPDATE users SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`, params);
  audit(req, { action: 'update_user', module: 'users', entity: 'users', entityId: target.id });
  res.json({ data: portalSafe(get('SELECT * FROM users WHERE id = ?', [target.id])) });
});

router.post('/users/:id/status', requirePermission('users', 'manage'), (req, res) => {
  const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw notFound('User not found');
  if (!req.user.is_platform && target.school_id !== req.schoolId) throw new ApiError(403, 'User belongs to another school');
  if (target.id === req.user.id) throw badRequest('You cannot change the status of your own account');
  const status = req.body?.status === 'active' ? 'active' : 'inactive';
  tx(() => {
    run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), target.id]);
    if (status === 'inactive') run('UPDATE sessions SET revoked_at = ? WHERE user_id = ?', [nowIso(), target.id]);
  });
  audit(req, { action: status === 'active' ? 'activate_user' : 'deactivate_user', module: 'users', entity: 'users', entityId: target.id });
  res.json({ ok: true, status });
});

router.post('/users/:id/reset-password', requirePermission('users', 'manage'), (req, res) => {
  const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw notFound('User not found');
  if (!req.user.is_platform && target.school_id !== req.schoolId) throw new ApiError(403, 'User belongs to another school');
  const password = String(req.body?.password ?? '');
  const problem = passwordProblem(password);
  if (problem) throw badRequest(problem);
  tx(() => {
    run('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?', [
      hashPassword(password),
      nowIso(),
      target.id,
    ]);
    run('UPDATE sessions SET revoked_at = ? WHERE user_id = ?', [nowIso(), target.id]);
  });
  audit(req, { action: 'reset_password', module: 'users', entity: 'users', entityId: target.id });
  res.json({ ok: true });
});

router.delete('/users/:id', requirePermission('users', 'delete'), (req, res) => {
  const target = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw notFound('User not found');
  if (!req.user.is_platform && target.school_id !== req.schoolId) throw new ApiError(403, 'User belongs to another school');
  if (target.id === req.user.id) throw badRequest('You cannot delete your own account');
  if (target.is_platform && !req.user.is_platform) throw new ApiError(403, 'Not allowed');
  tx(() => {
    run('UPDATE sessions SET revoked_at = ? WHERE user_id = ?', [nowIso(), target.id]);
    run('DELETE FROM users WHERE id = ?', [target.id]);
  });
  audit(req, { action: 'delete_user', module: 'users', entity: 'users', entityId: target.id, details: { email: target.email } });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Roles and permissions                                              */
/* ------------------------------------------------------------------ */

router.get('/roles', requirePermission('roles', 'view'), (req, res) => {
  const rows = all(
    'SELECT * FROM roles WHERE school_id IS NULL OR school_id = ? ORDER BY category, name',
    [req.schoolId ?? '__platform__'],
  );
  const counts = all('SELECT role_id, COUNT(*) AS c FROM users GROUP BY role_id');
  const map = new Map(counts.map((c) => [c.role_id, Number(c.c)]));
  res.json({
    data: rows.map((r) => ({
      ...r,
      permissions: JSON.parse(r.permissions),
      user_count: map.get(r.id) ?? 0,
      editable: r.is_system ? Boolean(req.user.permissions.includes('*')) : true,
    })),
    modules: MODULES,
    actions: ACTIONS,
  });
});

router.post('/roles', requirePermission('roles', 'create'), (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const key = String(req.body?.key ?? name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (!name || !key) throw badRequest('Role name is required');
  const requested = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
  const valid = new Set(MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`)));
  const permissions = requested.filter((p) => valid.has(p));
  const mine = req.user.permissions;
  if (!mine.includes('*')) {
    const excessive = permissions.filter((p) => !mine.includes(p));
    if (excessive.length) throw new ApiError(403, 'You cannot grant permissions you do not hold');
  }
  if (get('SELECT id FROM roles WHERE key = ? AND school_id = ?', [key, req.schoolId])) {
    throw conflict('A role with that key already exists');
  }
  const id = uuid();
  const now = nowIso();
  run(
    `INSERT INTO roles (id, school_id, key, name, category, description, permissions, is_system, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      id,
      req.schoolId ?? null,
      key,
      name.slice(0, 80),
      String(req.body?.category ?? 'custom').slice(0, 40),
      String(req.body?.description ?? '').slice(0, 400),
      JSON.stringify(permissions),
      now,
      now,
    ],
  );
  audit(req, { action: 'create_role', module: 'roles', entity: 'roles', entityId: id, details: { key, permissions: permissions.length } });
  res.status(201).json({ data: { ...get('SELECT * FROM roles WHERE id = ?', [id]), permissions } });
});

router.patch('/roles/:id', requirePermission('roles', 'edit'), (req, res) => {
  const role = get('SELECT * FROM roles WHERE id = ?', [req.params.id]);
  if (!role) throw notFound('Role not found');
  if (role.school_id === null) {
    if (!req.user.permissions.includes('*')) throw new ApiError(403, 'Platform roles can only be edited by a platform super admin');
    if (role.key === 'platform_super_admin') throw badRequest('The platform super admin role cannot be modified');
  } else if (role.school_id !== req.schoolId && !req.user.is_platform) {
    throw new ApiError(403, 'Role belongs to another school');
  }
  const updates = [];
  const params = [];
  if (req.body?.name !== undefined) {
    updates.push('name = ?');
    params.push(String(req.body.name).slice(0, 80));
  }
  if (req.body?.description !== undefined) {
    updates.push('description = ?');
    params.push(String(req.body.description).slice(0, 400));
  }
  if (req.body?.permissions !== undefined) {
    if (!Array.isArray(req.body.permissions)) throw badRequest('permissions must be an array');
    const valid = new Set(MODULES.flatMap((m) => ACTIONS.map((a) => `${m}:${a}`)));
    const permissions = req.body.permissions.filter((p) => valid.has(p));
    if (!req.user.permissions.includes('*')) {
      const excessive = permissions.filter((p) => !req.user.permissions.includes(p));
      if (excessive.length) throw new ApiError(403, 'You cannot grant permissions you do not hold');
    }
    updates.push('permissions = ?');
    params.push(JSON.stringify(permissions));
  }
  if (!updates.length) throw badRequest('No changes supplied');
  params.push(nowIso(), role.id);
  run(`UPDATE roles SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`, params);
  audit(req, { action: 'update_role', module: 'roles', entity: 'roles', entityId: role.id, details: { key: role.key } });
  const updated = get('SELECT * FROM roles WHERE id = ?', [role.id]);
  res.json({ data: { ...updated, permissions: JSON.parse(updated.permissions) } });
});

router.delete('/roles/:id', requirePermission('roles', 'delete'), (req, res) => {
  const role = get('SELECT * FROM roles WHERE id = ?', [req.params.id]);
  if (!role) throw notFound('Role not found');
  if (role.is_system) throw badRequest('Built-in roles cannot be deleted');
  if (role.school_id !== req.schoolId && !req.user.is_platform) throw new ApiError(403, 'Role belongs to another school');
  const used = Number(get('SELECT COUNT(*) AS c FROM users WHERE role_id = ?', [role.id])?.c ?? 0);
  if (used) throw conflict('Reassign the users of this role before deleting it');
  run('DELETE FROM roles WHERE id = ?', [role.id]);
  audit(req, { action: 'delete_role', module: 'roles', entity: 'roles', entityId: role.id, details: { key: role.key } });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Schools (platform level)                                           */
/* ------------------------------------------------------------------ */

function assertPlatform(req) {
  if (!req.user.is_platform) throw new ApiError(403, 'Platform administrator access required');
}

router.get('/schools', (req, res) => {
  assertPlatform(req);
  const rows = all(
    `SELECT s.*,
       (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS students,
       (SELECT COUNT(*) FROM staff stf WHERE stf.school_id = s.id AND stf.status = 'active') AS staff,
       (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id) AS users,
       (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.school_id = s.id) AS revenue
     FROM schools s ORDER BY s.name`,
  );
  res.json({ data: rows });
});

router.post('/schools', requirePermission('schools', 'create'), (req, res) => {
  assertPlatform(req);
  const name = String(req.body?.name ?? '').trim();
  const code = String(req.body?.code ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
  if (!name || !code) throw badRequest('School name and code are required');
  if (get('SELECT id FROM schools WHERE code = ?', [code])) throw conflict('That school code is already used');
  const adminEmail = String(req.body?.admin_email ?? '').trim().toLowerCase();
  const adminName = String(req.body?.admin_name ?? '').trim();
  const adminPassword = String(req.body?.admin_password ?? '');
  if (!adminName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
    throw badRequest('School administrator name and a valid email are required');
  }
  const problem = passwordProblem(adminPassword);
  if (problem) throw badRequest(`Administrator password: ${problem}`);
  if (get('SELECT id FROM users WHERE lower(email) = ?', [adminEmail])) throw conflict('That administrator email is already registered');
  const now = nowIso();
  const schoolId = uuid();
  const created = tx(() => {
    run(
      `INSERT INTO schools (id, name, code, email, phone, address, motto, currency, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [
        schoolId,
        name.slice(0, 120),
        code,
        req.body?.email ? String(req.body.email) : null,
        req.body?.phone ? String(req.body.phone) : null,
        req.body?.address ? String(req.body.address) : null,
        req.body?.motto ? String(req.body.motto) : null,
        String(req.body?.currency ?? 'USD').slice(0, 8),
        String(req.body?.timezone ?? 'UTC').slice(0, 60),
        now,
        now,
      ],
    );
    createDefaultGradeScale(schoolId);
    const adminRole = get("SELECT id FROM roles WHERE key = 'school_super_admin' AND school_id IS NULL");
    const userId = uuid();
    run(
      `INSERT INTO users (id, school_id, role_id, full_name, email, password_hash, status, must_change_password, locale, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', 1, 'en', ?, ?)`,
      [userId, schoolId, adminRole.id, adminName.slice(0, 120), adminEmail, hashPassword(adminPassword), now, now],
    );
    if (req.body?.starter_structure !== false) seedStarterStructure(schoolId, now);
    return { schoolId, userId };
  });
  audit(req, { action: 'create_school', module: 'schools', entity: 'schools', entityId: schoolId, details: { name, code } });
  res.status(201).json({ data: get('SELECT * FROM schools WHERE id = ?', [created.schoolId]), admin_user_id: created.userId });
});

router.patch('/schools/:id', requirePermission('schools', 'edit'), (req, res) => {
  assertPlatform(req);
  const school = get('SELECT * FROM schools WHERE id = ?', [req.params.id]);
  if (!school) throw notFound('School not found');
  const allowed = ['name', 'email', 'phone', 'address', 'motto', 'principal_name', 'currency', 'timezone', 'logo_url'];
  const updates = [];
  const params = [];
  for (const key of allowed) {
    if (req.body?.[key] !== undefined) {
      updates.push(`${key} = ?`);
      params.push(String(req.body[key]).slice(0, 300));
    }
  }
  if (req.body?.status !== undefined) {
    updates.push('status = ?');
    params.push(req.body.status === 'inactive' ? 'inactive' : 'active');
  }
  if (!updates.length) throw badRequest('No changes supplied');
  params.push(nowIso(), school.id);
  run(`UPDATE schools SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`, params);
  audit(req, { action: 'update_school', module: 'schools', entity: 'schools', entityId: school.id });
  res.json({ data: get('SELECT * FROM schools WHERE id = ?', [school.id]) });
});

/** Creates a real starter academic structure for a brand new school. */
function seedStarterStructure(schoolId, now) {
  const yearId = uuid();
  run(
    `INSERT INTO academic_years (id, school_id, name, start_date, end_date, is_current, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, 'active', ?, ?)`,
    [yearId, schoolId, `${new Date().getFullYear()} Academic Year`, `${new Date().getFullYear()}-09-01`, `${new Date().getFullYear() + 1}-06-30`, now, now],
  );
  const terms = [
    ['Term 1', `${new Date().getFullYear()}-09-01`, `${new Date().getFullYear()}-12-15`],
    ['Term 2', `${new Date().getFullYear() + 1}-01-08`, `${new Date().getFullYear() + 1}-03-28`],
    ['Term 3', `${new Date().getFullYear() + 1}-04-08`, `${new Date().getFullYear() + 1}-06-28`],
  ];
  terms.forEach(([name, start, end], index) => {
    run(
      `INSERT INTO terms (id, school_id, academic_year_id, name, start_date, end_date, is_current, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [uuid(), schoolId, yearId, name, start, end, index === 0 ? 1 : 0, now, now],
    );
  });
  const classes = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'];
  classes.forEach((name, index) => {
    const classId = uuid();
    run(
      `INSERT INTO classes (id, school_id, name, level, capacity, room, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 40, ?, 'active', ?, ?)`,
      [classId, schoolId, name, index + 7, `R-${index + 1}`, now, now],
    );
    ['A', 'B'].forEach((section) => {
      run(
        `INSERT INTO sections (id, school_id, class_id, name, capacity, room, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 20, ?, 'active', ?, ?)`,
        [uuid(), schoolId, classId, section, 20, `${name}-${section}`, now, now],
      );
    });
  });
  const subjects = [
    ['MATH', 'Mathematics'],
    ['ENG', 'English Language'],
    ['SCI', 'Science'],
    ['SOM', 'Somali Language'],
    ['ARA', 'Arabic Language'],
    ['ICT', 'Information Technology'],
    ['SOC', 'Social Studies'],
    ['ISL', 'Islamic Studies'],
  ];
  subjects.forEach(([code, name]) => {
    run(
      `INSERT INTO subjects (id, school_id, code, name, is_core, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 'active', ?, ?)`,
      [uuid(), schoolId, code, name, now, now],
    );
  });
}

router.get('/permissions', (req, res) => {
  res.json({
    modules: MODULES,
    actions: ACTIONS,
    catalog: MODULES.map((m) => ({ module: m, permissions: ACTIONS.map((a) => `${m}:${a}`) })),
  });
});

router.get('/grade-scales/:id/grades', (req, res) => {
  const scale = get('SELECT * FROM grade_scales WHERE id = ? AND school_id = ?', [req.params.id, req.schoolId]);
  if (!scale) throw notFound('Grade scale not found');
  res.json({ data: all('SELECT * FROM grades WHERE grade_scale_id = ? ORDER BY min_percent DESC', [scale.id]) });
});

router.get('/system/health', (req, res) => {
  res.json({
    ok: true,
    school_id: req.schoolId,
    role: req.user.role_key,
    permissions: req.user.permissions.length,
    default_scale: Boolean(get('SELECT id FROM grade_scales WHERE school_id = ? AND is_default = 1', [req.schoolId])),
    default_grades: DEFAULT_GRADE_SCALE.length,
  });
});

export default router;
