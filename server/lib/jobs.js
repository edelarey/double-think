const jobs = new Map();
const TTL_MS = 30 * 60 * 1000;

function isValidJobId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(id);
}

function publicState(job) {
  return {
    id: job.id,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    message: job.message,
    error: job.error,
  };
}

export function ensureJob(id) {
  const jobId = isValidJobId(id)
    ? id
    : `job_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  let job = jobs.get(jobId);
  if (!job) {
    job = {
      id: jobId,
      status: 'pending',
      stage: '',
      progress: 0,
      message: '',
      error: null,
      listeners: new Set(),
      updatedAt: Date.now(),
    };
    jobs.set(jobId, job);
  }
  return job;
}

export function emitJob(jobId, patch = {}) {
  const job = ensureJob(jobId);
  Object.assign(job, patch, { updatedAt: Date.now() });
  const payload = `data: ${JSON.stringify(publicState(job))}\n\n`;
  for (const res of job.listeners) {
    try {
      res.write(payload);
    } catch {
      job.listeners.delete(res);
    }
  }
  return job;
}

export function attachSse(jobId, req, res) {
  const job = ensureJob(jobId);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write(`data: ${JSON.stringify(publicState(job))}\n\n`);
  job.listeners.add(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);
  req.on('close', () => {
    clearInterval(heartbeat);
    job.listeners.delete(res);
  });
}

export function sweepJobs(now = Date.now()) {
  for (const [id, job] of jobs) {
    if (job.listeners.size === 0 && now - job.updatedAt > TTL_MS) {
      jobs.delete(id);
    }
  }
}

setInterval(() => sweepJobs(), 60_000).unref?.();
