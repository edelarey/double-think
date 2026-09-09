import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectMergedSegments } from './features.js';

test('detectMergedSegments merges adjacent energetic frames', () => {
  const energy = [0, 0.5, 0.6, 0, 0, 0, 0.7];
  const shifts = [0, 0.2, 0.2, 0, 0, 0, 0.2];
  const segments = detectMergedSegments(energy, shifts, 256, 256, 0.4, 0.1);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].start, 1);
  assert.equal(segments[0].end, 3);
  assert.equal(segments[1].start, 6);
  assert.equal(segments[1].end, 7);
});
