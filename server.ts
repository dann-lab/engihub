import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
// @ts-ignore - shared ESM handler for Netlify and local Express
import { handleAiAction } from './netlify/functions/ai.mjs';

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

app.use(express.json({ limit: '14mb' }));

// Local Express bridge matching Netlify /api/ai/:action routes identically
app.post('/api/ai/:action', async (req, res) => {
  try {
    const action = req.params.action;
    const authHeader = req.headers.authorization || '';
    const outcome = await handleAiAction(action, req.body, authHeader);

    if (outcome.stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-RateLimit-Remaining-Daily', String(outcome.remainingDaily ?? ''));
      res.flushHeaders?.();

      try {
        for await (const chunk of outcome.stream) {
          if (chunk.text) {
            res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
          }
        }
        res.write(`data: ${JSON.stringify({ done: true, remainingDaily: outcome.remainingDaily })}\n\n`);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Stream interrupted.';
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      } finally {
        res.end();
      }
      return;
    }

    res.status(outcome.status).json(outcome.json);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI service error. Please try again.';
    res.status(500).json({ error: message });
  }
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
