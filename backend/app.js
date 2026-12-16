import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';

import authRoutes from './routes/authRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import workerRoutes from './routes/workerRoutes.js';
import penaltyRoutes from './routes/penaltyRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import { UPLOADS_DIR } from './middleware/uploadMiddleware.js';
import { notFoundHandler, errorHandler } from './middleware/errorMiddleware.js';
import { getDatabaseInfo } from './config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.resolve(ROOT_DIR, 'frontend');
const GENERATED_ASSETS_DIR = path.resolve(ROOT_DIR, 'src', 'assets', 'images');

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    [
      process.env.CORS_ORIGIN,
      process.env.APP_URL,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]
      .filter(Boolean)
      .flatMap((v) => v.split(',').map((s) => s.trim()))
      .filter(Boolean)
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin)) return callback(null, true);
        try {
          const parsed = new URL(origin);
          if (parsed.hostname.endsWith('.run.app') || parsed.hostname === 'localhost') {
            return callback(null, true);
          }
        } catch {
          return callback(null, false);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'JanSetu API',
      timestampUtc: new Date().toISOString(),
      database: getDatabaseInfo(),
    });
  });

  // REST API routes
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/workers', workerRoutes);
  app.use('/api/penalties', penaltyRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Confined upload file serving with strict path traversal protection
  app.get('/uploads/:filename', (req, res, next) => {
    try {
      const safeName = path.basename(String(req.params.filename || ''));
      if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
        return res.status(400).json({ success: false, message: 'Invalid file name.' });
      }
      const resolved = path.resolve(UPLOADS_DIR, safeName);
      if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      if (!fs.existsSync(resolved)) {
        return res.status(404).json({ success: false, message: 'Uploaded image not found.' });
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(resolved);
    } catch (err) {
      next(err);
    }
  });

  // Serve bundled Chart.js UMD from local node_modules (zero external CDN failures)
  app.get('/vendor/chart.umd.min.js', (_req, res) => {
    const candidates = [
      path.resolve(ROOT_DIR, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js'),
      path.resolve(ROOT_DIR, 'node_modules', 'chart.js', 'dist', 'chart.umd.js'),
      path.resolve(__dirname, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js'),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(file);
      }
    }
    return res.status(404).send('// Chart.js bundle not found');
  });

  // Serve generated editorial images
  if (fs.existsSync(GENERATED_ASSETS_DIR)) {
    app.use('/src/assets/images', express.static(GENERATED_ASSETS_DIR, { maxAge: '1d' }));
    app.use('/assets/images', express.static(GENERATED_ASSETS_DIR, { maxAge: '1d' }));
  }

  // Serve vanilla HTML5/CSS3/JS frontend
  if (fs.existsSync(FRONTEND_DIR)) {
    app.use(express.static(FRONTEND_DIR));

    const htmlPages = [
      ['/', 'index.html'],
      ['/login', 'login.html'],
      ['/register', 'register.html'],
      ['/citizen-dashboard', 'citizen-dashboard.html'],
      ['/admin-dashboard', 'admin-dashboard.html'],
      ['/worker-dashboard', 'worker-dashboard.html'],
    ];

    for (const [routePath, fileName] of htmlPages) {
      app.get(routePath, (_req, res) => {
        res.sendFile(path.join(FRONTEND_DIR, fileName));
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
