import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './server/index.ts';
import type { AdminEnv } from './server/lib/auth.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const LOCAL_DEV_SECRET = process.env.JWT_SECRET || 'cbcpoint-local-dev-secret';

function buildEnv(): AdminEnv {
  return {
    ENVIRONMENT: process.env.ENVIRONMENT,
    FIRESTORE_PROJECT_ID: process.env.FIRESTORE_PROJECT_ID ?? '',
    FIRESTORE_DATABASE_ID: process.env.FIRESTORE_DATABASE_ID ?? 'cbcpoint',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? process.env.FIRESTORE_CLIENT_EMAIL,
    FIRESTORE_TOKEN_URI: process.env.FIRESTORE_TOKEN_URI,
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
    JWT_SECRET: LOCAL_DEV_SECRET,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET ?? LOCAL_DEV_SECRET,
    PLATFORM_ADMIN_TOKEN: process.env.PLATFORM_ADMIN_TOKEN,
    DOMAINS_API_BASE_URL: process.env.DOMAINS_API_BASE_URL,
    CORE_API_BASE_URL: process.env.CORE_API_BASE_URL,
  };
}

async function readRawBody(req: express.Request): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function forwardWorkerResponse(res: express.Response, webRes: Response): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'transfer-encoding') {
      res.setHeader(key, value);
    }
  });
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.send(buf);
}

async function startServer() {
  const app = express();

  // Core backend `/v1/*` routes (proxies to CORE_API_BASE_URL if configured, else handles local login)
  app.use('/v1', async (req, res) => {
    const env = buildEnv();
    const rawBody = await readRawBody(req);

    if (env.CORE_API_BASE_URL) {
      try {
        const target = `${env.CORE_API_BASE_URL.replace(/\/+$/, '')}${req.originalUrl}`;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string' && k.toLowerCase() !== 'host') headers.set(k, v);
        }
        const upstream = await fetch(target, {
          method: req.method,
          headers,
          body: rawBody ? new Uint8Array(rawBody) : undefined,
        });
        await forwardWorkerResponse(res, upstream);
        return;
      } catch (err) {
        res.status(502).json({
          success: false,
          message: err instanceof Error ? err.message : 'Core API unreachable',
          error: { code: 'UPSTREAM_ERROR', details: [] },
        });
        return;
      }
    }

    // No CORE_API_BASE_URL is configured, so there is no real core backend to
    // authenticate against. Fail closed instead of minting a demo session.
    res.status(503).json({
      success: false,
      message: 'Core API is not configured for local admin runs (set CORE_API_BASE_URL)',
      error: { code: 'UPSTREAM_NOT_CONFIGURED', details: [] },
    });
    return;
  });

  // Admin worker `/api/*` routes
  app.use('/api', async (req, res) => {
    const env = buildEnv();
    const rawBody = await readRawBody(req);
    const fullUrl = `http://${req.headers.host || 'localhost'}${req.originalUrl}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }
    const webReq = new Request(fullUrl, {
      method: req.method,
      headers,
      body: rawBody ? new Uint8Array(rawBody) : undefined,
    });
    const webRes = await worker.fetch(webReq, env);
    await forwardWorkerResponse(res, webRes);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CBCPoint Admin server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
