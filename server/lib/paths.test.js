import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
import { assertSafeName, joinSafe } from './paths.js';

test('assertSafeName accepts plain ids', () => {
  assert.equal(assertSafeName('video_clip_123', 'id'), 'video_clip_123');
});

test('assertSafeName rejects path traversal', () => {
  assert.throws(() => assertSafeName('../etc/passwd', 'id'), /Invalid id/);
  assert.throws(() => assertSafeName('foo/bar', 'id'), /Invalid id/);
  assert.throws(() => assertSafeName('foo\\bar', 'id'), /Invalid id/);
  assert.throws(() => assertSafeName('', 'id'), /Invalid id/);
});

test('joinSafe keeps results inside the base directory', () => {
  const dir = path.join(os.tmpdir(), 'double-think-safe');
  assert.equal(joinSafe(dir, 'hello.wav', 'file'), path.resolve(dir, 'hello.wav'));
  assert.equal(joinSafe(dir, '../escape.wav', 'file'), path.resolve(dir, 'escape.wav'));
});
