import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import ffmpegStatic from 'ffmpeg-static';

export function getFfmpegPath() {
  return ffmpegStatic || 'ffmpeg';
}

/**
 * atempo only accepts 0.5–2.0, so chain filters for other speeds.
 */
export function atempoFilter(speed) {
  const filters = [];
  let s = Number(speed);
  if (!Number.isFinite(s) || s <= 0) s = 1;
  while (s > 2.0 + 1e-9) {
    filters.push('atempo=2.0');
    s /= 2.0;
  }
  while (s < 0.5 - 1e-9) {
    filters.push('atempo=0.5');
    s /= 0.5;
  }
  const rounded = Math.round(s * 1e6) / 1e6;
  filters.push(`atempo=${rounded}`);
  return filters.join(',');
}

export function parseDurationFromStderr(text) {
  const match = String(text).match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export function progressRatioFromFields(fields, durationSec) {
  if (!durationSec || durationSec <= 0) return null;
  const us = fields.out_time_us ?? fields.out_time_ms;
  if (us != null && us !== 'N/A') {
    const seconds = Number(us) / (fields.out_time_us != null ? 1e6 : 1e3);
    if (Number.isFinite(seconds)) return Math.max(0, Math.min(1, seconds / durationSec));
  }
  if (fields.out_time && fields.out_time !== 'N/A') {
    const parts = String(fields.out_time).split(':');
    if (parts.length === 3) {
      const seconds = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
      if (Number.isFinite(seconds)) return Math.max(0, Math.min(1, seconds / durationSec));
    }
  }
  return null;
}

function parseProgressBlock(block) {
  const fields = {};
  for (const line of block.split('\n')) {
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    fields[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return fields;
}

export function runFfmpeg(args, { onProgress, durationHint } = {}) {
  const bin = getFfmpegPath();
  const finalArgs = ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...args];

  return new Promise((resolve, reject) => {
    const child = spawn(bin, finalArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    let duration = durationHint || 0;
    let stdoutBuf = '';

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (!duration) {
        const parsed = parseDurationFromStderr(stderr);
        if (parsed) duration = parsed;
      }
    });

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      let idx;
      while ((idx = stdoutBuf.indexOf('progress=')) !== -1) {
        const nl = stdoutBuf.indexOf('\n', idx);
        if (nl === -1) break;
        const block = stdoutBuf.slice(0, nl + 1);
        stdoutBuf = stdoutBuf.slice(nl + 1);
        const fields = parseProgressBlock(block);
        if (onProgress) {
          const ratio = progressRatioFromFields(fields, duration);
          onProgress({
            ratio,
            done: fields.progress === 'end',
            duration,
          });
        }
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start ffmpeg: ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        if (onProgress) onProgress({ ratio: 1, done: true, duration });
        resolve({ stderr, duration });
        return;
      }
      const tail = stderr.trim().slice(-2000) || `ffmpeg exited with code ${code}`;
      reject(new Error(tail));
    });
  });
}

export async function probeDuration(inputPath) {
  const bin = getFfmpegPath();
  const stderr = await new Promise((resolve, reject) => {
    const child = spawn(bin, ['-hide_banner', '-i', inputPath], { stdio: ['ignore', 'ignore', 'pipe'] });
    let out = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', reject);
    child.on('close', () => resolve(out));
  });
  return parseDurationFromStderr(stderr);
}

/**
 * Inspect a file with ffmpeg -i and report which stream types it has.
 * Never throws for unreadable input; returns hasAudio/hasVideo false instead.
 */
export async function probeMedia(inputPath) {
  const bin = getFfmpegPath();
  const stderr = await new Promise((resolve) => {
    const child = spawn(bin, ['-hide_banner', '-i', inputPath], { stdio: ['ignore', 'ignore', 'pipe'] });
    let out = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(out));
  });
  const readable = /Input #0,/.test(stderr);
  return {
    readable,
    hasAudio: readable && /Stream #.*: Audio:/.test(stderr),
    hasVideo: readable && /Stream #.*: Video:/.test(stderr) && !/\(attached pic\)/.test(stderr),
    duration: parseDurationFromStderr(stderr),
  };
}

export function extractWav(input, output, onProgress) {
  return runFfmpeg(
    ['-i', input, '-vn', '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '1', output],
    { onProgress }
  );
}

export function muxVideoAudio(videoPath, audioPath, output, onProgress) {
  return runFfmpeg(
    [
      '-i', videoPath,
      '-i', audioPath,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-shortest',
      output,
    ],
    { onProgress }
  );
}

export function cutClip(input, output, start, duration, extraArgs = [], onProgress) {
  return runFfmpeg(
    ['-i', input, '-ss', String(start), '-t', String(duration), ...extraArgs, output],
    { onProgress }
  );
}

export function speedVideo(input, output, speed, { withAudio = true } = {}, onProgress) {
  const args = ['-i', input];
  if (Math.abs(speed - 1) > 0.01) {
    args.push('-filter:v', `setpts=${1 / speed}*PTS`);
    if (withAudio) args.push('-filter:a', atempoFilter(speed));
  }
  if (withAudio) {
    args.push('-c:v', 'libx264', '-c:a', 'aac', '-preset', 'fast', output);
  } else {
    args.push('-an', '-c:v', 'libx264', '-preset', 'fast', output);
  }
  return runFfmpeg(args, { onProgress });
}

export function speedAudio(input, output, speed, onProgress) {
  return runFfmpeg(
    ['-i', input, '-af', atempoFilter(speed), '-c:a', 'pcm_s16le', output],
    { onProgress }
  );
}

export async function concatAudio(inputs, output, onProgress) {
  const n = inputs.length;
  const args = [];
  for (const input of inputs) args.push('-i', input);
  const labels = inputs.map((_, i) => `[${i}:a]`).join('');
  args.push(
    '-filter_complex',
    `${labels}concat=n=${n}:v=0:a=1[out]`,
    '-map',
    '[out]',
    '-c:a',
    'pcm_s16le',
    output
  );
  return runFfmpeg(args, { onProgress });
}

export async function concatVideos(inputs, output, onProgress) {
  const listPath = `${output}.concat.txt`;
  const body = inputs.map((p) => `file '${String(p).replace(/'/g, "'\\''")}'`).join('\n');
  await fs.writeFile(listPath, body);
  try {
    await runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', output], { onProgress });
  } finally {
    await fs.unlink(listPath).catch(() => {});
  }
}
