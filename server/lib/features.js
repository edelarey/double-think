import { promises as fs } from 'fs';
import Meyda from 'meyda';
import { parseWavHeader } from './wav.js';

/**
 * Stream PCM frames from a WAV file and extract Meyda features without
 * holding the whole signal in memory.
 */
export async function extractAudioFeatures(wavPath, {
  hopSize = 256,
  bufferSize = 512,
  maxSpectrogramFrames = 300,
} = {}) {
  const fh = await fs.open(wavPath, 'r');
  try {
    const header = await parseWavHeader(fh);
    const { sampleRate, blockAlign, dataOffset, dataSize } = header;
    const totalFrames = Math.floor(dataSize / blockAlign);

    const mfccFeatures = [];
    const energyValues = [];
    const chromaValues = [];
    const spectrogramData = [];

    const frameBytes = bufferSize * blockAlign;
    const buf = Buffer.allocUnsafe(frameBytes);
    const signal = new Float32Array(bufferSize);

    for (let i = 0; i + bufferSize <= totalFrames; i += hopSize) {
      const { bytesRead } = await fh.read(buf, 0, frameBytes, dataOffset + i * blockAlign);
      if (bytesRead < frameBytes) break;

      for (let s = 0; s < bufferSize; s++) {
        signal[s] = buf.readInt16LE(s * blockAlign) / 32768;
      }

      try {
        const features = Meyda.extract(['mfcc', 'energy', 'chroma', 'amplitudeSpectrum'], signal, {
          sampleRate,
          bufferSize,
        });
        if (!features?.amplitudeSpectrum) continue;
        mfccFeatures.push(features.mfcc);
        energyValues.push(features.energy);
        chromaValues.push(features.chroma);
        if (spectrogramData.length < maxSpectrogramFrames) {
          spectrogramData.push(
            Array.from(features.amplitudeSpectrum.slice(0, 128)).map((val) => Math.min(1, val / 10))
          );
        }
      } catch (err) {
        console.error('Error extracting features for frame:', err);
      }
    }

    const formantValues = chromaValues[0]?.slice(0, 5) || [];
    const formantShifts = [];
    for (let i = 1; i < chromaValues.length; i++) {
      formantShifts.push(Math.abs(chromaValues[i][0] - chromaValues[i - 1][0]));
    }

    const maxEnergy = energyValues.length ? Math.max(...energyValues) : 1;
    const maxFormantShift = formantShifts.length ? Math.max(...formantShifts) : 1;
    const normalizedEnergyValues = energyValues.map((v) => v / (maxEnergy || 1));
    const normalizedFormantShifts = formantShifts.map((v) => v / (maxFormantShift || 1));

    return {
      sampleRate,
      hopSize,
      bufferSize,
      duration: totalFrames / sampleRate,
      mfccFeatures,
      formantValues,
      spectrogramData,
      normalizedEnergyValues,
      normalizedFormantShifts,
    };
  } finally {
    await fh.close();
  }
}

export function detectMergedSegments(normalizedEnergyValues, normalizedFormantShifts, hopSize, sampleRate, energyThreshold, formantShiftThreshold) {
  const detectedSegments = [];
  const frameDuration = hopSize / sampleRate;

  for (let i = 0; i < normalizedEnergyValues.length; i++) {
    if (
      normalizedEnergyValues[i] > energyThreshold &&
      i < normalizedFormantShifts.length &&
      normalizedFormantShifts[i] > formantShiftThreshold
    ) {
      detectedSegments.push({
        start: i * frameDuration,
        end: i * frameDuration + frameDuration,
        annotation: '',
      });
    }
  }

  const mergedSegments = [];
  let current = null;
  for (const segment of detectedSegments) {
    if (!current) {
      current = { ...segment };
    } else if (segment.start - current.end < frameDuration * 2) {
      current.end = segment.end;
    } else {
      mergedSegments.push(current);
      current = { ...segment };
    }
  }
  if (current) mergedSegments.push(current);
  return mergedSegments;
}
