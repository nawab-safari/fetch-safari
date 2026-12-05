import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiApp } from './server/app.js';
import { resolvePort } from './server-config.js';

async function startServer(): Promise<void> {
  const port = resolvePort(process.env.PORT);
  const app = createApiApp();

  if (process.env.NODE_ENV === 'development') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  await new Promise<void>((resolve, reject) => {
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`Server listening on port ${port}`);
      resolve();
    });
    server.once('error', reject);
  });
}

startServer().catch((error: unknown) => {
  console.error('Server failed to start:', error);
  process.exitCode = 1;
});
