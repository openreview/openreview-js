import assert from 'assert';
import puppeteer from 'puppeteer-extra';
import { extract } from '../src/extract.js';
import { stubApis } from './fixtures/fakeApis.js';
import { redirectTo, startFakeWeb } from './fixtures/fakeWeb.js';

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

const abstractTag = '<meta name="citation_abstract" content="We study refreshes.">';
const busyPage = `<!DOCTYPE html><html><head><title>Wait</title>${abstractTag}<script src="/never-answers.js"></script></head><body></body></html>`;
const longBody = '<p>Wait</p>'.repeat(20000);
const refreshPage = (content, metaTags = '') => `<!DOCTYPE html><html><head><title>Wait</title>${metaTags}
<meta http-equiv="refresh" content="${content}"></head><body>${longBody}</body></html>`;
const needsCookie = (refresh) => (req) => (req.headers.cookie?.includes('seen=1')
  ? { body: paperPage }
  : { headers: { 'Set-Cookie': 'seen=1' }, body: refreshPage(refresh) });
const manyImages = Array.from({ length: 1000 }, (_, i) => `<img src="/image-${i}">`).join('');
const leavingPage = (target) => `<html><head><title>Wait</title></head><body><script>
addEventListener('load', () => setTimeout(() => { location.href = '${target}'; }, 50));
</script></body></html>`;
// The page counts as loaded after 500 ms without requests, and the comment keeps tidy busy for a second more.
const movingPage = `<!DOCTYPE html><html><head><title>Paper</title>${abstractTag}
<script>addEventListener('load', () => setTimeout(() => { location.href = '/429'; }, 1000));</script>
</head><body><!--${'wait '.repeat(2000000)}--></body></html>`;

const ieeePage = `<!DOCTYPE html><html><head><title>Paper</title></head><body><script>
xplGlobal.document.metadata={"abstract":"We study metadata.","pdfPath":"/iel7/2.pdf"};
</script></body></html>`;
const ieeePageWithAmpersand = `<!DOCTYPE html><html><head><title>Paper</title></head><body>
<p>xplGlobal.document.metadata={"abstract":"Reading & writing.","pdfPath":"/iel7/3.pdf"}</p></body></html>`;
const pageWithFrameAndScript = paperPage.replace('<p>Paper</p>', '<iframe src="/frame"></iframe><script src="/missing.js"></script>');

const arxivPage = `<html><head><title>Paper</title><meta name="citation_abstract" content="We study brevity.">
<meta name="description" content="Abstract page for arXiv paper 2012.00003: A Title Longer Than Its Abstract"></head></html>`;

const pages = {
  'paper-fixture.org/found': { body: paperPage },
  'paper-fixture.org/pdf-only': { body: pdfOnlyPage },
  'paper-fixture.org/plain': { body: plainPage },
  'paper-fixture.org/403': { status: 403, headers: { 'Retry-After': '30' }, body: challengePage },
  'paper-fixture.org/202': { status: 202, body: challengePage },
  'paper-fixture.org/429': { status: 429, headers: { 'Retry-After': '7' }, body: challengePage },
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
  'paper-fixture.org/refreshes-to-429': { body: refreshPage('0;url=/429') },
  'paper-fixture.org/refreshes-to-found': { body: refreshPage("5; URL='/found'") },
  'paper-fixture.org/refreshes-to-arxiv': { body: refreshPage('0;url=https://arxiv.org/abs/2012.00001') },
  'paper-fixture.org/refreshes-to-itself': { body: refreshPage('0;url=/refreshes-to-itself') },
  'paper-fixture.org/refreshes-later': { body: refreshPage('300;url=/found') },
  'paper-fixture.org/abstract-refreshes-to-429': { body: refreshPage('0;url=/429', abstractTag) },
  'paper-fixture.org/abstract-refreshes-to-download': { body: refreshPage('0;url=/download', abstractTag) },
  'paper-fixture.org/abstract-refreshes-to-unreachable': { body: refreshPage('0;url=http://127.0.0.1:9/', abstractTag) },
  'paper-fixture.org/empty-refreshes-to-download': { body: refreshPage('0;url=/download') },
  'paper-fixture.org/empty-refreshes-to-500': { body: refreshPage('0;url=/broken') },
  'paper-fixture.org/empty-refreshes-to-unreachable': { body: refreshPage('0;url=http://127.0.0.1:9/') },
  'paper-fixture.org/broken': { status: 500 },
  'paper-fixture.org/download': { headers: { 'Content-Disposition': 'attachment; filename="paper.pdf"' }, body: 'pdf' },
  'paper-fixture.org/needs-cookie': needsCookie('0;url=/needs-cookie'),
  'paper-fixture.org/reloads': needsCookie('1'),
  'paper-fixture.org/refreshes-to-file': { body: refreshPage(`0;url=${new URL('./fixtures/local.html', import.meta.url)}`) },
  'paper-fixture.org/refreshes-by-header': { headers: { Refresh: '0; url=/found' }, body: longBody },
  'paper-fixture.org/refreshes-from-base': { body: refreshPage('0;url=paper', '<base href="https://paper-fixture.org/base/">') },
  'paper-fixture.org/base/paper': { body: paperPage },
  'linkinghub.elsevier.com/refreshes-to-empty': { body: refreshPage('0;url=https://paper-fixture.org/empty') },
  'paper-fixture.org/empty': { body: longBody },
  'linkinghub.elsevier.com/refreshes-later': { body: refreshPage('2;url=https://paper-fixture.org/found') },
  'ieeexplore.ieee.org/document/77/': { body: refreshPage('0;url=https://paper-fixture.org/found') },
  'doi.org/10.1000/refreshes': { body: refreshPage('0;url=https://paper-fixture.org/found') },
  'www.lrec-conf.org/refreshes': {
    body: `<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/found"><table><tr><td>Full paper</td></tr></table>${longBody}`,
  },
  'arxiv.org/abs/2012.00001': { body: paperPage },
  'paper-fixture.org/refreshes-to-www.arxiv.org': { body: refreshPage('0;url=https://www.arxiv.org/abs/2012.00003') },
  'paper-fixture.org/refreshes-to-export.arxiv.org': { body: refreshPage('0;url=https://export.arxiv.org/abs/2012.00003') },
  'www.arxiv.org/abs/2012.00003': { body: arxivPage },
  'export.arxiv.org/abs/2012.00003': { body: arxivPage },
  'archive-fixture.org/web/https://arxiv.org/abs/2012.00002': {
    body: '<html><head><title>Paper</title></head><body><div class="abstract">We study archives.</div></body></html>',
  },
  'ieeexplore.ieee.org/document/3/': { body: ieeePageWithAmpersand },
  'doi.org/10.1000/refreshes-after-images': {
    body: `<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/found">${manyImages}`,
  },
  'www.aaai.org/leaves-for-slow-refusal': { body: leavingPage('/slow-403') },
  'www.aaai.org/slow-403': { status: 403, delay: 1500, body: '<meta name="description" content="Checking that you are not a bot.">' },
  'linkinghub.elsevier.com/leaves-for-slow-paper': { body: leavingPage('https://paper-fixture.org/slow') },
  'paper-fixture.org/abstract-refreshes-to-http': { body: refreshPage('0;url=http://other-fixture.org/429', abstractTag) },
  'other-fixture.org/429': { status: 429 },
  'paper-fixture.org/refreshes-to-long-url': { body: refreshPage(`0;url=/found?${'a'.repeat(3000)}`) },
  'http-only-fixture.org/paper': { body: paperPage },
  'www.aaai.org/moves-away': { body: movingPage },
  'www.aaai.org/leaves-for-redirect': { body: leavingPage('/slow-redirect') },
  'www.aaai.org/slow-redirect': { ...redirectTo('/slow-paper'), delay: 1500 },
  'www.aaai.org/slow-paper': { delay: 700, body: paperPage },
  'www.aaai.org/leaves-for-blocking-script': { body: leavingPage('/blocking-script') },
  'www.aaai.org/blocking-script': { delay: 1500, body: `<html><head><script src="/slow.js"></script>${abstractTag}</head></html>` },
  'www.aaai.org/slow.js': { delay: 1500, headers: { 'content-type': 'text/javascript' } },
  'www.aaai.org/leaves-for-slow-html': { body: leavingPage('/slow-html') },
  'www.aaai.org/slow-html': { body: '<html><head>', restDelay: 1500, rest: `<script src="/slow.js"></script>${abstractTag}</head></html>` },
  'www.aaai.org/leaves-for-slow-script': { body: leavingPage('/slow-script') },
  'www.aaai.org/slow-script': { body: '<html><head>', restDelay: 1500, rest: '<script>location.href = "/slow-paper";</script></head></html>' },
  'www.aaai.org/leaves-with-pending-script': {
    body: `<html><head><script async src="/never.js"></script></head><body><script>
setTimeout(() => { location.href = '/slow-paper'; }, 100);
</script></body></html>`,
  },
  'www.aaai.org/never.js': { neverAnswers: true },
  'www.aaai.org/removes-pending-frame': {
    body: `<html><head>${abstractTag}</head><body><iframe src="https://paper-fixture.org/pending-frame"></iframe><script>
setTimeout(() => document.querySelector('iframe').remove(), 300);
</script></body></html>`,
  },
  'paper-fixture.org/pending-frame': { body: '<script src="https://www.aaai.org/never.js"></script>' },
  'www.aaai.org/image': { headers: { 'content-type': 'image/png' }, body: Buffer.from('89504e470d0a1a0a', 'hex') },
  'www.aaai.org/leaves-for-no-content': { body: leavingPage('/no-content') },
  'www.aaai.org/no-content': { status: 204, delay: 1500 },
  'www.aaai.org/left-by-frame': { body: '<iframe src="/leaving-frame"></iframe>' },
  'www.aaai.org/leaving-frame': { body: '<script async src="/leaving-frame.js"></script>' },
  'www.aaai.org/leaving-frame.js': {
    delay: 1500,
    headers: { 'content-type': 'text/javascript' },
    body: 'top.location.href = "/slow-paper"',
  },
  'www.aaai.org/never': { neverAnswers: true },
  'www.aaai.org/paper-with-pending-frame': { body: `<html><head>${abstractTag}</head><body><iframe src="/never"></iframe></body></html>` },
  'www.aaai.org/changes-its-mind': {
    body: `<script>
setTimeout(() => { location.href = '/never'; }, 100);
setTimeout(() => { location.href = '/slow-redirect'; history.replaceState({}, '', '?retry'); }, 1500);
</script>`,
  },
  'www.aaai.org/paper-that-stops-leaving': {
    body: `<html><head>${abstractTag}</head><body><script>
setTimeout(() => { location.href = '/never'; }, 100);
setTimeout(() => window.stop(), 4000);
</script></body></html>`,
  },
  'www.aaai.org/leaves-for-http': { body: leavingPage('http://paper-fixture.org/slow') },
  'www.aaai.org/leaves-for-http-only': { body: leavingPage('http://http-only-fixture.org/slow') },
  'http-only-fixture.org/slow': { body: paperPage, delay: 1500 },
  'www.aaai.org/leaves-for-self-stopping': { body: leavingPage('/self-stopping') },
  'www.aaai.org/self-stopping': {
    delay: 1500,
    restDelay: 5000,
    body: `<html><head></head><body><script>
setTimeout(() => {
  window.stop();
  document.body.append(Object.assign(document.createElement('script'), { src: '/leaving-frame.js' }));
}, 100);
</script>`,
  },
  'paper-fixture.org/image-before-slow-end': { body: '<html><head><img src="/image">', restDelay: 1000, rest: `${abstractTag}</head></html>` },
  'www.aaai.org/keeps-leaving': { delay: 1500, body: leavingPage('/keeps-leaving') },
  'www.aaai.org/leaves-for-stopping-page': { body: leavingPage('/stopping-page') },
  'www.aaai.org/stopping-page': {
    delay: 1500,
    body: `<script>
setTimeout(() => { location.href = '/never'; }, 100);
setTimeout(() => window.stop(), 300);
</script><script src="/never.js"></script>${abstractTag}`,
  },
  'www.aaai.org/leaves-twice': { body: leavingPage('/leaves-again') },
  'www.aaai.org/leaves-again': { delay: 1500, body: leavingPage('/redirect-chain') },
  'www.aaai.org/redirect-chain': { ...redirectTo('/slow-redirect'), delay: 1500 },
  'www.aaai.org/leaves-for-unreachable': { body: leavingPage('https://http-only-fixture.org/paper') },
  'www.aaai.org/leaves-for-endless': { body: leavingPage('/endless') },
  'www.aaai.org/endless': { delay: 1500, neverEnds: true, body: paperPage },
  'www.aaai.org/429': { status: 429, body: '<meta name="description" content="Checking that you are not a bot.">' },
  'paper-fixture.org/429-with-date': {
    status: 429,
    headers: { 'Retry-After': new Date(Date.now() + 600_000).toUTCString() },
  },
  'www.aaai.org/with-frame-and-script': { body: pageWithFrameAndScript },
  'www.aaai.org/frame': { status: 403, body: challengePage },
  'www.aaai.org/missing.js': { status: 404 },
  'openreview.net/forum': { body: paperPage },
  'ieeexplore.ieee.org/document/1/': { body: plainPage },
  'ieeexplore.ieee.org/document/2/': { body: ieeePage },
  'resolver-fixture.org/ieee': redirectTo('http://ieeexplore.ieee.org/document/2/'),

  'doi.org/10.1000/found': redirectTo('https://linkinghub.elsevier.com/retrieve/pii/FOUND'),
  'linkinghub.elsevier.com/retrieve/pii/FOUND': { body: '<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/found">' },
  'doi.org/10.1000/blocked': redirectTo('https://linkinghub.elsevier.com/retrieve/pii/BLOCKED'),
  'linkinghub.elsevier.com/retrieve/pii/BLOCKED': { body: '<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/403">' },
  'doi.org/10.1000/limited': { status: 429, headers: { 'retry-after': '11' } },
  'doi.org/10.1000/slow': redirectTo('https://linkinghub.elsevier.com/retrieve/pii/SLOW'),
  'linkinghub.elsevier.com/retrieve/pii/SLOW': { body: '<meta http-equiv="refresh" content="0;url=https://paper-fixture.org/slow">' },
  'paper-fixture.org/slow': { body: paperPage, delay: 1500 },
  'doi.org/10.1000/stuck': { body: plainPage },
};

const failOnNewPage = (browser) => {
  browser.newPage = async () => { throw new Error('Connection closed.'); };
};
const failOnSecondPage = (browser) => {
  const newPage = browser.newPage.bind(browser);
  browser.newPage = () => {
    failOnNewPage(browser);
    return newPage();
  };
};
const withBrowser = async (prepare, run) => {
  const launch = puppeteer.launch;
  puppeteer.launch = async (options) => {
    const browser = await launch.call(puppeteer, options);
    prepare(browser);
    return browser;
  };
  try {
    await run();
  } finally {
    puppeteer.launch = launch;
  }
};

describe('Extraction outcomes', function () {
  let web;
  let apis;

  before(async function () {
    apis = stubApis();
    web = await startFakeWeb(pages);
  });

  after(function () {
    web.stop();
    apis.restore();
  });

  const extractPage = (url) => extract(url, { launchOptions: web.launchOptions });

  const assertNothingExtracted = async (url, expected) => {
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
    await assertNothingExtracted('https://paper-fixture.org/plain', { outcome: 'not_available' });
  });

  it('should return not_available for a missing page', async function () {
    await assertNothingExtracted('https://paper-fixture.org/missing', { outcome: 'not_available' });
  });

  it('should return not_available for openreview.net', async function () {
    await assertNothingExtracted('https://openreview.net/forum', { outcome: 'not_available' });
  });

  it('should return blocked for a 403 without reading the challenge page', async function () {
    await assertNothingExtracted('https://paper-fixture.org/403', { outcome: 'blocked' });
  });

  it('should return blocked for a 202 without reading the challenge page', async function () {
    await assertNothingExtracted('https://paper-fixture.org/202', { outcome: 'blocked' });
  });

  it('should return rate_limited with the wait for a 429', async function () {
    await assertNothingExtracted('https://paper-fixture.org/429', { outcome: 'rate_limited', retryAfter: 7 });
  });

  it('should convert the date of a 429 to seconds', async function () {
    const { outcome, retryAfter } = await extractPage('https://paper-fixture.org/429-with-date');
    assert.equal(outcome, 'rate_limited');
    assert.ok(retryAfter > 300 && retryAfter <= 600, `retryAfter ${retryAfter}`);
  });

  it('should ignore the status of the frames and scripts of a page', async function () {
    const { abstract, outcome, finalUrl } = await extractPage('https://www.aaai.org/with-frame-and-script');
    assert.equal(abstract, 'We study local fixtures.');
    assert.equal(outcome, 'found');
    assert.equal(finalUrl, 'https://www.aaai.org/with-frame-and-script');
    assert.ok(web.requests.includes('www.aaai.org/frame'));
    assert.ok(web.requests.includes('www.aaai.org/missing.js'));
  });

  it('should reject when Chrome cannot be launched', async function () {
    await assert.rejects(extract('https://paper-fixture.org/found', { launchOptions: { executablePath: '/missing/chrome' } }));
  });

  it('should return rate_limited without a wait for a 503 that does not give one', async function () {
    await assertNothingExtracted('https://paper-fixture.org/503', { outcome: 'rate_limited' });
  });

  it('should return blocked for a 401 that asks to log in', async function () {
    await assertNothingExtracted('https://paper-fixture.org/401-with-login', { outcome: 'blocked' });
  });

  it('should keep the refusal of a page that never finishes loading', async function () {
    await assertNothingExtracted('https://www.aaai.org/busy-429', { outcome: 'rate_limited', retryAfter: 7 });
  });

  it('should return error for a readable page that never finishes loading', async function () {
    await assertNothingExtracted('https://www.aaai.org/busy-200', { outcome: 'error', error: 'The page did not finish within 15000 ms' });
  });

  it('should read raw html when asked to skip tidy', async function () {
    const url = 'https://ieeexplore.ieee.org/document/3/';
    const { abstract } = await extract(url, { skipTidy: true, launchOptions: web.launchOptions });
    assert.equal(abstract, 'Reading & writing.');
    const { outcome: tidyOutcome } = await extractPage(url);
    assert.equal(tidyOutcome, 'error');
  });

  it('should read a copy of an arXiv page on another site like any other page', async function () {
    const { abstract } = await extractPage('https://archive-fixture.org/web/https://arxiv.org/abs/2012.00002');
    assert.equal(abstract, 'We study archives.');
  });

  it('should return error for a 500', async function () {
    await assertNothingExtracted('https://paper-fixture.org/500', { outcome: 'error', error: 'HTTP status code: 500' });
  });

  it('should return error for a redirect without a location', async function () {
    await assertNothingExtracted('https://paper-fixture.org/302-without-location', {
      outcome: 'error',
      error: 'HTTP status code: 302',
    });
  });

  it('should return the error of a rule that cannot read the page', async function () {
    await assertNothingExtracted('https://ieeexplore.ieee.org/document/1/', {
      outcome: 'error',
      error: 'no global metadata',
    });
  });

  it('should return error when navigation gives no response', async function () {
    await assertNothingExtracted('about:blank', { outcome: 'error', error: 'No response from about:blank', finalUrl: null });
  });

  it('should return error when the url cannot be loaded', async function () {
    const { outcome, error } = await extractPage('not a url');
    assert.equal(outcome, 'error');
    assert.match(error, /invalid URL/);
  });

  describe('when the page has a meta refresh', function () {
    it('should return the refusal of the page it leads to', async function () {
      await assertNothingExtracted('https://paper-fixture.org/refreshes-to-429', {
        outcome: 'rate_limited',
        retryAfter: 7,
        finalUrl: 'https://paper-fixture.org/429',
      });
    });

    it('should read the page it leads to', async function () {
      const { abstract, finalUrl } = await extractPage('https://paper-fixture.org/refreshes-to-found');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://paper-fixture.org/found');
    });

    it('should read the arXiv page it leads to', async function () {
      const { abstract, finalUrl } = await extractPage('https://paper-fixture.org/refreshes-to-arxiv');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://arxiv.org/abs/2012.00001');
    });

    ['www.arxiv.org', 'export.arxiv.org'].forEach((host) => {
      it(`should not take the title of a page on ${host} for the abstract`, async function () {
        const { abstract } = await extractPage(`https://paper-fixture.org/refreshes-to-${host}`);
        assert.equal(abstract, 'We study brevity.');
      });
    });

    it('should keep the cookies of the first page', async function () {
      const { abstract } = await extractPage('https://paper-fixture.org/needs-cookie');
      assert.equal(abstract, 'We study local fixtures.');
    });

    ['429', 'http', 'download', 'unreachable'].forEach((target) => {
      it(`should keep the abstract of a page that refreshes to ${target}`, async function () {
        const url = `https://paper-fixture.org/abstract-refreshes-to-${target}`;
        const { abstract, outcome, finalUrl } = await extractPage(url);
        assert.equal(abstract, 'We study refreshes.');
        assert.equal(outcome, 'found');
        assert.equal(finalUrl, url);
      });
    });

    it('should follow a refresh that only reloads the page', async function () {
      const { abstract } = await extractPage('https://paper-fixture.org/reloads');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should follow a refresh sent as a header', async function () {
      const { abstract } = await extractPage('https://paper-fixture.org/refreshes-by-header');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should resolve the refresh against the base of the page', async function () {
      const { finalUrl } = await extractPage('https://paper-fixture.org/refreshes-from-base');
      assert.equal(finalUrl, 'https://paper-fixture.org/base/paper');
    });

    it('should follow the refresh of a resolver that waits before leaving', async function () {
      const { abstract } = await extractPage('https://linkinghub.elsevier.com/refreshes-later');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should follow the refresh of doi.org', async function () {
      const { abstract } = await extractPage('https://doi.org/10.1000/refreshes');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should follow a refresh that waits for the images of the page', async function () {
      const { abstract } = await extractPage('https://doi.org/10.1000/refreshes-after-images');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should follow the refresh of a page that makes its site rule throw', async function () {
      const { abstract } = await extractPage('https://www.lrec-conf.org/refreshes');
      assert.equal(abstract, 'We study local fixtures.');
    });

    it('should not follow a refresh to an address of thousands of characters', async function () {
      await assertNothingExtracted('https://paper-fixture.org/refreshes-to-long-url', { outcome: 'not_available' });
    });

    it('should visit the page once when Chrome already followed the refresh', async function () {
      await assertNothingExtracted('https://linkinghub.elsevier.com/refreshes-to-empty', {
        outcome: 'not_available',
        finalUrl: 'https://paper-fixture.org/empty',
      });
      assert.equal(web.requests.filter((request) => request === 'paper-fixture.org/empty').length, 1);
    });

    it('should follow the refresh of a page its site rule cannot read', async function () {
      const { abstract } = await extractPage('https://ieeexplore.ieee.org/document/77/');
      assert.equal(abstract, 'We study local fixtures.');
    });

    ['download', '500', 'unreachable'].forEach((target) => {
      it(`should keep not_available for a page that refreshes to ${target}`, async function () {
        await assertNothingExtracted(`https://paper-fixture.org/empty-refreshes-to-${target}`, { outcome: 'not_available' });
      });
    });

    it('should not follow a refresh to an address that is not http or https', async function () {
      await assertNothingExtracted('https://paper-fixture.org/refreshes-to-file', { outcome: 'not_available' });
    });

    it('should not wait for a refresh that is minutes away', async function () {
      await assertNothingExtracted('https://paper-fixture.org/refreshes-later', { outcome: 'not_available' });
    });

    it('should return not_available for a page that keeps refreshing to itself', async function () {
      await assertNothingExtracted('https://paper-fixture.org/refreshes-to-itself', { outcome: 'not_available' });
      assert.equal(web.requests.filter((request) => request === 'paper-fixture.org/refreshes-to-itself').length, 4);
    });
  });

  describe('when a script leaves for a page that answers slowly', function () {
    it('should return the refusal of that page', async function () {
      await assertNothingExtracted('https://www.aaai.org/leaves-for-slow-refusal', {
        outcome: 'blocked',
        finalUrl: 'https://www.aaai.org/slow-403',
      });
    });

    it('should read that page', async function () {
      const { abstract, finalUrl } = await extractPage('https://linkinghub.elsevier.com/leaves-for-slow-paper');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://paper-fixture.org/slow');
    });
  });

  it('should read a site that only answers over http', async function () {
    const { abstract } = await extractPage('http://http-only-fixture.org/paper');
    assert.equal(abstract, 'We study local fixtures.');
  });

  describe('when a script leaves after the page has loaded', function () {
    it('should follow a slow redirect to the paper', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-redirect');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should wait for the whole paper when a script blocks it', async function () {
      const { abstract } = await extractPage('https://www.aaai.org/leaves-for-blocking-script');
      assert.equal(abstract, 'We study refreshes.');
    });

    it('should wait for a paper whose html arrives slowly', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-slow-html');
      assert.equal(abstract, 'We study refreshes.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-html');
    });

    it('should follow a script at the end of html that arrives slowly', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-slow-script');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should not wait for the requests of the page it left', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-with-pending-script');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should follow a frame that moves the whole page', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/left-by-frame');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should follow a script that leaves for another page before the first one answers', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/changes-its-mind');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should not read a later page that never loads because it cancels a navigation', async function () {
      await assertNothingExtracted('https://www.aaai.org/leaves-for-stopping-page', {
        outcome: 'error',
        error: 'The page did not finish within 15000 ms',
        finalUrl: 'https://www.aaai.org/stopping-page',
      });
    });

    it('should follow a script to an http address that Chrome upgrades to https', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-http');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://paper-fixture.org/slow');
    });

    it('should follow a script to a site that only answers over http', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-http-only');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'http://http-only-fixture.org/slow');
    });

    it('should follow the script of a page that stops its own html', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-for-self-stopping');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should read a paper whose script gives up on leaving', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/paper-that-stops-leaving');
      assert.equal(abstract, 'We study refreshes.');
      assert.equal(finalUrl, 'https://www.aaai.org/paper-that-stops-leaving');
    });

    it('should return error for a page that never stops leaving', async function () {
      await assertNothingExtracted('https://www.aaai.org/keeps-leaving', {
        outcome: 'error',
        error: 'The page did not finish within 15000 ms',
        finalUrl: 'https://www.aaai.org/keeps-leaving',
      });
    });

    it('should stop waiting when the response has no content', async function () {
      const { outcome, error } = await extractPage('https://www.aaai.org/leaves-for-no-content');
      assert.equal(outcome, 'error');
      assert.doesNotMatch(error, /did not finish/);
    });

    it('should read the last page when the script of the second one leaves too', async function () {
      const { abstract, finalUrl } = await extractPage('https://www.aaai.org/leaves-twice');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://www.aaai.org/slow-paper');
    });

    it('should return error when the paper cannot be reached', async function () {
      const { outcome, error } = await extractPage('https://www.aaai.org/leaves-for-unreachable');
      assert.equal(outcome, 'error');
      assert.equal(error, 'No response from https://www.aaai.org/leaves-for-unreachable');
    });

    it('should return error for a paper that never ends and leave no Chrome running', async function () {
      let chrome;
      await withBrowser((browser) => { chrome = browser.process(); }, () => (
        assertNothingExtracted('https://www.aaai.org/leaves-for-endless', {
          outcome: 'error',
          error: 'The page did not finish within 15000 ms',
          finalUrl: 'https://www.aaai.org/endless',
        })
      ));
      assert.ok(chrome.exitCode !== null || chrome.signalCode !== null);
    });
  });

  it('should not wait for the requests of a frame that was removed', async function () {
    const { abstract } = await extractPage('https://www.aaai.org/removes-pending-frame');
    assert.equal(abstract, 'We study refreshes.');
  });

  it('should read a paper with a frame that never answers', async function () {
    const { abstract } = await extractPage('https://www.aaai.org/paper-with-pending-frame');
    assert.equal(abstract, 'We study refreshes.');
  });

  it('should read the whole html when a blocked image fails first', async function () {
    const { abstract } = await extractPage('https://paper-fixture.org/image-before-slow-end');
    assert.equal(abstract, 'We study refreshes.');
  });

  it('should return error for an image', async function () {
    const { outcome, error } = await extractPage('https://www.aaai.org/image');
    assert.equal(outcome, 'error');
    assert.match(error, /not valid for encoding utf-8/);
  });

  it('should keep the result of a page when the browser fails on the next one', async function () {
    await withBrowser(failOnSecondPage, () => (
      assertNothingExtracted('https://paper-fixture.org/refreshes-to-found', { outcome: 'not_available' })
    ));
  });

  it('should reject when the browser fails after a resolver page', async function () {
    await withBrowser(failOnSecondPage, () => (
      assert.rejects(extractPage('https://doi.org/10.1000/refreshes'), /Connection closed/)
    ));
  });

  it('should not let a script move the page away while it is read', async function () {
    const { abstract, outcome, finalUrl } = await extractPage('https://www.aaai.org/moves-away');
    assert.equal(abstract, 'We study refreshes.');
    assert.equal(outcome, 'found');
    assert.equal(finalUrl, 'https://www.aaai.org/moves-away');
  });

  describe('when Chrome upgrades a redirect from http to https', function () {
    it('should read a page that ends in 200', async function () {
      const { abstract, outcome, finalUrl } = await extractPage('https://resolver-fixture.org/found');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(outcome, 'found');
      assert.equal(finalUrl, 'https://paper-fixture.org/found');
    });

    it('should give the rules the html of the final page', async function () {
      const { abstract, pdf } = await extractPage('https://resolver-fixture.org/ieee');
      assert.equal(abstract, 'We study metadata.');
      assert.equal(pdf, 'https://ieeexplore.ieee.org/iel7/2.pdf');
    });

    it('should return blocked for a 202', async function () {
      await assertNothingExtracted('https://resolver-fixture.org/202', { outcome: 'blocked', finalUrl: 'https://paper-fixture.org/202' });
    });

    it('should return rate_limited with the wait for a 429', async function () {
      await assertNothingExtracted('https://resolver-fixture.org/429', { outcome: 'rate_limited', retryAfter: 7, finalUrl: 'https://paper-fixture.org/429' });
    });
  });

  describe('when the url goes through doi.org and linkinghub.elsevier.com', function () {
    it('should follow the redirects to the paper', async function () {
      const { abstract, outcome, finalUrl } = await extractPage('https://doi.org/10.1000/found');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(outcome, 'found');
      assert.equal(finalUrl, 'https://paper-fixture.org/found');
    });

    it('should wait for a paper that answers slowly', async function () {
      const { abstract, finalUrl } = await extractPage('https://doi.org/10.1000/slow');
      assert.equal(abstract, 'We study local fixtures.');
      assert.equal(finalUrl, 'https://paper-fixture.org/slow');
    });

    it('should return blocked when the paper is refused', async function () {
      await assertNothingExtracted('https://doi.org/10.1000/blocked', { outcome: 'blocked', finalUrl: 'https://paper-fixture.org/403' });
    });

    it('should return rate_limited when the resolver refuses', async function () {
      await assertNothingExtracted('https://doi.org/10.1000/limited', { outcome: 'rate_limited', retryAfter: 11 });
    });

    it('should return not_available when the DOI does not exist', async function () {
      await assertNothingExtracted('https://doi.org/10.1000/missing', { outcome: 'not_available' });
    });

    it('should stop after three hops when the resolver never leaves its host', async function () {
      const url = 'https://doi.org/10.1000/stuck';
      await assertNothingExtracted(url, { outcome: 'error', error: `Too many redirects from ${url}` });
      assert.equal(web.requests.filter((request) => request === 'doi.org/10.1000/stuck').length, 4);
    });
  });
});
