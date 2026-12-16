// One shared slot for heavy jobs (analyze / process-video / stitch), as the
// README promises: "One heavy job at a time".
let active = 0;

const BUSY = { error: 'Server is busy processing another file. Try again shortly.' };

function hold(res) {
  active += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    active -= 1;
  };
  res.once('finish', release);
  res.once('close', release);
}

/**
 * Middleware placed BEFORE multer, so a busy server rejects the request
 * without first writing the upload to disk.
 */
export function reserveSlot(req, res, next) {
  if (active >= 1) {
    res.status(429).json(BUSY);
    // Drain the incoming body so the client can still read the 429 response.
    req.resume();
    return;
  }
  hold(res);
  res.locals.slotReserved = true;
  next();
}

/**
 * Wraps a heavy handler. If reserveSlot already ran for this request the slot
 * is reused; otherwise the slot is taken here (routes without an upload).
 */
export function limitConcurrent(_max, handler) {
  return async (req, res) => {
    if (!res.locals.slotReserved) {
      if (active >= 1) {
        return res.status(429).json(BUSY);
      }
      hold(res);
      res.locals.slotReserved = true;
    }
    await handler(req, res);
  };
}

export function activeJobs() {
  return active;
}
