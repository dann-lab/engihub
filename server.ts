import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { mapAiError } from './src/server/core/ai';
import { handleHealth } from './src/server/core/health';
import { handleTutor } from './src/server/core/tutor';
import { handleNotesExplain } from './src/server/core/notesExplain';
import { handleNotesChat } from './src/server/core/notesChat';
import { handleCbtGenerate } from './src/server/core/cbtGenerate';
import { handleSiwesMatch } from './src/server/core/siwesMatch';
import { handleLogbookHelp } from './src/server/core/logbookHelp';
import { handleHelpNotify } from './src/server/core/helpNotify';
import { CoreResponse, ParsedApiRequest } from './src/server/core/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Match Vercel 4.5 MB limit locally (4.2 MB JSON ceiling)
app.use(express.json({ limit: '4.5mb' }));

// Ensure Express JSON / payload errors always return JSON (never HTML)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const status = (err as { status?: number; type?: string })?.type === 'entity.too.large' ? 413 : 400;
    const message =
      status === 413
        ? 'Request body is too large (max ~4.2 MB). Split large files or upload smaller chunks.'
        : 'Malformed JSON request body.';
    res.status(status).json({ error: message });
    return;
  }
  next(err);
});

function toParsedRequest(req: Request): ParsedApiRequest {
  const headers: Record<string, string> = {};
  Object.entries(req.headers).forEach(([key, val]) => {
    if (typeof val === 'string') headers[key.toLowerCase()] = val;
    else if (Array.isArray(val)) headers[key.toLowerCase()] = val.join(', ');
  });

  const query: Record<string, string> = {};
  Object.entries(req.query).forEach(([key, val]) => {
    if (typeof val === 'string') query[key] = val;
    else if (Array.isArray(val) && typeof val[0] === 'string') query[key] = val[0];
  });

  const body =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};

  return {
    method: req.method,
    headers,
    query,
    body,
    authHeader: req.headers.authorization || '',
  };
}

async function sendCoreOutcome(res: Response, routePath: string, outcome: CoreResponse) {
  if (outcome.headers) {
    Object.entries(outcome.headers).forEach(([k, v]) => res.setHeader(k, v));
  }

  if (outcome.stream) {
    const remainingDaily =
      typeof outcome.json?.remainingDaily === 'number' ? outcome.json.remainingDaily : undefined;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-RateLimit-Remaining-Daily', String(remainingDaily ?? ''));
    res.flushHeaders?.();

    try {
      for await (const chunk of outcome.stream) {
        if (chunk?.text) {
          res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
        }
      }
      res.write(`data: ${JSON.stringify({ done: true, remainingDaily })}\n\n`);
    } catch (err: unknown) {
      console.error(`[NIGINE local stream error ${routePath}]`, err);
      res.write(`data: ${JSON.stringify({ error: 'The AI is busy, try again in a moment.' })}\n\n`);
    } finally {
      res.end();
    }
    return;
  }

  res.status(outcome.status ?? 200).json(outcome.json || {});
}

function mountCorePost(routePath: string, handler: (req: ParsedApiRequest) => Promise<CoreResponse>) {
  app.post(routePath, async (req, res) => {
    try {
      const outcome = await handler(toParsedRequest(req));
      await sendCoreOutcome(res, routePath, outcome);
    } catch (err: unknown) {
      const mapped = mapAiError(err);
      res.status(mapped.status).json(mapped.json);
    }
  });
}

app.get('/api/health', async (req, res) => {
  try {
    const outcome = await handleHealth(toParsedRequest(req));
    await sendCoreOutcome(res, '/api/health', outcome);
  } catch (err: unknown) {
    const mapped = mapAiError(err);
    res.status(mapped.status).json(mapped.json);
  }
});

app.post('/api/health', async (req, res) => {
  try {
    const outcome = await handleHealth(toParsedRequest(req));
    await sendCoreOutcome(res, '/api/health', outcome);
  } catch (err: unknown) {
    const mapped = mapAiError(err);
    res.status(mapped.status).json(mapped.json);
  }
});

mountCorePost('/api/tutor', handleTutor);
mountCorePost('/api/notes-explain', handleNotesExplain);
mountCorePost('/api/notes-chat', handleNotesChat);
mountCorePost('/api/cbt-generate', handleCbtGenerate);
mountCorePost('/api/siwes-match', handleSiwesMatch);
mountCorePost('/api/logbook-help', handleLogbookHelp);
mountCorePost('/api/help-notify', handleHelpNotify);

// Catch unknown /api/* routes with JSON 404 (never fall through to index.html)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function start() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NIGINE server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
