import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { ensureDirs, distDir, outputDir, uploadsDir, rootDir, toStoredPath } from './lib/paths.js';
import { jsonErrorHandler } from './lib/errors.js';
import { audioRouter } from './routes/audio.js';
import { videosRouter } from './routes/videos.js';
import { markersRouter } from './routes/markers.js';
import { videoSnippetsRouter } from './routes/videoSnippets.js';
import { jobsRouter } from './routes/jobs.js';

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true,
  allowedHeaders: ['Content-Type'],
}));

app.use(express.static(distDir));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
// Analysis JSON is served statically; rewrite stored paths so older files that
// still hold absolute paths don't expose the server's filesystem layout.
const PATH_KEYS = ['originalAudioPath', 'originalVideoPath', 'reversedVideoPath', 'extractedAudioPath', 'reversedAudioPath'];
app.use('/outputs', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  let rel;
  try {
    rel = decodeURIComponent(req.path);
  } catch {
    return next();
  }
  if (!rel.toLowerCase().endsWith('.json')) return next();
  const filePath = path.resolve(outputDir, '.' + rel);
  if (!filePath.startsWith(outputDir + path.sep)) return next();
  fs.promises.readFile(filePath, 'utf8').then((text) => {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return next();
    }
    if (data && typeof data === 'object') {
      for (const key of PATH_KEYS) {
        if (typeof data[key] === 'string') data[key] = toStoredPath(path.isAbsolute(data[key]) ? data[key] : path.resolve(rootDir, data[key]));
      }
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json(data);
  }).catch(() => next());
});
app.use('/outputs', express.static(outputDir, { setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));
app.use('/uploads', express.static(uploadsDir, { setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));

await ensureDirs();

app.use('/api', jobsRouter);
app.use('/api', audioRouter);
app.use('/api', videosRouter);
app.use('/api', markersRouter);
app.use('/api', videoSnippetsRouter);

// SPA fallback: client routes like /video or /audio-outputs return index.html
// in the production build. Never for the API or stored media, and not for
// missing files with an extension (those stay 404).
const indexHtml = path.join(distDir, 'index.html');
app.get('*', (req, res, next) => {
  if (req.method !== 'GET') return next();
  if (/^\/(api|outputs|uploads)(\/|$)/.test(req.path)) return next();
  if (path.extname(req.path)) return next();
  if (!req.accepts('html')) return next();
  if (!fs.existsSync(indexHtml)) return next();
  res.sendFile(indexHtml);
});

app.use(jsonErrorHandler);

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

function listen() {
  const httpServer = app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
  });

  httpServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Stop the other process, or from this repo run: npm run stop-server`);
      process.exit(1);
    }
    console.error(err);
    process.exit(1);
  });

  let closing = false;
  const close = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`API received ${signal}, closing...`);
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  };

  process.on('SIGINT', () => close('SIGINT'));
  process.on('SIGTERM', () => close('SIGTERM'));
  return httpServer;
}

if (isMain) {
  listen();
}

export { app, port, listen };
