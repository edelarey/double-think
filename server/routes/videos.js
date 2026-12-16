import { Router } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { processAudio } from '../processAudio.js';
import { extractWav, muxVideoAudio, probeDuration } from '../lib/ffmpeg.js';
import { emitJob } from '../lib/jobs.js';
import { limitConcurrent, reserveSlot } from '../lib/concurrency.js';
import { assertMediaUpload } from '../lib/upload.js';
import { publicMessage } from '../lib/errors.js';
import { upload } from '../lib/upload.js';
import {
  videosDir,
  audioExtractDir,
  snippetsDir,
  videoAnalysisPath,
  unlinkQuiet,
  toStoredPath,
  resolveStoredPath,
} from '../lib/paths.js';

export const videosRouter = Router();

videosRouter.post('/process-video', reserveSlot, upload.single('video'), limitConcurrent(1, async (req, res) => {
  const created = [];
  const jobId = req.body?.jobId;
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No video file uploaded' });
    }
    const inputPath = req.file.path;
    created.push(inputPath);
    await assertMediaUpload(req.file, { requireVideo: true });
    const ext = path.extname(req.file.originalname).toLowerCase() || '.mp4';
    const timestamp = Date.now();
    const videoName = req.body.name || null;

    let analysisIdPrefix = 'video';
    if (videoName) {
      const safeName = videoName.replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_').toLowerCase().substring(0, 30);
      if (safeName) analysisIdPrefix = `video_${safeName}`;
    }

    const analysisId = `${analysisIdPrefix}_${timestamp}`;
    const reversalMode = req.body.reversalMode === 'full' ? 'full' : 'chunk';
    const maxChunkDuration = parseFloat(req.body.maxChunkDuration) || 2.0;

    const originalVideoFileName = `original_${timestamp}${ext}`;
    const reversedVideoFileName = `reversed_${timestamp}${ext}`;
    const extractedAudioFileName = `extracted_${timestamp}.wav`;
    const reversedAudioFileName = `reversed_audio_${timestamp}.wav`;

    const originalVideoPath = path.join(videosDir, originalVideoFileName);
    const reversedVideoPath = path.join(videosDir, reversedVideoFileName);
    const extractedAudioPath = path.join(audioExtractDir, extractedAudioFileName);
    const reversedAudioPath = path.join(audioExtractDir, reversedAudioFileName);

    if (jobId) emitJob(jobId, { status: 'running', stage: 'copy', progress: 0.02, message: 'Storing original video...' });
    await fs.copyFile(inputPath, originalVideoPath);
    created.push(originalVideoPath);

    if (jobId) emitJob(jobId, { stage: 'extract', progress: 0.08, message: 'Extracting audio...' });
    await extractWav(inputPath, extractedAudioPath, ({ ratio }) => {
      if (jobId) emitJob(jobId, { progress: 0.08 + 0.22 * (ratio || 0), stage: 'extract', message: 'Extracting audio...' });
    });
    created.push(extractedAudioPath);

    if (jobId) {
      emitJob(jobId, {
        stage: 'reverse',
        progress: 0.32,
        message: reversalMode === 'full'
          ? 'Reversing the entire audio track...'
          : `Reversing in ${maxChunkDuration}s chunks...`,
      });
    }
    const processedSegments = await processAudio(
      extractedAudioPath,
      reversedAudioPath,
      maxChunkDuration,
      ({ ratio }) => {
        if (jobId) emitJob(jobId, { progress: 0.32 + 0.28 * (ratio || 0), stage: 'reverse' });
      },
      { mode: reversalMode }
    );
    created.push(reversedAudioPath);

    if (jobId) emitJob(jobId, { stage: 'mux', progress: 0.62, message: 'Muxing reversed audio onto video...' });
    await muxVideoAudio(inputPath, reversedAudioPath, reversedVideoPath, ({ ratio }) => {
      if (jobId) emitJob(jobId, { progress: 0.62 + 0.3 * (ratio || 0), stage: 'mux', message: 'Muxing reversed audio onto video...' });
    });
    created.push(reversedVideoPath);

    const duration = await probeDuration(inputPath);

    const analysisPath = videoAnalysisPath(analysisId);
    const analysisData = {
      analysisId,
      name: videoName,
      reversalMode,
      maxChunkDuration,
      originalVideoPath: toStoredPath(originalVideoPath),
      reversedVideoPath: toStoredPath(reversedVideoPath),
      extractedAudioPath: toStoredPath(extractedAudioPath),
      reversedAudioPath: toStoredPath(reversedAudioPath),
      originalVideoUrl: `/outputs/videos/${originalVideoFileName}`,
      reversedVideoUrl: `/outputs/videos/${reversedVideoFileName}`,
      extractedAudioUrl: `/outputs/audio/${extractedAudioFileName}`,
      reversedAudioUrl: `/outputs/audio/${reversedAudioFileName}`,
      duration,
      processedSegments,
      createdAt: new Date().toISOString(),
      markers: [],
      snippets: [],
    };
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    created.push(analysisPath);
    await unlinkQuiet(inputPath);

    const payload = {
      analysisId,
      name: videoName,
      reversalMode,
      maxChunkDuration,
      originalVideoUrl: analysisData.originalVideoUrl,
      reversedVideoUrl: analysisData.reversedVideoUrl,
      extractedAudioUrl: analysisData.extractedAudioUrl,
      reversedAudioUrl: analysisData.reversedAudioUrl,
      duration,
      processedSegments,
    };
    if (jobId) emitJob(jobId, { status: 'done', stage: 'done', progress: 1, message: 'Done' });
    res.json(payload);
  } catch (error) {
    console.error('Video processing error:', error);
    await Promise.all(created.map(unlinkQuiet));
    const msg = publicMessage(error.message);
    if (jobId) emitJob(jobId, { status: 'error', error: msg, message: msg });
    res.status(error.status || 500).json({ error: 'Video processing failed: ' + msg });
  }
}));

videosRouter.get('/videos', async (_req, res) => {
  try {
    const files = await fs.readdir(videosDir);
    const analysisFiles = files.filter((file) => file.startsWith('video_') && file.endsWith('.json'));
    const videos = [];
    for (const analysisFile of analysisFiles) {
      try {
        const analysisData = JSON.parse(await fs.readFile(path.join(videosDir, analysisFile)));
        videos.push({
          analysisId: analysisData.analysisId,
          name: analysisData.name || null,
          originalVideoUrl: analysisData.originalVideoUrl,
          reversedVideoUrl: analysisData.reversedVideoUrl,
          reversedAudioUrl: analysisData.reversedAudioUrl,
          duration: analysisData.duration,
          createdAt: analysisData.createdAt,
          markerCount: analysisData.markers?.length || 0,
          snippetCount: analysisData.snippets?.length || 0,
        });
      } catch {
        console.warn(`Failed to read analysis file: ${analysisFile}`);
      }
    }
    res.json(videos);
  } catch (error) {
    console.error('Error listing videos:', error);
    res.status(500).json({ error: 'Failed to list videos: ' + publicMessage(error.message) });
  }
});

videosRouter.get('/videos/:analysisId', async (req, res) => {
  try {
    const analysisPath = videoAnalysisPath(req.params.analysisId);
    try {
      await fs.access(analysisPath);
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }
    const data = JSON.parse(await fs.readFile(analysisPath));
    // Don't expose server filesystem paths; the client uses the *Url fields.
    for (const key of ['originalVideoPath', 'reversedVideoPath', 'extractedAudioPath', 'reversedAudioPath']) {
      delete data[key];
    }
    res.json(data);
  } catch (error) {
    console.error('Error getting video:', error);
    res.status(error.status || 500).json({ error: 'Failed to get video: ' + publicMessage(error.message) });
  }
});

videosRouter.delete('/videos/:analysisId', async (req, res) => {
  try {
    const { analysisId } = req.params;
    const analysisPath = videoAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }

    const filesToDelete = [
      analysisData.originalVideoPath,
      analysisData.reversedVideoPath,
      analysisData.extractedAudioPath,
      analysisData.reversedAudioPath,
    ].map(resolveStoredPath).concat([analysisPath]);
    if (analysisData.snippets) {
      for (const snippet of analysisData.snippets) {
        if (snippet.file) filesToDelete.push(path.join(snippetsDir, snippet.file));
        if (snippet.forwardFile) filesToDelete.push(path.join(snippetsDir, snippet.forwardFile));
      }
    }
    await Promise.all(filesToDelete.map(unlinkQuiet));
    res.json({ success: true, message: `Deleted video ${analysisId}` });
  } catch (error) {
    console.error('Error deleting video:', error);
    res.status(error.status || 500).json({ error: 'Failed to delete video: ' + publicMessage(error.message) });
  }
});
