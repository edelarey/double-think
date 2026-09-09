import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { reverseInterleavedSamples, buildWavHeader, parseWavHeader, writePcmWav, applyEdgeFades } from './wav.js';

test('reverseInterleavedSamples reverses stereo frames, not individual bytes', () => {
  const pcm = Buffer.alloc(8);
  pcm.writeInt16LE(1, 0);
  pcm.writeInt16LE(2, 2);
  pcm.writeInt16LE(3, 4);
  pcm.writeInt16LE(4, 6);
  const reversed = reverseInterleavedSamples(pcm, 2, 2);
  assert.equal(reversed.readInt16LE(0), 3);
  assert.equal(reversed.readInt16LE(2), 4);
  assert.equal(reversed.readInt16LE(4), 1);
  assert.equal(reversed.readInt16LE(6), 2);
});

test('reverseInterleavedSamples rejects misaligned buffers', () => {
  assert.throws(() => reverseInterleavedSamples(Buffer.alloc(3), 2, 1), /not a whole number/);
});

test('WAV header round-trips PCM metadata', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dt-wav-'));
  const file = path.join(dir, 'tone.wav');
  const pcm = Buffer.alloc(8);
  pcm.writeInt16LE(100, 0);
  pcm.writeInt16LE(-100, 2);
  pcm.writeInt16LE(200, 4);
  pcm.writeInt16LE(-200, 6);
  await writePcmWav(file, pcm, { numChannels: 1, sampleRate: 44100, bitsPerSample: 16 });

  const fh = await fs.open(file, 'r');
  try {
    const header = await parseWavHeader(fh);
    assert.equal(header.audioFormat, 1);
    assert.equal(header.numChannels, 1);
    assert.equal(header.sampleRate, 44100);
    assert.equal(header.bitsPerSample, 16);
    assert.equal(header.dataSize, 8);
    assert.equal(header.dataOffset, 44);
  } finally {
    await fh.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('applyEdgeFades leaves length unchanged and quiets the edges', () => {
  const pcm = Buffer.alloc(20);
  for (let i = 0; i < 10; i++) pcm.writeInt16LE(10000, i * 2);
  const faded = applyEdgeFades(pcm, 2, 1, 2);
  assert.equal(faded.length, pcm.length);
  assert.ok(Math.abs(faded.readInt16LE(0)) < 10000);
  assert.ok(Math.abs(faded.readInt16LE(18)) < 10000);
  assert.equal(faded.readInt16LE(8), 10000);
});

test('buildWavHeader sizes the RIFF chunk correctly', () => {
  const header = buildWavHeader({ numChannels: 2, sampleRate: 48000, bitsPerSample: 16, dataSize: 1000 });
  assert.equal(header.toString('ascii', 0, 4), 'RIFF');
  assert.equal(header.readUInt32LE(4), 1036);
  assert.equal(header.readUInt16LE(22), 2);
  assert.equal(header.readUInt32LE(24), 48000);
  assert.equal(header.readUInt32LE(40), 1000);
});
