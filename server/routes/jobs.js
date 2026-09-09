import { Router } from 'express';
import { attachSse, ensureJob } from '../lib/jobs.js';
import { assertSafeName } from '../lib/paths.js';

export const jobsRouter = Router();

jobsRouter.get('/jobs/:jobId/events', (req, res) => {
  try {
    const jobId = assertSafeName(req.params.jobId, 'jobId');
    ensureJob(jobId);
    attachSse(jobId, req, res);
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});
