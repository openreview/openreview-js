import assert from 'node:assert/strict';
import { once } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';

const emptyResult = {
  abstract: null,
  pdf: null,
  error: null,
  source: 'scrape',
  retryAfter: null,
  finalUrl: 'https://publisher.org/paper?token=secret',
};

describe('GET /metadata', () => {
  let server;

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  const send = async (options, query = '?url=https%3A%2F%2Fdoi.org%2F10.1000%2F1') => {
    const app = createApp(options);
    app.set('env', 'test');
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return fetch(`http://127.0.0.1:${server.address().port}/metadata${query}`);
  };

  const request = async (extractAbstract, query) => {
    const logs = [];
    const response = await send({ extractAbstract, writeLog: (entry) => logs.push(entry) }, query);
    assert.equal(logs.length, 1);
    const { durationMs, ...log } = logs[0];
    assert.ok(Number.isInteger(durationMs) && durationMs >= 0);
    return { response, log };
  };

  const expectedLog = {
    message: 'Extraction finished: found',
    severity: 'INFO',
    host: 'doi.org',
    finalHost: 'publisher.org',
    source: 'scrape',
    outcome: 'found',
    status: 200,
  };

  it('writes each log entry as one line of JSON', async (t) => {
    const consoleLog = t.mock.method(console, 'log', () => {});
    await send({ extractAbstract: async () => ({ ...emptyResult, outcome: 'not_available' }) });
    const lines = consoleLog.mock.calls.map((call) => call.arguments[0]);
    assert.equal(lines.length, 1);
    assert.doesNotMatch(lines[0], /\n/);
    assert.equal(JSON.parse(lines[0]).outcome, 'not_available');
  });

  it('returns 200 with the abstract and pdf when found', async () => {
    const { response, log } = await request(async () => ({ ...emptyResult, abstract: 'We study.', pdf: 'https://publisher.org/1.pdf', outcome: 'found' }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { abstract: 'We study.', pdf: 'https://publisher.org/1.pdf', outcome: 'found', source: 'scrape' });
    assert.deepEqual(log, expectedLog);
  });

  for (const [outcome, severity] of [['not_available', 'INFO'], ['blocked', 'WARNING']]) {
    it(`returns 200 when ${outcome}`, async () => {
      const { response, log } = await request(async () => ({ ...emptyResult, outcome }));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { abstract: null, pdf: null, outcome, source: 'scrape' });
      assert.deepEqual(log, { ...expectedLog, message: `Extraction finished: ${outcome}`, outcome, severity });
    });
  }

  for (const retryAfter of [7, 0]) {
    it(`returns 503 with Retry-After ${retryAfter} when rate limited`, async () => {
      const { response, log } = await request(async () => ({ ...emptyResult, outcome: 'rate_limited', retryAfter }));
      assert.equal(response.status, 503);
      assert.equal(response.headers.get('retry-after'), String(retryAfter));
      assert.deepEqual(await response.json(), {
        name: 'RateLimitError',
        message: 'The page is limiting requests, try again later',
        status: 503,
        outcome: 'rate_limited',
        source: 'scrape',
        retryAfter,
      });
      assert.deepEqual(log, { ...expectedLog, message: 'Extraction finished: rate_limited', outcome: 'rate_limited', severity: 'WARNING', status: 503 });
    });
  }

  it('omits Retry-After when the wait is unknown', async () => {
    const { response } = await request(async () => ({ ...emptyResult, outcome: 'rate_limited' }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), null);
    assert.equal((await response.json()).retryAfter, null);
  });

  it('returns 400 when the extraction fails', async () => {
    const { response, log } = await request(async () => ({ ...emptyResult, outcome: 'error', error: 'HTTP status code: 500' }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      name: 'ExtractionError',
      message: 'HTTP status code: 500',
      status: 400,
      outcome: 'error',
      source: 'scrape',
    });
    assert.deepEqual(log, { ...expectedLog, message: 'Extraction finished: error', outcome: 'error', severity: 'WARNING', status: 400 });
  });

  it('returns 500 and still logs when the extractor crashes', async () => {
    const { response, log } = await request(async () => { throw new Error('Could not find Chrome'); });
    assert.equal(response.status, 500);
    assert.deepEqual(log, {
      severity: 'ERROR',
      message: 'Extraction crashed',
      host: 'doi.org',
      finalHost: null,
      source: null,
      outcome: 'error',
      status: 500,
    });
  });

  for (const [description, query] of [['missing', ''], ['repeated', '?url=https://arxiv.org/abs/1&url=x']]) {
    it(`returns 400 when the url is ${description}`, async () => {
      const { response, log } = await request(async () => assert.fail('should not extract'), query);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).name, 'ValidationError');
      assert.deepEqual(log, {
        severity: 'INFO',
        message: 'URL is required',
        host: null,
        finalHost: null,
        source: null,
        outcome: null,
        status: 400,
      });
    });
  }

  for (const [url, host] of [
    ['file:///etc/hostname', ''],
    [' FILE:///etc/hostname', ''],
    ['view-source:https://doi.org/10.1000/1', ''],
    ['data:text/html,paper', ''],
    ['doi.org/10.1000/1', null],
  ]) {
    it(`returns 400 for ${JSON.stringify(url)}`, async () => {
      const { response, log } = await request(async () => assert.fail('should not extract'), `?url=${encodeURIComponent(url)}`);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        name: 'ValidationError',
        message: 'URL must be an http or https address',
        status: 400,
      });
      assert.deepEqual(log, {
        severity: 'INFO',
        message: 'URL must be an http or https address',
        host,
        finalHost: null,
        source: null,
        outcome: null,
        status: 400,
      });
    });
  }

  for (const url of ['http://doi.org/10.1000/1', 'HTTPS://doi.org/10.1000/1']) {
    it(`extracts from ${url}`, async () => {
      const { response } = await request(async (extractedUrl) => ({ ...emptyResult, abstract: extractedUrl, outcome: 'found' }), `?url=${encodeURIComponent(url)}`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).abstract, url);
    });
  }

  describe('with a package version that does not report outcomes', () => {
    it('returns 200 for a result', async () => {
      const { response, log } = await request(async () => ({ abstract: 'We study.', pdf: null }));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { abstract: 'We study.', pdf: null });
      assert.equal(log.outcome, null);
    });

    it('returns 400 for an error', async () => {
      const { response, log } = await request(async () => ({ abstract: null, pdf: null, error: 'timeout' }));
      assert.equal(response.status, 400);
      assert.equal((await response.json()).message, 'timeout');
      assert.equal(log.outcome, 'error');
    });
  });
});
