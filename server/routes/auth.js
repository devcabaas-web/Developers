import express from 'express';
import { get, run, all, nowIso } from '../db.js';
import {
  SESSION_COOKIE,
  CSRF_COOKIE,
  cookieOptions,
  createSession,
  destroySession,
  hashPassword,
  loadSessionUser,
  passwordProblem,
  rateLimit,
  recordLoginAttempt,
  recentLoginFailures,
  verifyPassword,
  audit,
} from '../security.js';
import { ApiError, badRequest } from '../util.js';
import { DEFAULT_THEME, sanitizeTheme } from '../theme.js';

const router = express.Router();

function publicUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    role_id: user.role_id,
    role_key: user.role_key,
    role_name: user.role_name,
    role_category: user.role_category,
    school_id: user.school_id,
    is_platform: user.is_platform,
    must_change_password: user.must_change_password,
    locale: user.locale,
    permissions: user.permissions,
  };
}

export function themeForSchool(schoolId) {
  const row = schoolId
    ? get("SELECT value FROM app_settings WHERE key = 'theme' AND school_id = ?", [schoolId])
    : null;
  const platform = row ?? get("SELECT value FROM app_settings WHERE key = 'theme' AND school_id IS NULL");
  if (!platform) return DEFAULT_THEME;
  try {
    return sanitizeTheme(JSON.parse(platform.value), DEFAULT_THEME);
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(schoolId, theme, userId) {
  const value = JSON.stringify(sanitizeTheme(theme, DEFAULT_THEME));
  const existing = get(
    "SELECT id FROM app_settings WHERE key = 'theme' AND COALESCE(school_id, 'platform') = COALESCE(?, 'platform')",
    [schoolId],
  );
  if (existing) {
    run('UPDATE app_settings SET value = ?, updated_by = ?, updated_at = ? WHERE id = ?', [
      value,
      userId ?? null,
      nowIso(),
      existing.id,
    ]);
  } else {
    const { uuid } = require('../db.js');
    run(
      'INSERT INTO app_settings (id, school_id, key, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [uuid(), schoolId ?? null, 'theme', value, userId ?? null, nowIso()],
    );
  }
  return JSON.parse(value);
}

router.post('/login', rateLimit({ windowMs: 60_000, max: 20, keyPrefix: 'login' }), (req, res, next) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) throw badRequest('Email and password are required');
    if (recentLoginFailures(email, req.ip) >= 10) {
      throw new ApiError(429, 'Too many failed attempts. Please wait 15 minutes and try again.');
    }
    const row = get(
      `SELECT u.*, r.key AS role_key, r.name AS role_name, r.category AS role_category
       FROM users u JOIN roles r ON r.id = u.role_id WHERE lower(u.email) = ?`,
      [email],
    );
    const valid = row ? verifyPassword(password, row.password_hash) : false;
    recordLoginAttempt(email, req.ip, valid);
    if (!valid) {
      audit(req, { action: 'login_failed', module: 'users', details: { email } });
      throw new ApiError(401, 'Invalid email or password');
    }
    if (row.status !== 'active') throw new ApiError(403, 'This account has been deactivated. Contact your administrator.');
    const session = createSession(row.id, req);
    run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), row.id]);
    res.cookie(SESSION_COOKIE, session.token, cookieOptions({ maxAge: 1000 * 60 * 60 * 12 }));
    res.cookie(CSRF_COOKIE, session.csrf, cookieOptions({ httpOnly: false, maxAge: 1000 * 60 * 60 * 12 }));
    const loaded = loadSessionUser(session.token);
    audit({ ...req, user: loaded.user, schoolId: row.school_id }, { action: 'login', module: 'users' });
    const school = row.school_id ? get('SELECT * FROM schools WHERE id = ?', [row.school_id]) : null;
    res.json({
      user: publicUser(loaded.user),
      csrf: session.csrf,
      theme: themeForSchool(row.school_id),
      school,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', (req, res) => {
  if (req.session?.id) {
    destroySession(req.session.id);
    audit(req, { action: 'logout', module: 'users' });
  }
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.clearCookie(CSRF_COOKIE, cookieOptions({ httpOnly: false }));
  res.json({ ok: true });
});

router.get('/me', (req, res, next) => {
  try {
    if (!req.user) throw new ApiError(401, 'Authentication required');
    const school = req.user.school_id
      ? get('SELECT * FROM schools WHERE id = ?', [req.user.school_id])
      : null;
    const student = req.user.student_id
      ? get('SELECT id, admission_no, first_name, last_name, class_id, section_id FROM students WHERE id = ?', [
          req.user.student_id,
        ])
      : null;
    res.json({
      user: publicUser(req.user),
      csrf: req.session.csrf,
      theme: themeForSchool(req.user.school_id),
      school,
      student,
      unread_notifications: Number(
        get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id])?.c ?? 0,
      ),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/change-password', (req, res, next) => {
  try {
    const current = String(req.body?.current_password ?? '');
    const next_ = String(req.body?.new_password ?? '');
    const row = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!verifyPassword(current, row.password_hash)) throw badRequest('Current password is incorrect');
    const problem = passwordProblem(next_);
    if (problem) throw badRequest(problem);
    if (next_ === current) throw badRequest('Choose a password different from the current one');
    run('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?', [
      hashPassword(next_),
      nowIso(),
      req.user.id,
    ]);
    run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ?', [
      nowIso(),
      req.user.id,
      req.session.id,
    ]);
    audit(req, { action: 'change_password', module: 'users' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.put('/locale', (req, res, next) => {
  try {
    const locale = ['en', 'so', 'ar'].includes(req.body?.locale) ? req.body.locale : 'en';
    run('UPDATE users SET locale = ?, updated_at = ? WHERE id = ?', [locale, nowIso(), req.user.id]);
    res.json({ ok: true, locale });
  } catch (error) {
    next(error);
  }
});

router.get('/sessions', (req, res) => {
  const rows = all(
    `SELECT id, ip, user_agent, created_at, expires_at FROM sessions
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC`,
    [req.user.id, nowIso()],
  );
  res.json({ data: rows });
});

export default router;
