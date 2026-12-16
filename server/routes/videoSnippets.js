import { Router } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import {
  cutClip,
  speedVideo,
  speedAudio,
  concatAudio,
  concatVideos,
  muxVideoAudio,
} from '../lib/ffmpeg.js';
import { emitJob } from '../lib/jobs.js';
import { limitConcurrent, reserveSlot } from '../lib/concurrency.js';
import { publicMessage } from '../lib/errors.js';
import {
  videosDir,
  snippetsDir,
  videoAnalysisPath,
  joinSafe,
  unlinkQuiet,
  resolveStoredPath,
} from '../lib/paths.js';

export const videoSnippetsRouter = Router();

videoSnippetsRouter.post('/extract-video-snippet', async (req, res) => {
  try {
    const {
      analysisId, start, end, playbackSpeed, annotation, name, includeVideo, forwardStart, forwardEnd,
      forwardText, reverseText, category, checkpoints,
    } = req.body;
    if (!analysisId || start === undefined || end === undefined) {
      return res.status(400).json({ error: 'Missing required fields: analysisId, start, end' });
    }

    const analysisPath = videoAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }

    const maxChunkDuration = analysisData.maxChunkDuration || 2.0;
    const timestamp = Date.now();
    const startTimeResult = parseFloat(start);
    const endTimeResult = parseFloat(end);
    const duration = endTimeResult - startTimeResult;
    const fStart = forwardStart !== undefined ? parseFloat(forwardStart) : startTimeResult;
    const fEnd = forwardEnd !== undefined ? parseFloat(forwardEnd) : endTimeResult;
    const fDuration = fEnd - fStart;

    let snippet;
    if (includeVideo) {
      const reversedVideoSnippetFileName = `video_clip_reversed_${timestamp}.mp4`;
      const forwardVideoSnippetFileName = `video_clip_forward_${timestamp}.mp4`;
      const reversedVideoSnippetPath = path.join(snippetsDir, reversedVideoSnippetFileName);
      const forwardVideoSnippetPath = path.join(snippetsDir, forwardVideoSnippetFileName);

      await cutClip(
        resolveStoredPath(analysisData.reversedVideoPath),
        reversedVideoSnippetPath,
        startTimeResult,
        duration,
        ['-c:v', 'libx264', '-c:a', 'aac', '-preset', 'fast']
      );
      await cutClip(
        resolveStoredPath(analysisData.originalVideoPath),
        forwardVideoSnippetPath,
        fStart,
        fDuration,
        ['-c:v', 'libx264', '-c:a', 'aac', '-preset', 'fast']
      );

      snippet = {
        id: `snippet_${timestamp}`,
        name: name || '',
        type: 'video',
        file: reversedVideoSnippetFileName,
        forwardFile: forwardVideoSnippetFileName,
        url: `/outputs/snippets/${reversedVideoSnippetFileName}`,
        forwardUrl: `/outputs/snippets/${forwardVideoSnippetFileName}`,
        start: startTimeResult,
        end: endTimeResult,
        forwardStart: fStart,
        forwardEnd: fEnd,
        duration,
        forwardDuration: fDuration,
        playbackSpeed: parseFloat(playbackSpeed) || 1,
        annotation: annotation || '',
        forwardText: forwardText || '',
        reverseText: reverseText || '',
        category: category || 'unclassified',
        checkpoints: Array.isArray(checkpoints) ? checkpoints : [],
        maxChunkDuration,
        createdAt: new Date().toISOString(),
      };
    } else {
      const snippetFileName = `video_snippet_${timestamp}.wav`;
      const forwardSnippetFileName = `video_snippet_forward_${timestamp}.wav`;
      const snippetPath = path.join(snippetsDir, snippetFileName);
      const forwardSnippetPath = path.join(snippetsDir, forwardSnippetFileName);

      await cutClip(
        resolveStoredPath(analysisData.reversedAudioPath),
        snippetPath,
        startTimeResult,
        duration,
        ['-c:a', 'pcm_s16le']
      );
      await cutClip(
        resolveStoredPath(analysisData.extractedAudioPath),
        forwardSnippetPath,
        fStart,
        fDuration,
        ['-c:a', 'pcm_s16le']
      );

      snippet = {
        id: `snippet_${timestamp}`,
        name: name || '',
        type: 'audio',
        file: snippetFileName,
        forwardFile: forwardSnippetFileName,
        url: `/outputs/snippets/${snippetFileName}`,
        forwardUrl: `/outputs/snippets/${forwardSnippetFileName}`,
        start: startTimeResult,
        end: endTimeResult,
        forwardStart: fStart,
        forwardEnd: fEnd,
        duration,
        forwardDuration: fDuration,
        playbackSpeed: parseFloat(playbackSpeed) || 1,
        annotation: annotation || '',
        forwardText: forwardText || '',
        reverseText: reverseText || '',
        category: category || 'unclassified',
        checkpoints: Array.isArray(checkpoints) ? checkpoints : [],
        maxChunkDuration,
        createdAt: new Date().toISOString(),
      };
    }

    analysisData.snippets = analysisData.snippets || [];
    analysisData.snippets.push(snippet);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json(snippet);
  } catch (error) {
    console.error('Error extracting video snippet:', error);
    res.status(error.status || 500).json({ error: 'Failed to extract snippet: ' + publicMessage(error.message) });
  }
});

videoSnippetsRouter.put('/video-snippets/:snippetId', async (req, res) => {
  try {
    const { snippetId } = req.params;
    const { analysisId, annotation, name, forwardText, reverseText, category, checkpoints } = req.body;
    if (!analysisId) {
      return res.status(400).json({ error: 'Missing analysisId' });
    }
    const analysisPath = videoAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }
    const snippetIndex = analysisData.snippets?.findIndex((s) => s.id === snippetId);
    if (snippetIndex === -1 || snippetIndex === undefined) {
      return res.status(404).json({ error: 'Snippet not found' });
    }
    if (name !== undefined) analysisData.snippets[snippetIndex].name = name;
    if (annotation !== undefined) analysisData.snippets[snippetIndex].annotation = annotation;
    if (forwardText !== undefined) analysisData.snippets[snippetIndex].forwardText = forwardText;
    if (reverseText !== undefined) analysisData.snippets[snippetIndex].reverseText = reverseText;
    if (category !== undefined) analysisData.snippets[snippetIndex].category = category;
    if (checkpoints !== undefined) analysisData.snippets[snippetIndex].checkpoints = checkpoints;
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json(analysisData.snippets[snippetIndex]);
  } catch (error) {
    console.error('Error updating snippet:', error);
    res.status(error.status || 500).json({ error: 'Failed to update snippet: ' + publicMessage(error.message) });
  }
});

videoSnippetsRouter.delete('/video-snippets/:snippetId', async (req, res) => {
  try {
    const { snippetId } = req.params;
    const { analysisId } = req.body;
    if (!analysisId) {
      return res.status(400).json({ error: 'Missing analysisId' });
    }
    const analysisPath = videoAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }
    const snippetIndex = analysisData.snippets?.findIndex((s) => s.id === snippetId);
    if (snippetIndex === -1 || snippetIndex === undefined) {
      return res.status(404).json({ error: 'Snippet not found' });
    }
    const snippet = analysisData.snippets[snippetIndex];
    if (snippet.file) await unlinkQuiet(path.join(snippetsDir, snippet.file));
    if (snippet.forwardFile) await unlinkQuiet(path.join(snippetsDir, snippet.forwardFile));
    analysisData.snippets.splice(snippetIndex, 1);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting snippet:', error);
    res.status(error.status || 500).json({ error: 'Failed to delete snippet: ' + publicMessage(error.message) });
  }
});

videoSnippetsRouter.get('/video-snippets', async (_req, res) => {
  try {
    const files = await fs.readdir(videosDir);
    const analysisFiles = files.filter((file) => file.startsWith('video_') && file.endsWith('.json'));
    const allSnippets = [];

    for (const analysisFile of analysisFiles) {
      try {
        const analysisData = JSON.parse(await fs.readFile(path.join(videosDir, analysisFile)));
        if (!Array.isArray(analysisData.snippets)) continue;
        for (const snippet of analysisData.snippets) {
          try {
            await fs.access(path.join(snippetsDir, snippet.file));
            await fs.access(path.join(snippetsDir, snippet.forwardFile));
            allSnippets.push({
              ...snippet,
              analysisId: analysisData.analysisId,
              videoOriginalUrl: analysisData.originalVideoUrl,
              videoDuration: analysisData.duration,
            });
          } catch {
            console.warn(`Snippet files not found for ${snippet.id}`);
          }
        }
      } catch {
        console.warn(`Failed to read analysis file: ${analysisFile}`);
      }
    }

    allSnippets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(allSnippets);
  } catch (error) {
    console.error('Error listing video snippets:', error);
    res.status(500).json({ error: 'Failed to list video snippets: ' + publicMessage(error.message) });
  }
});

videoSnippetsRouter.post('/stitch-snippet', reserveSlot, limitConcurrent(1, async (req, res) => {
  const temps = [];
  const jobId = req.body?.jobId;
  try {
    const { snippetId, analysisId, reversedSpeed, forwardSpeed, exportType } = req.body;
    if (!snippetId || !analysisId) {
      return res.status(400).json({ error: 'Missing required fields: snippetId, analysisId' });
    }

    const analysisPath = videoAnalysisPath(analysisId);
    let analysisData;
    try {
      analysisData = JSON.parse(await fs.readFile(analysisPath));
    } catch {
      return res.status(404).json({ error: 'Video analysis not found' });
    }

    const snippet = analysisData.snippets?.find((s) => s.id === snippetId);
    if (!snippet) {
      return res.status(404).json({ error: 'Snippet not found' });
    }

    const reversedFilePath = joinSafe(snippetsDir, snippet.file, 'file');
    const forwardFilePath = joinSafe(snippetsDir, snippet.forwardFile, 'forwardFile');
    try {
      await fs.access(reversedFilePath);
      await fs.access(forwardFilePath);
    } catch {
      return res.status(404).json({ error: 'Snippet files not found' });
    }

    const isVideoSnippet = snippet.type === 'video';
    const timestamp = Date.now();
    const revSpeed = parseFloat(reversedSpeed) || 1;
    const fwdSpeed = parseFloat(forwardSpeed) || 1;
    const report = (progress, message, stage = 'export') => {
      if (jobId) emitJob(jobId, { status: 'running', stage, progress, message });
    };

    report(0.05, 'Starting export...');

    if (exportType === 'complete_package') {
      const outputFilename = isVideoSnippet
        ? `complete_package_video_${timestamp}.mp4`
        : `complete_package_audio_${timestamp}.wav`;
      const outputPath = path.join(snippetsDir, outputFilename);
      temps.push(outputPath);

      if (isVideoSnippet) {
        const tempForwardVideo = path.join(snippetsDir, `temp_pkg_fwd_vid_${timestamp}.mp4`);
        const tempRevVideo1x = path.join(snippetsDir, `temp_pkg_rev_vid1x_${timestamp}.mp4`);
        const tempRevVideo75x = path.join(snippetsDir, `temp_pkg_rev_vid75x_${timestamp}.mp4`);
        const tempRevVideo50x = path.join(snippetsDir, `temp_pkg_rev_vid50x_${timestamp}.mp4`);
        temps.push(tempForwardVideo, tempRevVideo1x, tempRevVideo75x, tempRevVideo50x);

        report(0.15, 'Encoding package parts...');
        await Promise.all([
          speedVideo(forwardFilePath, tempForwardVideo, fwdSpeed),
          speedVideo(reversedFilePath, tempRevVideo1x, 1.0),
          speedVideo(reversedFilePath, tempRevVideo75x, 0.75),
          speedVideo(reversedFilePath, tempRevVideo50x, 0.5),
        ]);
        report(0.8, 'Concatenating package...');
        await concatVideos([tempForwardVideo, tempRevVideo1x, tempRevVideo75x, tempRevVideo50x], outputPath);
      } else {
        const tempForwardAudio = path.join(snippetsDir, `temp_pkg_fwd_aud_${timestamp}.wav`);
        const tempRevAudio1x = path.join(snippetsDir, `temp_pkg_rev_aud1x_${timestamp}.wav`);
        const tempRevAudio75x = path.join(snippetsDir, `temp_pkg_rev_aud75x_${timestamp}.wav`);
        const tempRevAudio50x = path.join(snippetsDir, `temp_pkg_rev_aud50x_${timestamp}.wav`);
        temps.push(tempForwardAudio, tempRevAudio1x, tempRevAudio75x, tempRevAudio50x);

        report(0.15, 'Encoding package parts...');
        await Promise.all([
          speedAudio(forwardFilePath, tempForwardAudio, fwdSpeed),
          speedAudio(reversedFilePath, tempRevAudio1x, 1.0),
          speedAudio(reversedFilePath, tempRevAudio75x, 0.75),
          speedAudio(reversedFilePath, tempRevAudio50x, 0.5),
        ]);
        report(0.8, 'Concatenating package...');
        await concatAudio([tempForwardAudio, tempRevAudio1x, tempRevAudio75x, tempRevAudio50x], outputPath);
      }

      report(1, 'Done', 'done');
      if (jobId) emitJob(jobId, { status: 'done', progress: 1, message: 'Done' });
      return res.download(outputPath, outputFilename, async (err) => {
        if (err) console.error('Error sending complete package:', err);
        await Promise.all(temps.map(unlinkQuiet));
      });
    }

    if (exportType === 'video') {
      if (!isVideoSnippet) {
        return res.status(400).json({ error: 'Video export requires a video snippet. This is an audio-only snippet.' });
      }

      const outputFilename = `stitched_video_${timestamp}.mp4`;
      const outputPath = path.join(snippetsDir, outputFilename);
      const tempForwardAudio = path.join(snippetsDir, `temp_fwd_audio_${timestamp}.wav`);
      const tempReversedAudio = path.join(snippetsDir, `temp_rev_audio_${timestamp}.wav`);
      const tempStitchedAudio = path.join(snippetsDir, `temp_stitched_audio_${timestamp}.wav`);
      const tempVideo1 = path.join(snippetsDir, `temp_vid1_${timestamp}.mp4`);
      const tempVideo2 = path.join(snippetsDir, `temp_vid2_${timestamp}.mp4`);
      const tempStitchedVideo = path.join(snippetsDir, `temp_stitched_video_${timestamp}.mp4`);
      temps.push(
        outputPath,
        tempForwardAudio,
        tempReversedAudio,
        tempStitchedAudio,
        tempVideo1,
        tempVideo2,
        tempStitchedVideo
      );

      report(0.15, 'Speed-adjusting audio...');
      await Promise.all([
        speedAudio(forwardFilePath, tempForwardAudio, fwdSpeed),
        speedAudio(reversedFilePath, tempReversedAudio, revSpeed),
      ]);
      report(0.4, 'Stitching audio...');
      await concatAudio([tempForwardAudio, tempReversedAudio], tempStitchedAudio);
      report(0.55, 'Encoding video parts...');
      await Promise.all([
        speedVideo(forwardFilePath, tempVideo1, fwdSpeed, { withAudio: false }),
        speedVideo(forwardFilePath, tempVideo2, revSpeed, { withAudio: false }),
      ]);
      report(0.8, 'Concatenating video...');
      await concatVideos([tempVideo1, tempVideo2], tempStitchedVideo);
      report(0.9, 'Muxing audio onto video...');
      await muxVideoAudio(tempStitchedVideo, tempStitchedAudio, outputPath);

      if (jobId) emitJob(jobId, { status: 'done', progress: 1, message: 'Done' });
      return res.download(outputPath, outputFilename, async (err) => {
        if (err) console.error('Error sending stitched video:', err);
        await Promise.all(temps.map(unlinkQuiet));
      });
    }

    const outputFilename = `stitched_audio_${timestamp}.wav`;
    const outputPath = path.join(snippetsDir, outputFilename);
    const tempForward = path.join(snippetsDir, `temp_fwd_${timestamp}.wav`);
    const tempReversed = path.join(snippetsDir, `temp_rev_${timestamp}.wav`);
    temps.push(outputPath, tempForward, tempReversed);

    report(0.2, 'Speed-adjusting audio...');
    await Promise.all([
      speedAudio(forwardFilePath, tempForward, fwdSpeed),
      speedAudio(reversedFilePath, tempReversed, revSpeed),
    ]);
    report(0.75, 'Concatenating audio...');
    await concatAudio([tempForward, tempReversed], outputPath);

    if (jobId) emitJob(jobId, { status: 'done', progress: 1, message: 'Done' });
    res.download(outputPath, outputFilename, async (err) => {
      if (err) console.error('Error sending stitched audio:', err);
      await Promise.all(temps.map(unlinkQuiet));
    });
  } catch (error) {
    console.error('Error stitching snippet:', error);
    await Promise.all(temps.map(unlinkQuiet));
    const msg = publicMessage(error.message);
    if (jobId) emitJob(jobId, { status: 'error', error: msg, message: msg });
    res.status(error.status || 500).json({ error: 'Failed to stitch snippet: ' + msg });
  }
}));
