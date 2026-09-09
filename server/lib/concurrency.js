export function limitConcurrent(max, handler) {
  let active = 0;
  return async (req, res) => {
    if (active >= max) {
      return res.status(429).json({
        error: 'Server is busy processing another file. Try again shortly.',
      });
    }
    active += 1;
    try {
      await handler(req, res);
    } finally {
      active -= 1;
    }
  };
}
