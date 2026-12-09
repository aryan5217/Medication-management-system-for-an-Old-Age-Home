import './loadEnv.js';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { closeDatabase, db, initDatabase } from './db.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import residentRoutes from './routes/residents.js';
import prescriptionRoutes from './routes/prescriptions.js';
import scheduleRoutes from './routes/schedules.js';
import administrationRoutes from './routes/administrations.js';
import inventoryRoutes from './routes/inventory.js';
import notificationRoutes from './routes/notifications.js';
import reportRoutes from './routes/reports.js';
import staffRoutes from './routes/staff.js';
import settingsRoutes from './routes/settings.js';
import publicRoutes from './routes/public.js';
import uploadRoutes, { uploadsDir } from './routes/uploads.js';
import familyRoutes from './routes/family.js';
import doctorReportsRoutes from './routes/doctorReports.js';
import mealSchedulesRoutes from './routes/mealSchedules.js';
import escalationRoutes from './routes/escalations.js';
import residentAuthRoutes from './routes/residentAuth.js';
import residentPortalRoutes from './routes/residentPortal.js';
import { startEscalationScheduler, stopEscalationScheduler } from './services/escalationService.js';

initDatabase();
startEscalationScheduler();

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const HOST = process.env.HOST?.trim() || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';
app.set('trust proxy', 1);

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const renderExternalOrigin = process.env.RENDER_EXTERNAL_URL?.trim();

const devDefaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
];

const allowedOrigins = new Set(
  configuredOrigins.length > 0
    ? configuredOrigins
    : isProd
    ? renderExternalOrigin
      ? [renderExternalOrigin]
      : []
    : devDefaultOrigins
);

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"
  );
  if (isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '6mb' }));
app.use('/uploads', express.static(uploadsDir));
app.use('/uploads', (_req, res) => {
  res.status(404).json({ error: 'Uploaded file not found.' });
});

app.get('/api/health', (_req, res) => {
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    if (row?.ok !== 1) {
      res.status(503).json({ status: 'error', service: 'MEDICARE API', database: 'unavailable' });
      return;
    }
    res.json({ status: 'ok', service: 'MEDICARE API', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', service: 'MEDICARE API', database: 'unavailable' });
  }
});

app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/residents', residentRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/administrations', administrationRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/family', familyRoutes);
app.use('/api/doctor-reports', doctorReportsRoutes);
app.use('/api/meal-schedules', mealSchedulesRoutes);
app.use('/api/escalations', escalationRoutes);
app.use('/api/resident-auth', residentAuthRoutes);
app.use('/api/resident-portal', residentPortalRoutes);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built client static bundle in production if present
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
const clientIndexHtml = path.join(clientDist, 'index.html');
if (fs.existsSync(clientIndexHtml)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(clientIndexHtml);
  });
} else if (isProd) {
  console.warn('[startup] Built client bundle not found at client/dist/index.html; run "npm run build" before starting in production.');
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  }
});

const server = app.listen(PORT, HOST, () => {
  console.log(`MEDICARE server running on http://${HOST}:${PORT}`);
});

let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] Received ${signal}; stopping scheduler and closing server...`);
  stopEscalationScheduler();

  const forceTimer = setTimeout(() => {
    console.error('[shutdown] Timed out waiting for HTTP connections; closing database and exiting.');
    closeDatabase();
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(() => {
    closeDatabase();
    clearTimeout(forceTimer);
    console.log('[shutdown] HTTP server and SQLite database closed cleanly.');
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
