import { promises as fs } from 'fs';

function readFourCC(buf, offset) {
  return buf.toString('ascii', offset, offset + 4);
}

/**
 * Reverse interleaved PCM frames in place-copy. Frame size is
 * bytesPerSample * numChannels (one sample from every channel).
 */
export function reverseInterleavedSamples(buffer, bytesPerSample, numChannels) {
  const frameSize = bytesPerSample * numChannels;
  if (frameSize <= 0 || buffer.length % frameSize !== 0) {
    throw new Error('PCM buffer length is not a whole number of frames');
  }
  const frames = buffer.length / frameSize;
  const out = Buffer.allocUnsafe(buffer.length);
  for (let i = 0; i < frames; i++) {
    const src = (frames - 1 - i) * frameSize;
    buffer.copy(out, i * frameSize, src, src + frameSize);
  }
  return out;
}

/**
 * Equal-gain crossfade of two same-length PCM buffers (s16 or s8).
 * Frame 0 is all `a`, last frame is all `b`.
 */
export function scaleFrame(buf, frameIndex, bytesPerSample, numChannels, gain) {
  const frameSize = bytesPerSample * numChannels;
  const base = frameIndex * frameSize;
  for (let c = 0; c < numChannels; c++) {
    const off = base + c * bytesPerSample;
    if (bytesPerSample === 2) {
      buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(buf.readInt16LE(off) * gain))), off);
    } else {
      buf[off] = Math.max(0, Math.min(255, Math.round(buf[off] * gain)));
    }
  }
}

/**
 * Fade the first and last `fadeFrames` of a reversed chunk so hard
 * concatenations do not click. Length is unchanged.
 */
export function applyEdgeFades(buffer, bytesPerSample, numChannels, fadeFrames) {
  const frameSize = bytesPerSample * numChannels;
  const frames = buffer.length / frameSize;
  const fade = Math.min(Math.max(0, fadeFrames), Math.floor(frames / 2));
  if (fade <= 0) return buffer;
  const out = Buffer.from(buffer);
  for (let i = 0; i < fade; i++) {
    const gainIn = (i + 1) / (fade + 1);
    const gainOut = (fade - i) / (fade + 1);
    scaleFrame(out, i, bytesPerSample, numChannels, gainIn);
    scaleFrame(out, frames - fade + i, bytesPerSample, numChannels, gainOut);
  }
  return out;
}

export function buildWavHeader({ numChannels, sampleRate, bitsPerSample, dataSize }) {
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return header;
}

export async function parseWavHeader(fh) {
  const preamble = Buffer.alloc(12);
  const { bytesRead } = await fh.read(preamble, 0, 12, 0);
  if (bytesRead < 12 || readFourCC(preamble, 0) !== 'RIFF' || readFourCC(preamble, 8) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file');
  }

  let offset = 12;
  let fmt = null;
  let dataOffset = null;
  let dataSize = null;
  const stat = await fh.stat();

  while (offset + 8 <= stat.size) {
    const chunkHead = Buffer.alloc(8);
    await fh.read(chunkHead, 0, 8, offset);
    const id = readFourCC(chunkHead, 0);
    const size = chunkHead.readUInt32LE(4);
    const dataStart = offset + 8;

    if (id === 'fmt ') {
      const fmtBuf = Buffer.alloc(size);
      await fh.read(fmtBuf, 0, size, dataStart);
      fmt = {
        audioFormat: fmtBuf.readUInt16LE(0),
        numChannels: fmtBuf.readUInt16LE(2),
        sampleRate: fmtBuf.readUInt32LE(4),
        byteRate: fmtBuf.readUInt32LE(8),
        blockAlign: fmtBuf.readUInt16LE(12),
        bitsPerSample: fmtBuf.readUInt16LE(14),
      };
    } else if (id === 'data') {
      dataOffset = dataStart;
      dataSize = size;
      break;
    }

    offset = dataStart + size + (size % 2);
  }

  if (!fmt || dataOffset == null) {
    throw new Error('WAVE file is missing fmt or data chunk');
  }
  if (fmt.audioFormat !== 1) {
    throw new Error(`Unsupported WAV format ${fmt.audioFormat} (need PCM). Convert with FFmpeg first.`);
  }
  if (fmt.bitsPerSample !== 16 && fmt.bitsPerSample !== 8) {
    throw new Error(`Unsupported bits per sample: ${fmt.bitsPerSample}`);
  }

  return {
    ...fmt,
    dataOffset,
    dataSize,
    bytesPerSample: fmt.bitsPerSample / 8,
  };
}

export async function writePcmWav(outputPath, pcm, { numChannels, sampleRate, bitsPerSample }) {
  const header = buildWavHeader({
    numChannels,
    sampleRate,
    bitsPerSample,
    dataSize: pcm.length,
  });
  const fh = await fs.open(outputPath, 'w');
  try {
    await fh.write(header);
    await fh.write(pcm);
  } finally {
    await fh.close();
  }
}
