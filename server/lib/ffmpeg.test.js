import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atempoFilter, parseDurationFromStderr, progressRatioFromFields } from './ffmpeg.js';

test('atempoFilter stays within 0.5–2.0 and chains outside that range', () => {
  assert.equal(atempoFilter(1), 'atempo=1');
  assert.equal(atempoFilter(0.75), 'atempo=0.75');
  assert.equal(atempoFilter(2), 'atempo=2');
  assert.equal(atempoFilter(4), 'atempo=2.0,atempo=2');
  assert.equal(atempoFilter(0.25), 'atempo=0.5,atempo=0.5');
  assert.equal(atempoFilter(0), 'atempo=1');
});

test('parseDurationFromStderr reads ffmpeg Duration lines', () => {
  const stderr = 'Input #0, wav, from foo:\n  Duration: 00:01:23.45, bitrate: 1411 kb/s\n';
  assert.equal(parseDurationFromStderr(stderr), 83.45);
  assert.equal(parseDurationFromStderr('no duration here'), null);
});

test('progressRatioFromFields uses out_time_us against duration', () => {
  assert.equal(progressRatioFromFields({ out_time_us: '5000000' }, 10), 0.5);
  assert.equal(progressRatioFromFields({ out_time: '00:00:02.5' }, 10), 0.25);
  assert.equal(progressRatioFromFields({ out_time_us: 'N/A' }, 10), null);
  assert.equal(progressRatioFromFields({ out_time_us: '1000000' }, 0), null);
});
