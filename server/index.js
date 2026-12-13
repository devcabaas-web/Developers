import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { initDb, driverName, get } from './db.js';
import { bootstrap } from './seed.js';
import { attachUser, requireAuth, resolveTenant, csrfGuard, rateLimit } from './security.js';
import { sanitizeTheme } from './theme.js';
import authRouter from './routes/auth.js';
import coreRouter from './routes/core.js';
import adminRouter from './routes/admin.js';
import backupRouter from './routes/backup.js';
import resourcesRouter from './routes/resources.js';
import { startMailerLoop } from './mailer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '..', 'client', 'dist');

export async function createApp() {
  await initDb();
  bootstrap();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "script-src 'self'",
        "connect-src 'self'",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    );
    next();
  });

  app.use(express.json({ limit: '14mb' }));
  app.use(cookieParser());

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, driver: driverName, time: new Date().toISOString() });
  });

  // Public branding for the sign-in screen (no session required).
  app.get('/api/public/config', (req, res) => {
    const school = get("SELECT id, name, logo_url, motto FROM schools WHERE status = 'active' ORDER BY created_at LIMIT 1");
    let theme = null;
    if (school) {
      const row = get('SELECT value FROM app_settings WHERE school_id = ? AND key = ?', [school.id, 'theme']);
      theme = sanitizeTheme(row?.value ? JSON.parse(row.value) : {});
    } else {
      theme = sanitizeTheme({});
    }
    res.json({ theme, school: school ?? null, has_school: Boolean(school) });
  });

  app.use('/api', attachUser);
  app.use('/api/auth', authRouter);
  app.use('/api', rateLimit({ windowMs: 60_000, max: 1200, keyPrefix: 'api' }));
  app.use('/api', requireAuth, resolveTenant, csrfGuard);
  app.use('/api', coreRouter);
  app.use('/api', adminRouter);
  app.use('/api', backupRouter);
  app.use('/api', resourcesRouter);

  app.use('/api', (req, res) => res.status(404).json({ error: `Unknown API route ${req.method} ${req.originalUrl}` }));

  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.type('text/plain').send('API is running. Build the client with `npm run build`.');
    });
  }

  app.use((err, req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error('[api]', err);
    res.status(status).json({
      error: err.expose === false ? 'Server error' : err.message ?? 'Server error',
      ...(err.details ? { details: err.details } : {}),
    });
  });

  return app;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  const app = await createApp();
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`School ERP listening on http://0.0.0.0:${port} (driver: ${driverName})`);
    startMailerLoop();
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
