import assert from 'assert';
import { extract } from '../src/extract.js';
import { startFakeWeb } from './fixtures/fakeWeb.js';

const paperPage = `<!DOCTYPE html><html><head><title>Paper</title>
<meta name="citation_abstract" content="We study local fixtures.">
<meta name="citation_pdf_url" content="https://paper-fixture.org/paper.pdf">
</head><body><p>Paper</p></body></html>`;
const pdfOnlyPage = `<!DOCTYPE html><html><head><title>Paper</title>
<meta name="citation_pdf_url" content="https://paper-fixture.org/paper.pdf">
</head><body><p>Paper</p></body></html>`;
const plainPage = '<!DOCTYPE html><html><head><title>Paper</title></head><body><p>Nothing here</p></body></html>';
const challengePage = `<!DOCTYPE html><html><head><title>Just a moment</title>
<meta name="description" content="Checking that you are not a bot.">
</head><body><p>Wait</p></body></html>`;

const busyPage = '<!DOCTYPE html><html><head><title>Wait</title><script src="/never-answers.js"></script></head><body></body></html>';
// The long body keeps tidy busy until the refresh has replaced the page.
const refreshPage = (url) => `<!DOCTYPE html><html><head><title>Wait</title><meta http-equiv="refresh" content="0;url=${url}"></head>
<body>${'<p>Wait</p>'.repeat(20000)}</body></html>`;

const arxivFeed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Paper</title><summary>We study feeds.</summary>
<link title="pdf" href="https://arxiv.org/pdf/2012.00001v1" rel="related" type="application/pdf"/></entry></feed>`;

const redirectTo = (location) => ({ status: 302, headers: { location } });

const pages = {
  'paper-fixture.org/found': { body: paperPage },
  'paper-fixture.org/pdf-only': { body: pdfOnlyPage },
  'paper-fixture.org/plain': { body: plainPage },
  'paper-fixture.org/403': { status: 403, body: challengePage },
  'paper-fixture.org/202': { status: 202, body: challengePage },
  'paper-fixture.org/429': { status: 429, headers: { 'Retry-After': '7' }, body: 'Rate exceeded.' },
  'paper-fixture.org/503': { status: 503, body: challengePage },
  'paper-fixture.org/500': { status: 500, body: challengePage },
  'paper-fixture.org/302-without-location': { status: 302, body: challengePage },

  'resolver-fixture.org/found': redirectTo('http://paper-fixture.org/found'),
  'resolver-fixture.org/202': redirectTo('http://paper-fixture.org/202'),
  'resolver-fixture.org/429': redirectTo('http://paper-fixture.org/429'),

  'paper-fixture.org/401-with-login': { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="papers"' }, body: challengePage },
  'www.aaai.org/busy-429': { status: 429, headers: { 'Retry-After': '7' }, body: busyPage },
  'www.aaai.org/busy-200': { body: busyPage },
  'www.aaai.org/never-answers.js': { neverAnswers: true },
  'paper-fixture.org/refreshes-to-429': { body: refreshPage('/429') },
  'paper-fixture.org/refreshes-to-found': { body: refreshPage('/found') },
  'openreview.net/forum': { body: paperPage },
  'ieeexplore.ieee.org/document/1/': { body: plainPage },
  'export.arxiv.org/api/query?id_list=2012.00001': { headers: { 'content-type': 'application/atom+xml' }, body: arxivFeed },
  'export.arxiv.org/api/query?id_list=2012.09491': { status: 429, headers: { 'Retry-After': '3' }, body: 'Rate exceeded.' },

  'doi.org/10.1000/found': redirectTo('https://linkinghub.elsevier.com/retrieve/pii/FOUND'),
  'linkinghub.elsevier.com/retrieve/pii/FOUND': { body: '<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/found">' },
  'doi.org/10.1000/blocked': redirectTo('https://linkinghub.elsevier.com/retrieve/pii/BLOCKED'),
  'linkinghub.elsevier.com/retrieve/pii/BLOCKED': { body: '<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/403">' },
  'doi.org/10.1000/limited': { status: 429, headers: { 'Retry-After': '11' } },
  'doi.org/10.1000/stuck': { body: plainPage },
};

describe('Extraction outcomes', function () {
  let web;

  before(async function () {
    web = await startFakeWeb(pages);
  });

  after(function () {
    web.stop();
  });

  const extractPage = (url) => extract(url, { launchOptions: web.launchOptions });

  const assertRefused = async (url, expected) => {
    assert.deepEqual(await extractPage(url), {
      abstract: null,
      pdf: null,
      error: null,
      source: 'scrape',
      retryAfter: null,
      finalUrl: url,
      ...expected,
    });
  };

  it('should return found with the abstract and the pdf', async function () {
    assert.deepEqual(await extractPage('https://paper-fixture.org/found'), {
      abstract: 'We study local fixtures.',
      pdf: 'https://paper-fixture.org/paper.pdf',
      error: null,
      outcome: 'found',
      source: 'scrape',
      retryAfter: null,
      finalUrl: 'https://paper-fixture.org/found',
    });
  });

  it('should return found when only the pdf is extracted', async function () {
    const { abstract, pdf, outcome } = await extractPage('https://paper-fixture.org/pdf-only');
    assert.equal(abstract, null);
    assert.equal(pdf, 'https://paper-fixture.org/paper.pdf');
    assert.equal(outcome, 'found');
  });

  it('should return not_available for a page without an abstract', async function () {
    await assertRefused('https://paper-fixture.org/plain', { outcome: 'not_available' });
  });

  it('should return not_available for a missing page', async function () {
    await assertRefused('https://paper-fixture.org/missing', { outcome: 'not_available' });
  });

  it('should return not_available for openreview.net', async function () {
    await assertRefused('https://openreview.net/forum', { outcome: 'not_available' });
  });

  it('should return blocked for a 403 without reading the challenge page', async function () {
    await assertRefused('https://paper-fixture.org/403', { outcome: 'blocked' });
  });

  it('should return blocked for a 202 without reading the challenge page', async function () {
    await assertRefused('https://paper-fixture.org/202', { outcome: 'blocked' });
  });

  it('should return rate_limited with the wait for a 429', async function () {
    await assertRefused('https://paper-fixture.org/429', { outcome: 'rate_limited', retryAfter: 7 });
  });

  it('should return rate_limited without a wait for a 503 that does not give one', async function () {
    await assertRefused('https://paper-fixture.org/503', { outcome: 'rate_limited' });
  });

  it('should return blocked for a 401 that asks to log in', async function () {
    await assertRefused('https://paper-fixture.org/401-with-login', { outcome: 'blocked' });
  });

  it('should keep the refusal of a page that never finishes loading', async function () {
    await assertRefused('https://www.aaai.org/busy-429', { outcome: 'rate_limited', retryAfter: 7 });
  });

  it('should return error for a readable page that never finishes loading', async function () {
    await assertRefused('https://www.aaai.org/busy-200', { outcome: 'error', error: 'Navigation timeout of 15000 ms exceeded' });
  });

  it('should return rate_limited when the arXiv API refuses a rewritten url', async function () {
    const { outcome, retryAfter, error } = await extractPage('https://arxiv.org/abs/2012.09491');
    assert.equal(outcome, 'rate_limited');
    assert.equal(retryAfter, 3);
    assert.equal(error, null);
  });

  ['https://arxiv.org/abs/2012.00001', 'https://arxiv.org/abs/https://arxiv.org/abs/2012.00001'].forEach((url) => {
    it(`should read the arXiv API feed for ${url}`, async function () {
      const { abstract, pdf, outcome } = await extractPage(url);
      assert.equal(abstract, 'We study feeds.');
      assert.equal(pdf, 'https://arxiv.org/pdf/2012.00001v1');
      assert.equal(outcome, 'found');
    });
  });

  it('should return error for a 500', async function () {
    await assertRefused('https://paper-fixture.org/500', { outcome: 'error', error: 'HTTP status code: 500' });
  });

  it('should return error for a redirect without a location', async function () {
    await assertRefused('https://paper-fixture.org/302-without-location', {
      outcome: 'error',
      error: 'HTTP status code: 302',
    });
  });

  it('should return the error of a rule that cannot read the page', async function () {
    await assertRefused('https://ieeexplore.ieee.org/document/1/', {
      outcome: 'error',
      error: 'no global metadata',
    });
  });

  it('should return error when navigation gives no response', async function () {
    await assertRefused('about:blank', { outcome: 'error', error: 'No response from about:blank', finalUrl: null });
  });

  it('should return error when the url cannot be loaded', async function () {
    const { outcome, error } = await extractPage('not a url');
    assert.equal(outcome, 'error');
    assert.match(error, /invalid URL/);
  });

  it('should return the refusal of a page reached through a meta refresh', async function () {
    await assertRefused('https://paper-fixture.org/refreshes-to-429', {
      outcome: 'rate_limited',
      retryAfter: 7,
      finalUrl: 'https://paper-fixture.org/429',
    });
  });

  it('should read the page reached through a meta refresh', async function () {
    const { abstract, outcome, finalUrl } = await extractPage('https://paper-fixture.org/refreshes-to-found');
    assert.equal(abstract, 'We study local fixtures.');
    assert.equal(outcome, 'found');
    assert.equal(finalUrl, 'https://paper-fixture.org/found');
  });

  describe('when Chrome upgrades a redirect from http to https', function () {
    it('should read a page that ends in 200', async function () {
      const { abstract, outcome, finalUrl } = await extractPage('https://resolver-fixture.org/found');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(outcome, 'found');
      assert.equal(finalUrl, 'https://paper-fixture.org/found');
    });

    it('should return blocked for a 202', async function () {
      await assertRefused('https://resolver-fixture.org/202', { outcome: 'blocked', finalUrl: 'https://paper-fixture.org/202' });
    });

    it('should return rate_limited with the wait for a 429', async function () {
      await assertRefused('https://resolver-fixture.org/429', { outcome: 'rate_limited', retryAfter: 7, finalUrl: 'https://paper-fixture.org/429' });
    });
  });

  describe('when the url goes through doi.org and linkinghub.elsevier.com', function () {
    it('should follow the redirects to the paper', async function () {
      const { abstract, outcome, finalUrl } = await extractPage('https://doi.org/10.1000/found');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(outcome, 'found');
      assert.equal(finalUrl, 'https://paper-fixture.org/found');
    });

    it('should return blocked when the paper is refused', async function () {
      await assertRefused('https://doi.org/10.1000/blocked', { outcome: 'blocked', finalUrl: 'https://paper-fixture.org/403' });
    });

    it('should return rate_limited when the resolver refuses', async function () {
      await assertRefused('https://doi.org/10.1000/limited', { outcome: 'rate_limited', retryAfter: 11 });
    });

    it('should return not_available when the DOI does not exist', async function () {
      await assertRefused('https://doi.org/10.1000/missing', { outcome: 'not_available' });
    });

    it('should stop after three hops when the resolver never leaves its host', async function () {
      const url = 'https://doi.org/10.1000/stuck';
      await assertRefused(url, { outcome: 'error', error: `Too many redirects from ${url}` });
      assert.equal(web.requests.filter((request) => request === 'doi.org/10.1000/stuck').length, 4);
    });
  });
});
