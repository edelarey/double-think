import { promises as fs } from 'fs';
import { parseWavHeader, reverseInterleavedSamples, buildWavHeader } from './lib/wav.js';

/**
 * Reverse audio in uniform chunks so the timeline still plays forward.
 * Streams PCM so a long file never has to sit fully in memory.
 *
 * @param {string} inputPath
 * @param {string} outputPath
 * @param {number} maxChunkDuration
 * @param {(info: { ratio: number, stage: string }) => void} [onProgress]
 * @returns {Promise<Array<{start: number, end: number}>>}
 */
export async function processAudio(inputPath, outputPath, maxChunkDuration = 2.0, onProgress) {
  const input = await fs.open(inputPath, 'r');
  try {
    const header = await parseWavHeader(input);
    const { sampleRate, numChannels, bitsPerSample, blockAlign, dataOffset, dataSize, bytesPerSample } = header;
    const totalFrames = Math.floor(dataSize / blockAlign);
    const durationSec = Math.max(0.1, Number(maxChunkDuration) || 2.0);
    const chunkFrames = Math.max(1, Math.floor(durationSec * sampleRate));
    const outDataSize = totalFrames * blockAlign;

    console.log(
      `Processing audio: ${sampleRate}Hz, ${numChannels} ch, ${totalFrames} frames, chunk=${durationSec}s`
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
        const reversed = reverseInterleavedSamples(slice, bytesPerSample, numChannels);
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
