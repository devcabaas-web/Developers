import crypto from 'node:crypto';
import { all, get, run, uuid, nowIso } from './db.js';
import { hasPermission } from './permissions.js';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const SESSION_COOKIE = 'erp_sid';
export const CSRF_COOKIE = 'erp_csrf';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${key.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'hex');
    const key = crypto.scryptSync(password, salt, expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
    });
    return crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

export function passwordProblem(password) {
  const value = String(password ?? '');
  if (value.length < 8) return 'Password must be at least 8 characters long';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return 'Password must contain at least one letter and one number';
  }
  return null;
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function createSession(userId, req) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  run(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_token, ip, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), userId, sha256(token), csrf, req.ip ?? null, req.get('user-agent') ?? null, expiresAt, nowIso()],
  );
  return { token, csrf, expiresAt };
}

export function destroySession(sessionId) {
  run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowIso(), sessionId]);
}

export function loadSessionUser(token) {
  if (!token) return null;
  const row = get(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at,
            u.id, u.school_id, u.full_name, u.email, u.status AS user_status,
            u.role_id, u.must_change_password, u.locale, u.student_id, u.guardian_id,
            r.key AS role_key, r.name AS role_name, r.category AS role_category, r.permissions
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL`,
    [sha256(token)],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  if (row.user_status !== 'active') return null;
  let permissions = [];
  try {
    permissions = JSON.parse(row.permissions);
  } catch {
    permissions = [];
  }
  return {
    sessionId: row.session_id,
    csrf: row.csrf_token,
    user: {
      id: row.id,
      school_id: row.school_id,
      full_name: row.full_name,
      email: row.email,
      role_id: row.role_id,
      role_key: row.role_key,
      role_name: row.role_name,
      role_category: row.role_category,
      permissions,
      is_platform: row.role_category === 'platform',
      must_change_password: Boolean(row.must_change_password),
      locale: row.locale ?? 'en',
      student_id: row.student_id,
      guardian_id: row.guardian_id,
    },
  };
}

export function cookieOptions(extra = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    ...extra,
  };
}

export function attachUser(req, _res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  const session = loadSessionUser(token);
  if (session) {
    req.user = session.user;
    req.session = { id: session.sessionId, csrf: session.csrf };
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

export function resolveTenant(req, _res, next) {
  if (!req.user) return next();
  if (req.user.is_platform) {
    req.schoolId = req.get('x-school-id') || req.query.school_id || null;
    req.tenantOptional = true;
  } else {
    req.schoolId = req.user.school_id;
  }
  next();
}

export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.endsWith('/auth/login')) return next();
  if (!req.user) return next();
  const token = req.get('x-csrf-token');
  if (!token || token !== req.session?.csrf) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }
  next();
}

export function requirePermission(module, action) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!hasPermission(req.user.permissions, module, action)) {
      return res.status(403).json({
        error: `Your role (${req.user.role_name}) cannot ${action} ${module}`,
      });
    }
    next();
  };
}

export function requireSchool(req, res, next) {
  if (!req.schoolId) {
    return res.status(400).json({ error: 'Select a school first (X-School-Id header)' });
  }
  next();
}

export function audit(req, { action, module, entity = null, entityId = null, details = null }) {
  try {
    run(
      `INSERT INTO audit_logs (id, school_id, user_id, actor_name, action, module, entity, entity_id, details, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid(),
        req.schoolId ?? req.user?.school_id ?? null,
        req.user?.id ?? null,
        req.user?.full_name ?? 'system',
        action,
        module,
        entity,
        entityId,
        details ? JSON.stringify(details) : null,
        req.ip ?? null,
        nowIso(),
      ],
    );
  } catch {
    /* auditing must never break the request */
  }
}

/** Creates an in-app notification row (optionally linked to a student). */
export function notify(schoolId, { userId = null, studentId = null, title, body = null, type = 'info', link = null }) {
  const id = uuid();
  run(
    `INSERT INTO notifications (id, school_id, user_id, student_id, title, body, type, link, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, schoolId, userId, studentId, title, body, type, link, nowIso(), nowIso()],
  );
  return id;
}

const buckets = new Map();

export function rateLimit({ windowMs = 60_000, max = 120, keyPrefix = 'global' } = {}) {
  return (req, res, next) => {
    const key = `${keyPrefix}:${req.ip}`;
    const now = Date.now();
    const bucket = buckets.get(key) ?? [];
    const recent = bucket.filter((ts) => now - ts < windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please slow down.' });
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

export function recentLoginFailures(email, ip) {
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const row = get(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE success = 0 AND created_at > ? AND (email = ? OR ip = ?)`,
    [since, email ?? '', ip ?? ''],
  );
  return Number(row?.c ?? 0);
}

export function recordLoginAttempt(email, ip, success) {
  run('INSERT INTO login_attempts (id, email, ip, success, created_at) VALUES (?, ?, ?, ?, ?)', [
    uuid(),
    email ?? null,
    ip ?? null,
    success ? 1 : 0,
    nowIso(),
  ]);
  run('DELETE FROM login_attempts WHERE created_at < ?', [
    new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  ]);
}

/** Student ids a portal user (student/parent) may access. */
export function portalStudentIds(user) {
  const ids = new Set();
  if (user.student_id) ids.add(user.student_id);
  if (user.role_key === 'student' || user.student_id) {
    const byUser = get('SELECT id FROM students WHERE id = ?', [user.student_id ?? '']);
    if (byUser) ids.add(byUser.id);
  }
  if (user.guardian_id) {
    for (const row of all('SELECT student_id FROM student_guardians WHERE guardian_id = ?', [user.guardian_id])) {
      ids.add(row.student_id);
    }
  }
  const guardian = get('SELECT id FROM guardians WHERE user_id = ?', [user.id]);
  if (guardian) {
    for (const row of all('SELECT student_id FROM student_guardians WHERE guardian_id = ?', [guardian.id])) {
      ids.add(row.student_id);
    }
  }
  return [...ids];
}
