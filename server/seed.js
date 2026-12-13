import { all, get, run, uuid, nowIso, count } from './db.js';
import { ROLE_SEEDS } from './permissions.js';
import { hashPassword } from './security.js';

export function seedRoles() {
  const now = nowIso();
  for (const role of ROLE_SEEDS) {
    const existing = get('SELECT id FROM roles WHERE key = ? AND school_id IS NULL', [role.key]);
    const permissions = JSON.stringify(role.permissions);
    if (existing) {
      run('UPDATE roles SET name = ?, category = ?, description = ?, permissions = ?, updated_at = ? WHERE id = ?', [
        role.name,
        role.category,
        role.description ?? null,
        permissions,
        now,
        existing.id,
      ]);
    } else {
      run(
        `INSERT INTO roles (id, school_id, key, name, category, description, permissions, is_system, created_at, updated_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [uuid(), role.key, role.name, role.category, role.description ?? null, permissions, now, now],
      );
    }
  }
}

export const DEFAULT_GRADE_SCALE = [
  { grade: 'A+', min: 90, max: 100, points: 4.0, remark: 'Excellent' },
  { grade: 'A', min: 80, max: 89.99, points: 4.0, remark: 'Very good' },
  { grade: 'B', min: 70, max: 79.99, points: 3.0, remark: 'Good' },
  { grade: 'C', min: 60, max: 69.99, points: 2.0, remark: 'Satisfactory' },
  { grade: 'D', min: 50, max: 59.99, points: 1.0, remark: 'Needs improvement' },
  { grade: 'E', min: 40, max: 49.99, points: 0.5, remark: 'Weak' },
  { grade: 'F', min: 0, max: 39.99, points: 0, remark: 'Fail' },
];

/** Creates the default grading scale for a school inside a transaction. */
export function createDefaultGradeScale(schoolId) {
  const now = nowIso();
  const scaleId = uuid();
  run(
    'INSERT INTO grade_scales (id, school_id, name, is_default, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
    [scaleId, schoolId, 'Standard Grading', now, now],
  );
  for (const row of DEFAULT_GRADE_SCALE) {
    run(
      `INSERT INTO grades (id, school_id, grade_scale_id, grade, min_percent, max_percent, points, remark, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuid(), schoolId, scaleId, row.grade, row.min, row.max, row.points, row.remark, now, now],
    );
  }
  return scaleId;
}

/**
 * First-run bootstrap: a platform super admin is required to log in.
 * Credentials come from the environment, otherwise a documented default is used
 * and the account is flagged to change its password.
 */
export function ensureBootstrapAdmin() {
  if (count('users') > 0) return null;
  const role = get("SELECT id FROM roles WHERE key = 'platform_super_admin' AND school_id IS NULL");
  if (!role) return null;
  const email = (process.env.ADMIN_EMAIL || 'admin@school-erp.app').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@12345';
  const now = nowIso();
  const id = uuid();
  run(
    `INSERT INTO users (id, school_id, role_id, full_name, email, password_hash, status, must_change_password, locale, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, 'active', 1, 'en', ?, ?)`,
    [id, role.id, 'Platform Super Admin', email, hashPassword(password), now, now],
  );
  return { id, email, password };
}

export function bootstrap() {
  seedRoles();
  return ensureBootstrapAdmin();
}

export default { bootstrap, seedRoles, createDefaultGradeScale };
