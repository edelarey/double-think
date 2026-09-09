import { promises as fs } from 'fs';
import { parseWavHeader, reverseInterleavedSamples, buildWavHeader, applyEdgeFades } from './lib/wav.js';

/**
 * Reverse audio so the timeline can still play forward (chunk mode) or as
 * classic full-file backmasking (full mode).
 *
 * Chunk mode applies a short edge fade at each boundary so hard reverses
 * do not click. Full mode reverses the entire file as one block (no fades).
 *
 * @param {string} inputPath
 * @param {string} outputPath
 * @param {number} maxChunkDuration  ignored when mode is 'full'
 * @param {(info: { ratio: number, stage: string }) => void} [onProgress]
 * @param {{ mode?: 'chunk' | 'full', fadeSec?: number }} [options]
 * @returns {Promise<Array<{start: number, end: number}>>}
 */
export async function processAudio(inputPath, outputPath, maxChunkDuration = 2.0, onProgress, options = {}) {
  const mode = options.mode === 'full' ? 'full' : 'chunk';
  const input = await fs.open(inputPath, 'r');
  try {
    const header = await parseWavHeader(input);
    const { sampleRate, numChannels, bitsPerSample, blockAlign, dataOffset, dataSize, bytesPerSample } = header;
    const totalFrames = Math.floor(dataSize / blockAlign);
    const durationSec = Math.max(0.1, Number(maxChunkDuration) || 2.0);
    const chunkFrames = mode === 'full'
      ? totalFrames
      : Math.max(1, Math.floor(durationSec * sampleRate));
    const fadeFrames = mode === 'full'
      ? 0
      : Math.min(
        Math.floor(Math.max(0, Number(options.fadeSec) ?? 0.008) * sampleRate),
        Math.max(0, Math.floor(chunkFrames / 4))
      );
    const outDataSize = totalFrames * blockAlign;

    console.log(
      `Processing audio: ${sampleRate}Hz, ${numChannels} ch, ${totalFrames} frames, mode=${mode}, chunk=${mode === 'full' ? 'all' : `${durationSec}s`}, fade=${fadeFrames} frames`
    );

    const output = await fs.open(outputPath, 'w');
    try {
      await output.write(buildWavHeader({
        numChannels,
        sampleRate,
        bitsPerSample,
        dataSize: outDataSize,
      }));

      const segments = [];
      let frame = 0;
      while (frame < totalFrames) {
        const frames = Math.min(chunkFrames, totalFrames - frame);
        const bytes = frames * blockAlign;
        const buf = Buffer.allocUnsafe(bytes);
        const { bytesRead } = await input.read(buf, 0, bytes, dataOffset + frame * blockAlign);
        const slice = bytesRead === bytes ? buf : buf.subarray(0, bytesRead);
        let reversed = reverseInterleavedSamples(slice, bytesPerSample, numChannels);
        if (fadeFrames > 0) {
          reversed = applyEdgeFades(reversed, bytesPerSample, numChannels, fadeFrames);
        }
        await output.write(reversed);
        segments.push({
          start: frame / sampleRate,
          end: (frame + frames) / sampleRate,
        });
        frame += frames;
        if (onProgress) {
          onProgress({ ratio: frame / totalFrames, stage: 'reverse' });
        }
      }
      return segments;
    } finally {
      await output.close();
    }
  } finally {
    await input.close();
  }
}
