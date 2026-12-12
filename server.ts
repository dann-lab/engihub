import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
// @ts-ignore - shared ESM Netlify Functions
import { buildHealthPayload } from './netlify/functions/health.mjs';
// @ts-ignore
import { executeTutor } from './netlify/functions/tutor.mjs';
// @ts-ignore
import { executeNotesExplain } from './netlify/functions/notes-explain.mjs';
// @ts-ignore
import { executeNotesChat } from './netlify/functions/notes-chat.mjs';
// @ts-ignore
import { executeCbtGenerate } from './netlify/functions/cbt-generate.mjs';
// @ts-ignore
import { executeSiwesMatch } from './netlify/functions/siwes-match.mjs';
// @ts-ignore
import { executeLogbookHelp } from './netlify/functions/logbook-help.mjs';
// @ts-ignore
import { executeHelpNotify } from './netlify/functions/help-notify.mjs';
// @ts-ignore
import { mapAiError } from './netlify/functions/_shared/aiCore.mjs';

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

// Match Netlify Function 6 MB hard limit locally (4.8 MB JSON ceiling)
app.use(express.json({ limit: '5mb' }));

// Ensure Express JSON / payload errors always return JSON (never HTML)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const status = (err as { status?: number; type?: string })?.type === 'entity.too.large' ? 413 : 400;
    const message =
      status === 413
        ? 'Request body is too large. Split large files or upload smaller chunks.'
        : 'Malformed JSON request body.';
    res.status(status).json({ error: message });
    return;
  }
  next(err);
});

type ActionExecutor = (
  body: Record<string, unknown>,
  authHeader: string
) => Promise<{
  status?: number;
  json?: Record<string, unknown>;
  stream?: AsyncIterable<{ text?: string }>;
  remainingDaily?: number;
}>;

function mountFunction(routePath: string, executor: ActionExecutor) {
  app.post(routePath, async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const outcome = await executor(req.body || {}, authHeader);

      if (outcome.stream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-RateLimit-Remaining-Daily', String(outcome.remainingDaily ?? ''));
        res.flushHeaders?.();

        try {
          for await (const chunk of outcome.stream) {
            if (chunk?.text) {
              res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
            }
          }
          res.write(
            `data: ${JSON.stringify({ done: true, remainingDaily: outcome.remainingDaily })}\n\n`
          );
        } catch (err: unknown) {
          console.error(`[NIGINE local stream error ${routePath}]`, err);
          res.write(
            `data: ${JSON.stringify({ error: 'The AI is busy, try again in a moment.' })}\n\n`
          );
        } finally {
          res.end();
        }
        return;
      }

      res.status(outcome.status ?? 200).json(outcome.json || {});
    } catch (err: unknown) {
      const mapped = mapAiError(err);
      res.status(mapped.status).json(mapped.json);
    }
  });
}

// Local dev bridge matching Netlify /api/* routes 1:1
app.get('/api/health', (_req, res) => {
  res.status(200).json(buildHealthPayload());
});
app.post('/api/health', (_req, res) => {
  res.status(200).json(buildHealthPayload());
});

mountFunction('/api/tutor', executeTutor);
mountFunction('/api/notes-explain', executeNotesExplain);
mountFunction('/api/notes-chat', executeNotesChat);
mountFunction('/api/cbt-generate', executeCbtGenerate);
mountFunction('/api/siwes-match', executeSiwesMatch);
mountFunction('/api/logbook-help', executeLogbookHelp);
mountFunction('/api/help-notify', executeHelpNotify);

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
