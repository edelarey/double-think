import { Router } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { processAudio } from '../processAudio.js';
import { extractAudioFeatures, detectMergedSegments } from '../lib/features.js';
import { extractWav, cutClip } from '../lib/ffmpeg.js';
import { emitJob } from '../lib/jobs.js';
import { limitConcurrent, reserveSlot } from '../lib/concurrency.js';
import { assertMediaUpload } from '../lib/upload.js';
import { publicMessage } from '../lib/errors.js';
import { upload } from '../lib/upload.js';
import {
  reversedDir,
  snippetsDir,
  outputDir,
  audioAnalysisPath,
  joinSafe,
  unlinkQuiet,
  toStoredPath,
  resolveStoredPath,
} from '../lib/paths.js';

export const audioRouter = Router();

function jobFrom(req) {
  return req.body?.jobId || req.query?.jobId;
}

audioRouter.post('/analyze', reserveSlot, upload.single('audio'), limitConcurrent(1, async (req, res) => {
  const created = [];
  const jobId = jobFrom(req);
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }
    const inputPath = req.file.path;
    created.push(inputPath);
    await assertMediaUpload(req.file);
    const timestamp = Date.now();
    const analysisId = timestamp;
    const maxChunkDuration = parseFloat(req.body.maxChunkDuration) || 2.0;
    const reversalMode = req.body.reversalMode === 'full' ? 'full' : 'chunk';
    const extractedFileName = `extracted_${timestamp}.wav`;
    const reversedFileName = `reversed_${timestamp}.wav`;
    const extractedPath = path.join(reversedDir, extractedFileName);
    const reversedPath = path.join(reversedDir, reversedFileName);

    if (jobId) emitJob(jobId, { status: 'running', stage: 'convert', progress: 0.05, message: 'Converting to WAV...' });
    await extractWav(inputPath, extractedPath, ({ ratio }) => {
      if (jobId) emitJob(jobId, { progress: 0.05 + 0.25 * (ratio || 0), stage: 'convert', message: 'Converting to WAV...' });
    });
    created.push(extractedPath);

    if (jobId) {
      emitJob(jobId, {
        stage: 'reverse',
        progress: 0.3,
        message: reversalMode === 'full'
          ? 'Reversing the entire file...'
          : `Reversing in ${maxChunkDuration}s chunks...`,
      });
    }
    const processedSegments = await processAudio(
      extractedPath,
      reversedPath,
      maxChunkDuration,
      ({ ratio }) => {
        if (jobId) emitJob(jobId, { progress: 0.3 + 0.4 * (ratio || 0), stage: 'reverse' });
      },
      { mode: reversalMode }
    );
    created.push(reversedPath);

    if (jobId) emitJob(jobId, { stage: 'features', progress: 0.75, message: 'Extracting features...' });
    const features = await extractAudioFeatures(reversedPath);

    const analysisPath = audioAnalysisPath(analysisId);
    const analysisData = {
      mfcc: features.mfccFeatures,
      pitch: [],
      formants: features.formantValues,
      spectrogram: features.spectrogramData,
      detectedSegments: [],
      snippets: [],
      originalAudioPath: toStoredPath(extractedPath),
      reversedAudioUrl: `/outputs/reversed/${reversedFileName}`,
      originalAudioUrl: `/outputs/reversed/${extractedFileName}`,
      duration: features.duration,
      reversalMode,
      maxChunkDuration,
      processedSegments,
      normalizedEnergyValues: features.normalizedEnergyValues,
      normalizedFormantShifts: features.normalizedFormantShifts,
      hopSize: features.hopSize,
      sampleRate: features.sampleRate,
    };
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    created.push(analysisPath);

    await unlinkQuiet(inputPath);

    if (jobId) emitJob(jobId, { status: 'done', stage: 'done', progress: 1, message: 'Done' });
    res.json({
      analysisId,
      reversedAudioUrl: `/outputs/reversed/${reversedFileName}`,
      originalAudioUrl: `/outputs/reversed/${extractedFileName}`,
      extractedAudioUrl: `/outputs/reversed/${extractedFileName}`,
      analysisFile: `/outputs/reversed/${path.basename(analysisPath)}`,
      mfccSummary: features.mfccFeatures.slice(0, 5),
      pitchSummary: [],
      formantSummary: features.formantValues,
      spectrogramData: features.spectrogramData,
      detectedSegments: [],
      duration: features.duration,
      sampleRate: features.sampleRate,
      reversalMode,
      maxChunkDuration,
      processedSegments,
    });
  } catch (error) {
    console.error('Error:', error);
    await Promise.all(created.map(unlinkQuiet));
    const msg = publicMessage(error.message);
    if (jobId) emitJob(jobId, { status: 'error', error: msg, message: msg });
    res.status(error.status || 500).json({ error: 'Processing failed: ' + msg });
  }
}));

audioRouter.post('/redetect', async (req, res) => {
  try {
    const { analysisId, energyThreshold, formantShiftThreshold } = req.body;
    const analysisPath = audioAnalysisPath(analysisId);
    const analysisData = JSON.parse(await fs.readFile(analysisPath));
    const { normalizedEnergyValues, normalizedFormantShifts, hopSize, sampleRate } = analysisData;
    if (!normalizedEnergyValues || !normalizedFormantShifts) {
      throw new Error('Missing energy or formant data in analysis file');
    }
    const mergedSegments = detectMergedSegments(
      normalizedEnergyValues,
      normalizedFormantShifts,
      hopSize,
      sampleRate,
      energyThreshold,
      formantShiftThreshold
    );
    analysisData.detectedSegments = mergedSegments;
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json({
      detectedSegments: mergedSegments,
      reversedAudioUrl: analysisData.reversedAudioUrl,
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(error.status || 500).json({ error: 'Failed to re-detect segments: ' + publicMessage(error.message) });
  }
});

audioRouter.post('/extract-segment', upload.none(), async (req, res) => {
  try {
    const { audioUrl, start, end, analysisId, playbackSpeed } = req.body;
    const audioPath = joinSafe(reversedDir, path.basename(audioUrl), 'audioUrl');
    const analysisPath = audioAnalysisPath(analysisId);
    const analysisData = JSON.parse(await fs.readFile(analysisPath));
    const originalAudioPath = resolveStoredPath(analysisData.originalAudioPath);

    try {
      await fs.access(audioPath);
      await fs.access(originalAudioPath);
    } catch {
      return res.status(404).json({ error: 'Audio file not found' });
    }

    const duration = parseFloat(end) - parseFloat(start);
    const snippetFileName = `snippet_${Date.now()}.wav`;
    const snippetPath = path.join(snippetsDir, snippetFileName);
    const forwardSnippetFileName = `forward_snippet_${Date.now()}.wav`;
    const forwardSnippetPath = path.join(snippetsDir, forwardSnippetFileName);

    await cutClip(audioPath, snippetPath, start, duration, ['-c:a', 'pcm_s16le']);
    await cutClip(originalAudioPath, forwardSnippetPath, start, duration, ['-c:a', 'pcm_s16le']);

    const snippet = {
      file: snippetFileName,
      forwardFile: forwardSnippetFileName,
      url: `/outputs/snippets/${snippetFileName}`,
      forwardUrl: `/outputs/snippets/${forwardSnippetFileName}`,
      start: parseFloat(start),
      end: parseFloat(end),
      annotation: req.body.annotation || '',
      playbackSpeed: parseFloat(playbackSpeed) || 1,
    };

    analysisData.snippets = analysisData.snippets || [];
    analysisData.snippets.push({
      file: snippetFileName,
      forwardFile: forwardSnippetFileName,
      start: snippet.start,
      end: snippet.end,
      annotation: snippet.annotation,
      playbackSpeed: snippet.playbackSpeed,
    });
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));

    if (req.body.annotation) {
      const annotationPath = path.join(snippetsDir, `${path.parse(snippetFileName).name}.json`);
      await fs.writeFile(annotationPath, JSON.stringify({ annotation: req.body.annotation }, null, 2));
    }

    res.json(snippet);
  } catch (error) {
    console.error('Error:', error);
    res.status(error.status || 500).json({ error: 'Failed to extract segment' });
  }
});

audioRouter.post('/save-annotation', async (req, res) => {
  try {
    const { analysisId, segmentIndex, annotation, isSnippet } = req.body;
    const analysisPath = audioAnalysisPath(analysisId);
    const analysisData = JSON.parse(await fs.readFile(analysisPath));
    if (isSnippet) {
      analysisData.snippets[segmentIndex].annotation = annotation;
    } else {
      analysisData.detectedSegments[segmentIndex].annotation = annotation;
    }
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json({ success: true });
  } catch (error) {
    console.error('Error:', error);
    res.status(error.status || 500).json({ error: 'Failed to save annotation' });
  }
});

audioRouter.get('/snippets', async (_req, res) => {
  try {
    const files = await fs.readdir(reversedDir);
    const analysisFiles = files.filter((file) => file.startsWith('analysis_') && file.endsWith('.json'));
    const snippets = [];

    for (const analysisFile of analysisFiles) {
      const analysisPath = path.join(reversedDir, analysisFile);
      let analysisData;
      try {
        analysisData = JSON.parse(await fs.readFile(analysisPath));
      } catch {
        continue;
      }
      if (!Array.isArray(analysisData.snippets)) continue;
      for (const snippet of analysisData.snippets) {
        try {
          await fs.access(path.join(snippetsDir, snippet.file));
          await fs.access(path.join(snippetsDir, snippet.forwardFile));
          snippets.push({
            url: `/outputs/snippets/${snippet.file}`,
            forwardUrl: `/outputs/snippets/${snippet.forwardFile}`,
            file: snippet.file,
            forwardFile: snippet.forwardFile,
            start: snippet.start,
            end: snippet.end,
            annotation: snippet.annotation || '',
            playbackSpeed: snippet.playbackSpeed || 1,
            analysisId: analysisFile.match(/analysis_(\d+)\.json/)[1],
          });
        } catch {
          console.warn(`Snippet ${snippet.file} or forward snippet ${snippet.forwardFile} not found`);
        }
      }
    }

    res.json(snippets);
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: 'Failed to list snippets' });
  }
});

audioRouter.delete('/snippets', async (req, res) => {
  try {
    const { analysisId, file, forwardFile, start, end } = req.body;
    if (!analysisId || !file || !forwardFile || typeof start === 'undefined' || typeof end === 'undefined') {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const analysisPath = audioAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Analysis file not found' });
    }
    if (!Array.isArray(analysisData.snippets)) {
      return res.status(404).json({ error: 'No snippets found in analysis file' });
    }
    const snippetIndex = analysisData.snippets.findIndex(
      (s) =>
        s.file === file &&
        s.forwardFile === forwardFile &&
        parseFloat(s.start) === parseFloat(start) &&
        parseFloat(s.end) === parseFloat(end)
    );
    if (snippetIndex === -1) {
      return res.status(404).json({ error: 'Snippet not found' });
    }
    analysisData.snippets.splice(snippetIndex, 1);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    await unlinkQuiet(joinSafe(snippetsDir, file, 'file'));
    await unlinkQuiet(joinSafe(snippetsDir, forwardFile, 'forwardFile'));
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting snippet:', error);
    res.status(error.status || 500).json({ error: 'Failed to delete snippet' });
  }
});

audioRouter.get('/outputs/reversed', async (_req, res) => {
  try {
    const files = await fs.readdir(reversedDir);
    const audioFiles = files
      .filter((file) => /\.(wav|mp3|ogg|aac|flac|m4a)$/i.test(file))
      .map((file) => ({
        file,
        url: `/outputs/reversed/${file}`,
      }));
    res.json(audioFiles);
  } catch (error) {
    console.error('Error listing reversed outputs:', error);
    res.status(500).json({ error: 'Failed to list reversed outputs', details: publicMessage(error.message) });
  }
});

audioRouter.delete('/outputs/reversed', async (req, res) => {
  try {
    const { file } = req.body;
    if (!file) {
      return res.status(400).json({ error: 'Missing file name' });
    }
    const filePath = joinSafe(reversedDir, file, 'file');

    let originalFileDeleted = false;
    let originalFileName = '';
    try {
      const match = file.match(/^(?:reversed|extracted)_(\d+)\./);
      if (match) {
        const analysisPath = audioAnalysisPath(match[1]);
        const analysisData = JSON.parse(await fs.readFile(analysisPath));
        if (analysisData.originalAudioPath) {
          const originalPath = resolveStoredPath(analysisData.originalAudioPath);
          originalFileName = path.basename(originalPath);
          if (originalPath !== filePath) {
            await unlinkQuiet(originalPath);
            originalFileDeleted = true;
          }
        }
        // Drop the companion file of the pair and the analysis JSON, so a
        // deleted output doesn't leave orphaned files behind.
        const companion = file.startsWith('reversed_')
          ? path.join(reversedDir, 'extracted_' + match[1] + '.wav')
          : path.join(reversedDir, 'reversed_' + match[1] + '.wav');
        if (companion !== filePath) await unlinkQuiet(companion);
        await unlinkQuiet(analysisPath);
      }
    } catch {
      // ignore companion-file cleanup
    }

    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({ error: 'File not found' });
    }
    await fs.unlink(filePath);
    res.json({
      success: true,
      message: `File ${file} deleted successfully.`,
      originalFileDeleted,
      originalFileName,
    });
  } catch (error) {
    console.error('Error deleting reversed output:', error);
    res.status(error.status || 500).json({ error: 'Failed to delete reversed output', details: publicMessage(error.message) });
  }
});

audioRouter.get('/check-audio/:filename', async (req, res) => {
  try {
    const filePath = joinSafe(outputDir, req.params.filename, 'filename');
    try {
      const stats = await fs.stat(filePath);
      res.json({
        exists: true,
        size: stats.size,
        created: stats.birthtime,
      });
    } catch (err) {
      res.json({ exists: false, error: err.code === 'ENOENT' ? 'File not found' : publicMessage(err.message) });
    }
  } catch (error) {
    console.error('Error checking audio:', error);
    res.status(error.status || 500).json({ error: 'Failed to check audio file' });
  }
});
