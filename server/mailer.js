/**
 * Optional SMTP delivery for queued notifications.
 * Without SMTP_HOST the queue is kept and reported as pending, so the
 * application never pretends an email was delivered.
 */
import { all, get, run, nowIso } from './db.js';

let transport = null;
let loadError = null;

export function mailerConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function getTransport() {
  if (transport || loadError) return transport;
  if (!mailerConfigured()) return null;
  try {
    const { default: nodemailer } = await import('nodemailer');
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: String(process.env.SMTP_SECURE ?? 'false') === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  } catch (error) {
    loadError = error.message;
    transport = null;
  }
  return transport;
}

export async function flushEmailQueue(limit = 25) {
  const queued = all(
    `SELECT * FROM notifications WHERE channel = 'email' AND email_status = 'queued' ORDER BY created_at LIMIT ${Number(limit)}`,
  );
  if (!queued.length) return { sent: 0, failed: 0, pending: 0, configured: mailerConfigured() };
  const client = await getTransport();
  if (!client) {
    return { sent: 0, failed: 0, pending: queued.length, configured: false, reason: loadError ?? 'SMTP is not configured' };
  }
  let sent = 0;
  let failed = 0;
  for (const row of queued) {
    const to = row.recipient_email || get('SELECT email FROM users WHERE id = ?', [row.user_id])?.email;
    if (!to) {
      run("UPDATE notifications SET email_status = 'failed', email_error = ? WHERE id = ?", ['No recipient address', row.id]);
      failed += 1;
      continue;
    }
    try {
      await client.sendMail({
        from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
        to,
        subject: row.title,
        text: row.body ?? '',
      });
      run("UPDATE notifications SET email_status = 'sent', email_sent_at = ?, email_error = NULL WHERE id = ?", [nowIso(), row.id]);
      sent += 1;
    } catch (error) {
      run("UPDATE notifications SET email_status = 'failed', email_error = ? WHERE id = ?", [String(error.message).slice(0, 300), row.id]);
      failed += 1;
    }
  }
  return { sent, failed, pending: 0, configured: true };
}

export function startMailerLoop(intervalMs = 60_000) {
  if (!mailerConfigured()) return null;
  const timer = setInterval(() => {
    flushEmailQueue().catch(() => {});
  }, intervalMs);
  timer.unref?.();
  return timer;
}
