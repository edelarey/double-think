import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { processAudio } from './processAudio.js';
import { parseWavHeader, writePcmWav } from './lib/wav.js';

test('processAudio reverses each chunk in place and streams the result', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dt-proc-'));
  const input = path.join(dir, 'in.wav');
  const output = path.join(dir, 'out.wav');

  // 8 mono int16 samples at 4 Hz so a 1s chunk is 4 samples: [1,2,3,4,5,6,7,8]
  const pcm = Buffer.alloc(16);
  for (let i = 0; i < 8; i++) pcm.writeInt16LE(i + 1, i * 2);
  await writePcmWav(input, pcm, { numChannels: 1, sampleRate: 4, bitsPerSample: 16 });

  const segments = await processAudio(input, output, 1.0, undefined, { fadeSec: 0 });
  assert.deepEqual(segments, [
    { start: 0, end: 1 },
    { start: 1, end: 2 },
  ]);

  const fh = await fs.open(output, 'r');
  try {
    const header = await parseWavHeader(fh);
    const data = Buffer.alloc(header.dataSize);
    await fh.read(data, 0, header.dataSize, header.dataOffset);
    const samples = [];
    for (let i = 0; i < 8; i++) samples.push(data.readInt16LE(i * 2));
    // chunk [1,2,3,4] -> [4,3,2,1], chunk [5,6,7,8] -> [8,7,6,5]
    assert.deepEqual(samples, [4, 3, 2, 1, 8, 7, 6, 5]);
  } finally {
    await fh.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('processAudio full mode reverses the entire file as one block', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dt-full-'));
  const input = path.join(dir, 'in.wav');
  const output = path.join(dir, 'out.wav');
  const pcm = Buffer.alloc(16);
  for (let i = 0; i < 8; i++) pcm.writeInt16LE(i + 1, i * 2);
  await writePcmWav(input, pcm, { numChannels: 1, sampleRate: 4, bitsPerSample: 16 });

  const segments = await processAudio(input, output, 1.0, undefined, { mode: 'full' });
  assert.equal(segments.length, 1);
  assert.equal(segments[0].start, 0);
  assert.equal(segments[0].end, 2);

  const fh = await fs.open(output, 'r');
  try {
    const header = await parseWavHeader(fh);
    const data = Buffer.alloc(header.dataSize);
    await fh.read(data, 0, header.dataSize, header.dataOffset);
    const samples = [];
    for (let i = 0; i < 8; i++) samples.push(data.readInt16LE(i * 2));
    assert.deepEqual(samples, [8, 7, 6, 5, 4, 3, 2, 1]);
  } finally {
    await fh.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
