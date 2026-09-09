import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { ensureDirs, distDir, outputDir, uploadsDir } from './lib/paths.js';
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
app.use('/outputs', express.static(outputDir));
app.use('/uploads', express.static(uploadsDir));

await ensureDirs();

app.use('/api', jobsRouter);
app.use('/api', audioRouter);
app.use('/api', videosRouter);
app.use('/api', markersRouter);
app.use('/api', videoSnippetsRouter);

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
  });
}

export { app, port };
