import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initializeDatabase } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';

const PORT = Number(process.env.PORT || 3000);
const FASTAPI_BACKEND_URL = process.env.FASTAPI_BACKEND_URL?.trim();

async function startServer(): Promise<void> {
  initializeDatabase();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Optional proxy to standalone Python FastAPI server when FASTAPI_BACKEND_URL is configured
  if (FASTAPI_BACKEND_URL) {
    app.use('/api/v1', async (req, res) => {
      try {
        const target = `${FASTAPI_BACKEND_URL.replace(/\/+$/, '')}/api/v1${req.url}`;
        const headers: Record<string, string> = {
          'content-type': 'application/json',
        };
        if (req.headers.authorization) {
          headers.authorization = req.headers.authorization;
        }
        const upstream = await fetch(target, {
          method: req.method,
          headers,
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : JSON.stringify(req.body),
        });
        const text = await upstream.text();
        res.status(upstream.status);
        res.setHeader('content-type', upstream.headers.get('content-type') || 'application/json');
        res.send(text);
      } catch (err) {
        res.status(502).json({
          error: 'FastAPI upstream unreachable',
          detail: err instanceof Error ? err.message : 'Upstream error',
        });
      }
    });
  } else {
    app.use('/api/v1', createApiRouter());
  }

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LumenForge LED Manufacturing ERP listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
