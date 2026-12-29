import express from 'express';

const WARNING_OUTCOMES = ['rate_limited', 'blocked', 'error'];

const isWebAddress = (url) => ['http:', 'https:'].includes(URL.parse(url)?.protocol);

const getHost = (url) => URL.parse(url)?.host ?? null;

const getSeverity = (status, outcome) => {
  if (status === 500) return 'ERROR';
  return WARNING_OUTCOMES.includes(outcome) ? 'WARNING' : 'INFO';
};

const writeJsonLine = (entry) => console.log(JSON.stringify(entry));

const createApp = ({ extractAbstract, writeLog = writeJsonLine }) => {
  const app = express();

  app.use(express.json());

  app.get('/metadata', async (req, res) => {
    const startTime = performance.now();
    const url = typeof req.query.url === 'string' ? req.query.url : null;

    const logRequest = ({ status, message, outcome = null, source = null, finalUrl = null }) => writeLog({
      severity: getSeverity(status, outcome),
      message,
      host: getHost(url),
      finalHost: getHost(finalUrl),
      source,
      outcome,
      status,
      durationMs: Math.round(performance.now() - startTime),
    });

    const rejectUrl = (message) => {
      logRequest({ status: 400, message });
      return res.status(400).json({
        name: 'ValidationError',
        message,
        status: 400
      });
    };

    if (!url) return rejectUrl('URL is required');
    if (!isWebAddress(url)) return rejectUrl('URL must be an http or https address');

    let result;
    try {
      result = await extractAbstract(url, false);
    } catch (error) {
      logRequest({ status: 500, message: 'Extraction crashed', outcome: 'error' });
      throw error;
    }

    const { abstract, pdf, error, source, retryAfter, finalUrl } = result;
    const outcome = error ? 'error' : result.outcome;
    const respond = (status, body) => {
      logRequest({ status, message: `Extraction finished: ${outcome ?? 'unknown'}`, outcome, source, finalUrl });
      return res.status(status).json(body);
    };

    if (outcome === 'error') {
      return respond(400, {
        name: 'ExtractionError',
        message: error,
        status: 400,
        outcome,
        source
      });
    }

    if (outcome === 'rate_limited') {
      const isWaitKnown = Number.isFinite(retryAfter);
      if (isWaitKnown) res.set('Retry-After', String(retryAfter));
      return respond(503, {
        name: 'RateLimitError',
        message: 'The page is limiting requests, try again later',
        status: 503,
        outcome,
        source,
        retryAfter: isWaitKnown ? retryAfter : null
      });
    }

    return respond(200, { abstract, pdf, outcome, source });
  });

  return app;
};

export {
  createApp
};
