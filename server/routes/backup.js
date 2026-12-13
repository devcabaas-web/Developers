import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { all, get, run, exec, tx, uuid, nowIso, dumpDatabase, UPLOAD_DIR, DB_PATH } from '../db.js';
import { requirePermission, audit } from '../security.js';
import { hasPermission } from '../permissions.js';
import { ApiError, badRequest, notFound, forbidden } from '../util.js';
import { flushEmailQueue, mailerConfigured } from '../mailer.js';

const router = express.Router();

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

/* ------------------------------------------------------------------ */
/* Backup and restore                                                 */
/* ------------------------------------------------------------------ */

router.get('/backup/stats', requirePermission('settings', 'view'), (req, res) => {
  const tables = all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const counts = tables.map((t) => ({ table: t.name, rows: Number(get(`SELECT COUNT(*) AS c FROM ${t.name}`)?.c ?? 0) }));
  const files = Number(get('SELECT COUNT(*) AS c FROM files WHERE school_id = ?', [req.schoolId])?.c ?? 0);
  let dbBytes = 0;
  try {
    dbBytes = fs.statSync(DB_PATH).size;
  } catch {
    dbBytes = 0;
  }
  res.json({
    database_bytes: dbBytes,
    uploads: files,
    tables: counts.filter((c) => c.rows > 0),
    mailer_configured: mailerConfigured(),
    last_backup_at: get('SELECT created_at FROM audit_logs WHERE action = ? AND school_id = ? ORDER BY created_at DESC LIMIT 1', [
      'download_backup',
      req.schoolId,
    ])?.created_at ?? null,
  });
});

router.get('/backup/download', requirePermission('settings', 'manage'), (req, res) => {
  const sql = dumpDatabase();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  audit(req, { action: 'download_backup', module: 'settings', entity: 'backup', details: { bytes: sql.length } });
  res.setHeader('Content-Type', 'application/sql');
  res.setHeader('Content-Disposition', `attachment; filename="school-erp-backup-${stamp}.sql"`);
  res.send(sql);
});

router.post('/backup/restore', requirePermission('settings', 'manage'), (req, res) => {
  const sql = String(req.body?.sql ?? '');
  if (req.body?.confirm !== 'RESTORE') throw badRequest('Type RESTORE to confirm replacing the database contents');
  if (!sql.includes('CREATE TABLE') || !sql.includes('INSERT INTO')) {
    throw badRequest('The uploaded file is not a valid ERP SQL backup');
  }
  if (sql.length > 40 * 1024 * 1024) throw badRequest('Backup file is too large to restore');
  const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  tx(() => {
    exec('PRAGMA foreign_keys = OFF');
    for (const t of tables) run(`DELETE FROM ${t.name}`);
    exec(sql);
    exec('PRAGMA foreign_keys = ON');
  });
  const check = all('PRAGMA foreign_key_check');
  res.json({ ok: true, restored_statements: sql.split(';').filter((s) => s.trim()).length, foreign_key_violations: check.length });
});

/* ------------------------------------------------------------------ */
/* Secure file storage                                                */
/* ------------------------------------------------------------------ */

function canUpload(user) {
  return ['students:edit', 'staff:edit', 'exams:edit', 'settings:edit', 'students:create', 'staff:create'].some((p) =>
    hasPermission(user.permissions, ...p.split(':')),
  );
}

router.post('/files', (req, res) => {
  if (!canUpload(req.user)) throw forbidden('You cannot upload files');
  const { name, mime, data } = req.body ?? {};
  if (!name || !data) throw badRequest('A file name and base64 data are required');
  if (!ALLOWED_MIME.has(String(mime))) throw badRequest('That file type is not allowed');
  const buffer = Buffer.from(String(data), 'base64');
  if (!buffer.length) throw badRequest('The uploaded file is empty');
  if (buffer.length > 8 * 1024 * 1024) throw badRequest('Files must be 8 MB or smaller');
  const safeExt = path.extname(String(name)).slice(0, 12).replace(/[^.a-zA-Z0-9]/g, '');
  const stored = `${crypto.randomUUID()}${safeExt}`;
  const target = path.join(UPLOAD_DIR, stored);
  fs.writeFileSync(target, buffer, { mode: 0o640 });
  const id = uuid();
  run(
    'INSERT INTO files (id, school_id, name, mime, size, path, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, req.schoolId, String(name).slice(0, 200), String(mime), buffer.length, stored, req.user.id, nowIso()],
  );
  audit(req, { action: 'upload_file', module: 'students', entity: 'files', entityId: id, details: { name, size: buffer.length } });
  res.status(201).json({ data: { id, name, mime, size: buffer.length, url: `/api/files/${id}` } });
});

router.get('/files/:id', (req, res) => {
  const file = get('SELECT * FROM files WHERE id = ?', [req.params.id]);
  if (!file) throw notFound('File not found');
  if (!req.user.is_platform && file.school_id !== req.schoolId) throw forbidden('File belongs to another school');
  const target = path.join(UPLOAD_DIR, path.basename(file.path));
  if (!fs.existsSync(target)) throw notFound('Stored file is missing');
  res.setHeader('Content-Type', file.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
  fs.createReadStream(target).pipe(res);
});

router.delete('/files/:id', (req, res) => {
  if (!canUpload(req.user)) throw forbidden('You cannot delete files');
  const file = get('SELECT * FROM files WHERE id = ?', [req.params.id]);
  if (!file) throw notFound('File not found');
  if (!req.user.is_platform && file.school_id !== req.schoolId) throw forbidden('File belongs to another school');
  run('DELETE FROM files WHERE id = ?', [file.id]);
  try {
    fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(file.path)));
  } catch {
    /* already gone */
  }
  audit(req, { action: 'delete_file', module: 'students', entity: 'files', entityId: file.id });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Email delivery status                                              */
/* ------------------------------------------------------------------ */

router.get('/mailer/status', requirePermission('settings', 'view'), (req, res) => {
  const queued = Number(get("SELECT COUNT(*) AS c FROM notifications WHERE email_status = 'queued'")?.c ?? 0);
  const sent = Number(get("SELECT COUNT(*) AS c FROM notifications WHERE email_status = 'sent'")?.c ?? 0);
  const failed = Number(get("SELECT COUNT(*) AS c FROM notifications WHERE email_status = 'failed'")?.c ?? 0);
  res.json({ configured: mailerConfigured(), queued, sent, failed });
});

router.post('/mailer/flush', requirePermission('settings', 'manage'), async (req, res) => {
  const result = await flushEmailQueue();
  audit(req, { action: 'flush_email_queue', module: 'communication', details: result });
  res.json(result);
});

export default router;
