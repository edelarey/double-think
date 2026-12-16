import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.join(__dirname, '../..');

export const outputDir = path.join(rootDir, 'outputs');
export const snippetsDir = path.join(outputDir, 'snippets');
export const reversedDir = path.join(outputDir, 'reversed');
export const videosDir = path.join(outputDir, 'videos');
export const audioExtractDir = path.join(outputDir, 'audio');
export const uploadsDir = path.join(rootDir, 'uploads');
export const distDir = path.join(rootDir, 'dist');

export function assertSafeName(name, label = 'name') {
  const value = String(name ?? '');
  if (!value || value.includes('\0') || value.includes('..') || /[\\/]/.test(value)) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return value;
}

export function joinSafe(dir, name, label = 'path') {
  const safe = assertSafeName(path.basename(String(name)), label);
  const resolved = path.resolve(dir, safe);
  const root = path.resolve(dir);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return resolved;
}

export function videoAnalysisPath(analysisId) {
  return joinSafe(videosDir, `${assertSafeName(analysisId, 'analysisId')}.json`, 'analysisId');
}

export function audioAnalysisPath(analysisId) {
  return joinSafe(reversedDir, `analysis_${assertSafeName(analysisId, 'analysisId')}.json`, 'analysisId');
}

export function unlinkQuiet(filePath) {
  if (!filePath) return Promise.resolve();
  return fs.unlink(filePath).catch(() => {});
}

export async function ensureDirs() {
  await Promise.all([
    fs.mkdir(outputDir, { recursive: true }),
    fs.mkdir(snippetsDir, { recursive: true }),
    fs.mkdir(reversedDir, { recursive: true }),
    fs.mkdir(videosDir, { recursive: true }),
    fs.mkdir(audioExtractDir, { recursive: true }),
    fs.mkdir(uploadsDir, { recursive: true }),
  ]);
}

/**
 * Convert an absolute path inside the project to a project-relative path
 * (forward slashes) so analysis JSON and API responses don't expose the
 * server's absolute filesystem layout. Paths outside the project are reduced
 * to their basename.
 */
export function toStoredPath(absPath) {
  if (!absPath) return absPath;
  const rel = path.relative(rootDir, absPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return path.basename(absPath);
  return rel.split(path.sep).join('/');
}

/**
 * Resolve a path stored in analysis JSON. Accepts the older absolute form and
 * the project-relative form written by toStoredPath.
 */
export function resolveStoredPath(stored) {
  if (!stored) return stored;
  return path.isAbsolute(stored) ? stored : path.resolve(rootDir, stored);
}
