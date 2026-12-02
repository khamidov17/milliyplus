import 'dotenv/config'; // must run before any other import that reads process.env at module scope (e.g. src/server/lib/supabase.ts)
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './src/server/app';
import { startTelegramBot } from './src/server/bot/runtime';

// Digital Ocean / local-dev entrypoint: builds the shared API app (see
// src/server/app.ts — also used by api/index.ts on Vercel), then layers on
// the things that only make sense for a persistent process: Vite dev
// middleware or static dist serving, app.listen, and the Telegram
// long-polling bot (which must NOT run inside the Vercel serverless
// function — see api/index.ts).
async function startServer() {
  const app = createApp();
  // Overridable so several instances can run side by side — useful for
  // comparing roles in parallel, since cookies ignore the port and separate
  // sessions need separate hostnames anyway.
  const PORT = Number(process.env.PORT) || 3000;

  // Long-polling is OFF unless explicitly opted into, because production now
  // runs the bot via webhook (POST /api/telegram/webhook, see app.ts).
  // Telegram delivers each update to exactly one consumer: a local server
  // polling the same token silently steals real users' messages, and while a
  // webhook is registered getUpdates errors outright. That is not
  // hypothetical — it took the login flow down once already. To work on the
  // bot locally: deleteWebhook first, then run with TELEGRAM_LONG_POLLING=true.
  if (process.env.TELEGRAM_LONG_POLLING === 'true') {
    startTelegramBot();
  } else {
    console.log('[telegram-bot] long-polling disabled (webhook mode). Set TELEGRAM_LONG_POLLING=true to enable locally.');
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      immutable: true,
      maxAge: '1y',
      setHeaders(res, filePath) {
        // index.html must revalidate so deployments can point browsers at
        // fresh hashed assets; fingerprinted assets remain immutable.
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Let a rolling deployment drain in-flight submissions instead of cutting
  // off a student in the middle of saving an answer.
  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received; draining connections`);
    server.close((error) => {
      if (error) {
        console.error('[server] graceful shutdown failed:', error);
        process.exitCode = 1;
      }
      process.exit();
    });
    setTimeout(() => process.exit(1), 30_000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer();
