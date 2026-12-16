import multer from 'multer';
import path from 'path';
import { uploadsDir, unlinkQuiet } from './paths.js';
import { probeMedia } from './ffmpeg.js';

export const MAX_UPLOAD_BYTES = 1000 * 1024 * 1024;

// Containers FFmpeg can normally decode. The real check is probeMedia() after
// the upload lands, since extensions and browser MIME types can be wrong.
export const ALLOWED_EXTENSIONS = new Set([
  // audio
  '.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.m4a', '.aac', '.wma',
  '.aif', '.aiff', '.weba', '.amr', '.caf',
  // video
  '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.wmv', '.flv', '.mpg',
  '.mpeg', '.3gp', '.3g2', '.ogv', '.ts', '.mts', '.m2ts',
]);

function uploadError(message, status) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

export function isAllowedUpload(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) return true;
  // Some recorders send names without an extension; fall back to the MIME type.
  if (!ext && (mime.startsWith('audio/') || mime.startsWith('video/'))) return true;
  return false;
}

function safeExtension(originalname) {
  const ext = path.extname(originalname || '').toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : '';
}

export const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      cb(null, file.fieldname + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + safeExtension(file.originalname));
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (isAllowedUpload(file)) return cb(null, true);
    cb(uploadError('Unsupported file type. Please upload an audio or video file.', 415));
  },
});

/**
 * Checks that the uploaded file really is media (and has the stream the route
 * needs). Deletes the upload and throws a 415 error if not.
 */
export async function assertMediaUpload(file, { requireVideo = false } = {}) {
  const info = await probeMedia(file.path);
  const ok = info.hasAudio && (!requireVideo || info.hasVideo);
  if (!ok) {
    await unlinkQuiet(file.path);
    const what = requireVideo ? 'a video with an audio track' : 'an audio or video file with an audio track';
    throw uploadError('Unsupported file type. Please upload ' + what + '.', 415);
  }
  return info;
}
