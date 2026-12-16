import { rootDir } from './paths.js';

/**
 * Remove absolute server paths from a message before it is sent to the client.
 * Paths inside the project become project-relative; other absolute paths are
 * reduced to their basename. Full details still go to the server log.
 */
export function publicMessage(message) {
  let text = String(message ?? '');
  text = text.split(rootDir + '/').join('');
  text = text.split(rootDir).join('.');
  // Any remaining absolute POSIX path (e.g. /tmp/foo, /home/user/x).
  text = text.replace(/(^|[\s'"(:=])\/(?:[^\s'"/()]+\/)+([^\s'"/()]*)/g, (_m, pre, base) => pre + (base || ''));
  return text.trim();
}

/** Express error handler: always answer with JSON, never an HTML stack trace. */
export function jsonErrorHandler(err, req, res, _next) {
  if (res.headersSent) return;
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Request failed';
  if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    if (err.code === 'LIMIT_FILE_SIZE') message = 'File is too large. The upload limit is 1 GB.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON body.';
  }
  if (status >= 500) console.error('Unhandled error:', err);
  res.status(status).json({ error: publicMessage(message) });
}
