import assert from 'assert';
import { format } from 'node:util';
import { extract } from '../src/extract.js';
import { arxivFeed, arxivPaper, openAlexWork, stubApis } from './fixtures/fakeApis.js';
import { redirectTo, startFakeWeb } from './fixtures/fakeWeb.js';

const page = ({ abstract, pdf } = {}) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Paper</title>
${abstract ? `<meta name="citation_abstract" content="${abstract}">` : ''}
${pdf ? `<meta name="citation_pdf_url" content="${pdf}">` : ''}
</head><body><p>Paper</p></body></html>`;

const publishedPdf = { version: 'publishedVersion', 'pdf_url': 'https://publisher-fixture.org/paper.pdf' };
const neverAnswers = ({ signal }) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason));
});
const rateLimited = (retryAfter, status = 429) => () => new Response('Too many requests', {
  status,
  headers: retryAfter ? { 'Retry-After': retryAfter } : {},
});
const failures = {
  'cannot be reached': () => { throw new TypeError('fetch failed'); },
  'does not know the paper': undefined,
  'limits requests': rateLimited('9'),
  'answers 500': () => new Response('Server error', { status: 500 }),
  'answers with an unreadable body': () => new Response('<html><p>Maintenance'),
  'answers with null': () => new Response('null'),
};
const withoutChrome = { launchOptions: { executablePath: '/missing/chrome' } };

describe('Paper lookups', function () {
  let apis;

  const useApis = (handlers) => {
    apis?.restore();
    apis = stubApis(handlers);
  };

  beforeEach(function () {
    useApis();
  });

  afterEach(function () {
    apis.restore();
    apis = null;
  });

  it('should rebuild the abstract in the order of the word positions', async function () {
    useApis({
      openAlex: () => openAlexWork({
        index: { 'cat.': [10], the: [2, 9], chased: [8], slowly: [7], then: [6], and: [5], dog: [4], old: [3], 'saw': [1], We: [0] },
        location: publishedPdf,
      }),
    });
    const { abstract } = await extract('https://doi.org/10.1000/paper', withoutChrome);
    assert.equal(abstract, 'We saw the old dog and then slowly chased the cat.');
  });

  describe('when scraping is needed', function () {
    let web;

    before(async function () {
      web = await startFakeWeb({
        'doi.org/10.1000/paper': redirectTo('https://paper-fixture.org/paper'),
        'paper-fixture.org/paper': { body: page({ abstract: 'We study pages.', pdf: 'https://paper-fixture.org/paper.pdf' }) },
        'doi.org/10.1000/%23%3Cpaper%3E%3F': redirectTo('https://paper-fixture.org/encoded'),
        'paper-fixture.org/encoded': { body: page({ abstract: 'We study encoding.' }) },
        'doi.org/10.1000/abstract-only': redirectTo('https://paper-fixture.org/abstract-only'),
        'paper-fixture.org/abstract-only': { body: page({ abstract: 'We study pages.' }) },
        'doi.org/10.1000/plain': redirectTo('https://paper-fixture.org/plain'),
        'paper-fixture.org/plain': { body: page() },
        'doi.org/10.1000/untidy': redirectTo('https://ieeexplore.ieee.org/document/3/'),
        'ieeexplore.ieee.org/document/3/': {
          body: `<!DOCTYPE html><html><head><title>Paper</title></head><body>
<p>xplGlobal.document.metadata={"abstract":"Reading & writing.","pdfPath":"/iel7/3.pdf"}</p></body></html>`,
        },
        'doi.org/10.1000/limited': { status: 429, headers: { 'Retry-After': '40' } },
        'doi.org/10.1000/blocked': redirectTo('https://paper-fixture.org/blocked'),
        'paper-fixture.org/blocked': { status: 403 },
        'doi.org/10.1000/broken': redirectTo('https://paper-fixture.org/broken'),
        'paper-fixture.org/broken': { status: 500 },
        'arxiv.org/abs/2012.00001': { body: page({ abstract: 'We study abs pages.', pdf: 'https://arxiv.org/pdf/2012.00001' }) },
        'arxiv.org/abs/2012.00001v2': { body: page({ abstract: 'We study versions.', pdf: 'https://arxiv.org/pdf/2012.00001' }) },
        'arxiv.org/abs/math/0309136': { body: page({ abstract: 'We study fibers.', pdf: 'https://arxiv.org/pdf/math/0309136' }) },
        'arxiv.org/abs/2012.00003': {
          body: `<!DOCTYPE html><html><head><title>Paper</title>
<meta name="description" content="Abstract page for arXiv paper 2012.00003: A Title That Is Longer Than Its Abstract">
<meta name="citation_title" content="A Title That Is Longer Than Its Abstract">
<meta name="citation_pdf_url" content="https://arxiv.org/pdf/2012.00003">
<meta name="citation_abstract" content="We study brevity."></head><body><p>Paper</p></body></html>`,
        },
        'arxiv.org/abs/2012.00004': {
          body: `<!DOCTYPE html><html><head><title>Paper</title>
<meta name="description" content="Abstract page for arXiv paper 2012.00004: A Title Without an Abstract"></head><body><p>Paper</p></body></html>`,
        },
      });
    });

    after(function () {
      web.stop();
    });

    const extractPage = (url) => extract(url, { launchOptions: web.launchOptions });

    it('should take only the pdf from the page when OpenAlex has the abstract', async function () {
      useApis({ openAlex: () => openAlexWork() });
      assert.deepEqual(await extractPage('https://doi.org/10.1000/paper'), {
        abstract: 'We study indexes.',
        pdf: 'https://paper-fixture.org/paper.pdf',
        error: null,
        outcome: 'found',
        source: 'openalex',
        retryAfter: null,
        finalUrl: 'https://paper-fixture.org/paper',
      });
    });

    it('should take only the abstract from the page when OpenAlex has the published pdf', async function () {
      useApis({ openAlex: () => openAlexWork({ index: null, location: publishedPdf }) });
      const { abstract, pdf, source } = await extractPage('https://doi.org/10.1000/paper');
      assert.equal(abstract, 'We study pages.');
      assert.equal(pdf, 'https://publisher-fixture.org/paper.pdf');
      assert.equal(source, 'scrape');
    });

    ['submittedVersion', 'acceptedVersion', null].forEach((version) => {
      const location = { version, 'pdf_url': 'https://repository-fixture.org/copy.pdf' };

      it(`should prefer the pdf of the page to a copy with version ${version}`, async function () {
        useApis({ openAlex: () => openAlexWork({ location }) });
        const { pdf } = await extractPage('https://doi.org/10.1000/paper');
        assert.equal(pdf, 'https://paper-fixture.org/paper.pdf');
      });
    });

    it('should return an open copy when the page has no pdf', async function () {
      const location = { version: 'submittedVersion', 'pdf_url': 'https://repository-fixture.org/copy.pdf' };
      useApis({ openAlex: () => openAlexWork({ location }) });
      const { abstract, pdf } = await extractPage('https://doi.org/10.1000/abstract-only');
      assert.equal(abstract, 'We study indexes.');
      assert.equal(pdf, 'https://repository-fixture.org/copy.pdf');
    });

    it('should name OpenAlex when it supplied the only thing found', async function () {
      const location = { version: 'acceptedVersion', 'pdf_url': 'https://repository-fixture.org/copy.pdf' };
      useApis({ openAlex: () => openAlexWork({ index: null, location }) });
      const { abstract, pdf, outcome, source } = await extractPage('https://doi.org/10.1000/plain');
      assert.equal(abstract, null);
      assert.equal(pdf, 'https://repository-fixture.org/copy.pdf');
      assert.equal(outcome, 'found');
      assert.equal(source, 'openalex');
    });

    Object.entries(failures).forEach(([failure, openAlex]) => {
      it(`should read the page when OpenAlex ${failure}`, async function () {
        useApis({ openAlex });
        const { abstract, pdf, outcome, source, error, retryAfter } = await extractPage('https://doi.org/10.1000/paper');
        assert.equal(abstract, 'We study pages.');
        assert.equal(pdf, 'https://paper-fixture.org/paper.pdf');
        assert.equal(outcome, 'found');
        assert.equal(retryAfter, null);
        assert.equal(source, 'scrape');
        assert.equal(error, null);
        assert.deepEqual(apis.hosts(), ['api.openalex.org']);
      });
    });

    Object.entries({
      'https://arxiv.org/abs/2012.00001': 'We study abs pages.',
      'https://arxiv.org/pdf/2012.00001.pdf': 'We study abs pages.',
      'https://doi.org/10.48550/arXiv.2012.00001': 'We study abs pages.',
      'https://arxiv.org/abs/https://arxiv.org/abs/2012.00001': 'We study abs pages.',
      'https://arxiv.org/pdf/2012.00001v2': 'We study versions.',
      'https://arxiv.org/abs/math.GT/0309136': 'We study fibers.',
    }).forEach(([url, expected]) => {
      it(`should read the abs page for ${url} when no provider knows it`, async function () {
        const { abstract, pdf, source, finalUrl } = await extractPage(url);
        assert.equal(abstract, expected);
        assert.equal(pdf, finalUrl.replace('/abs/', '/pdf/'));
        assert.equal(source, 'scrape');
        assert.deepEqual(apis.hosts().sort(), ['api.openalex.org', 'export.arxiv.org']);
      });
    });

    it('should answer a DOI from OpenAlex without opening a page', async function () {
      useApis({ openAlex: () => openAlexWork({ location: publishedPdf }) });
      const requestCount = web.requests.length;
      assert.deepEqual(await extractPage('https://doi.org/10.1000/paper'), {
        abstract: 'We study indexes.',
        pdf: 'https://publisher-fixture.org/paper.pdf',
        error: null,
        outcome: 'found',
        source: 'openalex',
        retryAfter: null,
        finalUrl: null,
      });
      assert.equal(web.requests.length, requestCount);
    });

    it('should skip tidy when asked to for a link that is looked up', async function () {
      const { abstract } = await extract('https://doi.org/10.1000/untidy', { skipTidy: true, launchOptions: web.launchOptions });
      assert.equal(abstract, 'Reading & writing.');
    });

    Object.entries({
      'https://arxiv.org/abs/https://doi.org/10.1000/paper': 'We study pages.',
      'https://doi.org/10.1000/%23%3Cpaper%3E%3F': 'We study encoding.',
    }).forEach(([url, expected]) => {
      it(`should open the page of the DOI in ${url}`, async function () {
        const { abstract, outcome } = await extractPage(url);
        assert.equal(abstract, expected);
        assert.equal(outcome, 'found');
      });
    });

    it('should read the pdf of a version from its page when the arXiv API is down', async function () {
      useApis({ openAlex: () => openAlexWork(), arxiv: failures['answers 500'] });
      const { abstract, pdf } = await extractPage('https://arxiv.org/abs/2012.00001v2');
      assert.equal(abstract, 'We study indexes.');
      assert.equal(pdf, 'https://arxiv.org/pdf/2012.00001v2');
    });

    ['submittedVersion', 'publishedVersion'].forEach((version) => {
      it(`should not link a ${version} in place of a version that does not exist`, async function () {
        const location = { version, 'pdf_url': 'https://arxiv.org/pdf/2012.00001' };
        useApis({ openAlex: () => openAlexWork({ location }) });
        const { abstract, pdf, outcome } = await extractPage('https://arxiv.org/abs/2012.00001v99');
        assert.equal(abstract, 'We study indexes.');
        assert.equal(pdf, null);
        assert.equal(outcome, 'found');
      });
    });

    it('should not take the title in the description of an abs page for the abstract', async function () {
      const { abstract } = await extractPage('https://arxiv.org/abs/2012.00003');
      assert.equal(abstract, 'We study brevity.');
    });

    it('should return not_available for an abs page with nothing but a title', async function () {
      const { abstract, outcome } = await extractPage('https://arxiv.org/abs/2012.00004');
      assert.equal(abstract, null);
      assert.equal(outcome, 'not_available');
    });

    it('should not take the message of an arXiv API error for the abstract', async function () {
      useApis({
        arxiv: () => arxivFeed('<entry><title>Error</title><summary>incorrect id format for 2012.00001</summary></entry>', 400),
      });
      const { abstract, source } = await extractPage('https://arxiv.org/abs/2012.00001');
      assert.equal(abstract, 'We study abs pages.');
      assert.equal(source, 'scrape');
    });

    Object.entries({
      'only arXiv': [undefined, rateLimited('3'), 'arxiv', 3],
      'only OpenAlex': [rateLimited('9'), undefined, 'openalex', 9],
      'OpenAlex for longer than arXiv': [rateLimited('9000'), rateLimited('3'), 'arxiv', 3],
      'arXiv for longer than OpenAlex': [rateLimited('3'), rateLimited('9000'), 'openalex', 3],
      'OpenAlex for an unknown time and arXiv': [rateLimited(), rateLimited('3'), 'arxiv', 3],
      'OpenAlex for no time and arXiv': [rateLimited('0'), rateLimited('3'), 'openalex', 0],
      'OpenAlex with a 503': [rateLimited('9', 503), undefined, 'openalex', 9],
      'OpenAlex and arXiv for an unknown time': [rateLimited('9'), rateLimited(), 'openalex', 9],
    }).forEach(([limited, [openAlex, arxiv, expectedSource, expectedWait]]) => {
      it(`should return the shortest known wait when nothing is found and requests are limited by ${limited}`, async function () {
        useApis({ openAlex, arxiv });
        const { outcome, source, retryAfter, error } = await extract('https://arxiv.org/abs/2012.09999', withoutChrome);
        assert.equal(outcome, 'rate_limited');
        assert.equal(source, expectedSource);
        assert.equal(retryAfter, expectedWait);
        assert.equal(error, null);
      });
    });

    it('should read the page when OpenAlex does not answer within 10 seconds', async function () {
      let seconds;
      const startTime = performance.now();
      useApis({
        openAlex: (request) => neverAnswers(request).finally(() => { seconds = (performance.now() - startTime) / 1000; }),
      });
      const { abstract } = await extractPage('https://doi.org/10.1000/paper');
      assert.equal(abstract, 'We study pages.');
      assert.ok(seconds >= 9.9 && seconds < 12, `gave up after ${seconds} seconds`);
    });

    ['plain', 'broken'].forEach((page) => {
      it(`should return rate_limited when OpenAlex limits requests and the page is ${page}`, async function () {
        useApis({ openAlex: rateLimited('9') });
        const { abstract, pdf, outcome, error, retryAfter, source, finalUrl } = await extractPage(`https://doi.org/10.1000/${page}`);
        assert.equal(finalUrl, `https://paper-fixture.org/${page}`);
        assert.equal(abstract, null);
        assert.equal(pdf, null);
        assert.equal(outcome, 'rate_limited');
        assert.equal(error, null);
        assert.equal(retryAfter, 9);
        assert.equal(source, 'openalex');
      });
    });

    it('should return rate_limited without a wait when OpenAlex does not give one', async function () {
      useApis({ openAlex: rateLimited() });
      const { outcome, retryAfter } = await extract('https://doi.org/10.1000/plain', withoutChrome);
      assert.equal(outcome, 'rate_limited');
      assert.equal(retryAfter, null);
    });

    Object.entries({ plain: 'not_available', blocked: 'blocked', broken: 'error', limited: 'rate_limited' }).forEach(([page, expected]) => {
      it(`should return the outcome of the page when nothing is found and it is ${page}`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null }) });
        const { outcome, source, retryAfter } = await extractPage(`https://doi.org/10.1000/${page}`);
        assert.equal(outcome, expected);
        assert.equal(source, 'scrape');
        assert.equal(retryAfter, page === 'limited' ? 40 : null);
      });
    });

    ['broken', 'limited'].forEach((page) => {
      it(`should return found without an error when the page is ${page}`, async function () {
        useApis({ openAlex: () => openAlexWork() });
        const { abstract, pdf, outcome, error, retryAfter } = await extractPage(`https://doi.org/10.1000/${page}`);
        assert.equal(abstract, 'We study indexes.');
        assert.equal(pdf, null);
        assert.equal(outcome, 'found');
        assert.equal(error, null);
        assert.equal(retryAfter, null);
      });
    });
  });

  describe('when the link is a DOI', function () {
    Object.entries({
      'https://doi.org/10.1000/paper': '10.1000%2Fpaper',
      'http://doi.org/10.1000/paper': '10.1000%2Fpaper',
      'https://dx.doi.org/10.1000/paper': '10.1000%2Fpaper',
      'HTTPS://DOI.ORG/10.1000/PaPer': '10.1000%2Fpaper',
      'https://doi.org/10.1000%2Fpaper': '10.1000%2Fpaper',
      'https://doi.org/10.1000/paper?utm_source=dblp#abstract': '10.1000%2Fpaper',
      'https://doi.org/https://doi.org/10.1000/paper': '10.1000%2Fpaper',
      'https://doi.org/10.1000/paper%20': '10.1000%2Fpaper',
      'https://doi.org/10.1000/https://paper': '10.1000%2Fhttps%3A%2F%2Fpaper',
      'https://doi.org/10.48550/arXiv.dataset': '10.48550%2Farxiv.dataset',
      'https://doi.org/10.1000/arXiv.2012.00001': '10.1000%2Farxiv.2012.00001',
      'https://doi.org/doi:10.1000/arXiv.2012.00001': '10.1000%2Farxiv.2012.00001',
      'https://doi.org/doi:10.1000/paper': '10.1000%2Fpaper',
      'https://doi.org//10.1000/paper': '10.1000%2Fpaper',
      'https://doi.org/%2010.1000/paper': '10.1000%2Fpaper',
      'https://doi.org/doi.org/10.1000/paper': '10.1000%2Fpaper',
      'https://doi.org/https:/doi.org/10.1000/paper': '10.1000%2Fpaper',
      'https://doi.org/10.1000/%C3%84B': '10.1000%2F%C3%84b',
      'https://doi.org/10.1000.10/a/b': '10.1000.10%2Fa%2Fb',
      'https://doi.org/10.1002/(SICI)1097-0258(19980815/30)17:15/16%3C1661::AID-SIM968%3E3.0.CO;2-2':
        '10.1002%2F(sici)1097-0258(19980815%2F30)17%3A15%2F16%3C1661%3A%3Aaid-sim968%3E3.0.co%3B2-2',
    }).forEach(([url, id]) => {
      it(`should look up ${url}`, async function () {
        useApis({ openAlex: () => openAlexWork({ location: publishedPdf }) });
        await extract(url, withoutChrome);
        assert.deepEqual(apis.requests.map((request) => request.url), [
          `https://api.openalex.org/works/doi:${id}?select=title,abstract_inverted_index,best_oa_location`,
        ]);
      });
    });

    ['a%23b', 'a%3Fb', 'a%25b', 'a%2523b', 'a%3Cb%3E', 'https://paper'].forEach((suffix) => {
      const link = `https://doi.org/10.1000/${suffix}`;
      [
        link,
        `https://doi.org/${link}`,
        `https://arxiv.org/abs/${link}`,
        `https://doi.org/${encodeURIComponent(link)}`,
        `https://doi.org/https://doi.org/${link}`,
      ].forEach((url) => {
        it(`should look up the whole DOI in ${url}`, async function () {
          useApis({ openAlex: () => openAlexWork({ location: publishedPdf }) });
          await extract(url, withoutChrome);
          const doi = encodeURIComponent(`10.1000/${decodeURIComponent(suffix)}`);
          assert.deepEqual(apis.requests.map((request) => request.url.split('?select')[0]), [
            `https://api.openalex.org/works/doi:${doi}`,
          ]);
        });
      });
    });
  });

  describe('when the link is an arXiv id', function () {
    Object.entries({
      'https://arxiv.org/abs/2012.00001': '2012.00001',
      'http://arxiv.org/abs/2012.00001': '2012.00001',
      'https://www.arxiv.org/abs/2012.00001': '2012.00001',
      'https://export.arxiv.org/abs/2012.00001': '2012.00001',
      'https://arxiv.org/abs/2012.00001/': '2012.00001',
      'https://arxiv.org/abs/2012.00001?context=cs#top': '2012.00001',
      'https://arxiv.org/pdf/2012.00001': '2012.00001',
      'https://arxiv.org/pdf/2012.00001.pdf': '2012.00001',
      'https://arxiv.org/abs/0704.0001': '0704.0001',
      'https://arxiv.org/abs/math/0309136': 'math/0309136',
      'https://arxiv.org/abs/math%2F0309136': 'math/0309136',
      'https://arxiv.org/abs/math.GT/0309136': 'math/0309136',
      'https://arxiv.org/pdf/hep-th/9901001.pdf': 'hep-th/9901001',
      'https://arxiv.org/abs/https://arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/10.48550/arXiv.2012.00001/': '2012.00001',
      'https://doi.org/10.48550/arXiv:2012.00001': '2012.00001',
      'https://doi.org/10.48550/arXiv/2012.00001': '2012.00001',
      'https://doi.org/doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org/arxiv.org/pdf/hep-th/9901001.pdf': 'hep-th/9901001',
      'https://doi.org/https:/arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org//10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/%2010.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/https://10.48550/arXiv.2012.00001': '2012.00001',
      'https://arxiv.org/abs/https:/arxiv.org/abs/2012.00001': '2012.00001',
      'https://arxiv.org/abs/https:/doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://arxiv.org/abs/arXiv:2012.00001': '2012.00001',
      'https://arxiv.org/abs/2012.00001&sa=D': '2012.00001',
      'https://arxiv.org/https://arxiv.org/abs/2012.00001': '2012.00001',
      'https://arxiv.org/https://doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/10.48550//arXiv.2012.00001': '2012.00001',
      'https://doi.org/10.48550/https://arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org/10.48550/arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org/https://www.doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/abs/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/https://arxiv.org/abs/2012.00001': '2012.00001',
      'https://doi.org/https://doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://arxiv.org/abs/https://doi.org/10.48550/arXiv.2012.00001': '2012.00001',
      'https://doi.org/10.48550/ARXIV.2012.00001': '2012.00001',
      'https://dx.doi.org/10.48550%2FarXiv.math%2F0309136': 'math/0309136',
      'https://doi.org/10.48550/arXiv.math.GT/0309136': 'math/0309136',
    }).forEach(([url, id]) => {
      it(`should ask OpenAlex, then arXiv for ${url}`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null }), arxiv: () => arxivPaper() });
        const { abstract, pdf, source } = await extract(url, withoutChrome);
        assert.equal(abstract, 'We study feeds.');
        assert.equal(pdf, `https://arxiv.org/pdf/${id}`);
        assert.equal(source, 'arxiv');
        assert.deepEqual(apis.requests.map((request) => request.url.split('?select')[0]), [
          `https://api.openalex.org/works/doi:10.48550%2Farxiv.${encodeURIComponent(id)}`,
          `https://export.arxiv.org/api/query?id_list=${id}`,
        ]);
      });
    });

    Object.entries({
      'https://arxiv.org/abs/2012.00001v2': ['2012.00001', 'v2'],
      'https://arxiv.org/abs/2012.00001V2': ['2012.00001', 'v2'],
      'https://arxiv.org/pdf/2012.00001v12.pdf': ['2012.00001', 'v12'],
      'https://arxiv.org/abs/math.GT/0309136v1': ['math/0309136', 'v1'],
      'https://doi.org/10.48550/arXiv.2012.00001v2': ['2012.00001', 'v2'],
    }).forEach(([url, [id, version]]) => {
      it(`should ask arXiv, then OpenAlex for ${url}`, async function () {
        useApis({ openAlex: () => openAlexWork(), arxiv: () => arxivPaper({ summary: '' }) });
        const { abstract, pdf, source } = await extract(url, withoutChrome);
        assert.equal(abstract, 'We study indexes.');
        assert.equal(pdf, `https://arxiv.org/pdf/${id}${version}`);
        assert.equal(source, 'openalex');
        assert.deepEqual(apis.requests.map((request) => request.url.split('?select')[0]), [
          `https://export.arxiv.org/api/query?id_list=${id}${version}`,
          `https://api.openalex.org/works/doi:10.48550%2Farxiv.${encodeURIComponent(id)}`,
        ]);
      });
    });

    it('should ask OpenAlex when the arXiv feed is cut short', async function () {
      useApis({ openAlex: () => openAlexWork(), arxiv: () => new Response('<feed><entry>') });
      const { abstract, source } = await extract('https://arxiv.org/abs/2012.00001v2', withoutChrome);
      assert.equal(abstract, 'We study indexes.');
      assert.equal(source, 'openalex');
    });

    it('should ask OpenAlex when the arXiv summary is not plain text', async function () {
      useApis({
        openAlex: () => openAlexWork(),
        arxiv: () => arxivFeed('<entry><title>Paper</title><summary type="xhtml"><p>We study markup.</p></summary></entry>'),
      });
      const { abstract, source } = await extract('https://arxiv.org/abs/2012.00001v2', withoutChrome);
      assert.equal(abstract, 'We study indexes.');
      assert.equal(source, 'openalex');
    });

    it('should not ask arXiv when OpenAlex has the abstract', async function () {
      useApis({ openAlex: () => openAlexWork({ location: publishedPdf }), arxiv: () => arxivPaper() });
      const { abstract, pdf } = await extract('https://arxiv.org/abs/2012.00001', withoutChrome);
      assert.equal(abstract, 'We study indexes.');
      assert.equal(pdf, 'https://arxiv.org/pdf/2012.00001');
      assert.deepEqual(apis.hosts(), ['api.openalex.org']);
    });

    it('should not ask OpenAlex when arXiv has the abstract of the version', async function () {
      useApis({ openAlex: () => openAlexWork(), arxiv: () => arxivPaper() });
      const { abstract } = await extract('https://arxiv.org/abs/2012.00001v2', withoutChrome);
      assert.equal(abstract, 'We study feeds.');
      assert.deepEqual(apis.hosts(), ['export.arxiv.org']);
    });
  });

  describe('when a provider has text for the abstract', function () {
    const lookUpSummary = async (summary, title) => {
      useApis({ openAlex: () => openAlexWork({ index: null }), arxiv: () => arxivPaper({ summary, title }) });
      return extract('https://arxiv.org/abs/2012.00001', withoutChrome);
    };

    Object.entries({
      'Abstract We study labels.': 'We study labels.',
      'ABSTRACT We study labels.': 'We study labels.',
      'ABSTRACT WE STUDY LABELS.': 'WE STUDY LABELS.',
      'Abstract: we study labels.': 'we study labels.',
      'Abstract. We study labels.': 'We study labels.',
      'Abstract—We study labels.': 'We study labels.',
      'Abstract - We study labels.': 'We study labels.',
      'Abstract\nBreast Cancer is studied.': 'Breast Cancer is studied.',
      'Abstract 3D printing is studied.': '3D printing is studied.',
      'AbstractWe study labels.': 'We study labels.',
      'AbstractA new label is studied.': 'A new label is studied.',
      '  We study\n  line\tbreaks. ': 'We study line breaks.',
      'Abstract interpretation is a theory.': 'Abstract interpretation is a theory.',
      'Abstract: Abstract Interpretation is a theory.': 'Abstract Interpretation is a theory.',
      'Abstract-level reasoning helps.': 'Abstract-level reasoning helps.',
      'Abstractive summarization is studied.': 'Abstractive summarization is studied.',
      'ABSTRACTION IS STUDIED.': 'ABSTRACTION IS STUDIED.',
      'We resolve References and Keywords in Related Material.': 'We resolve References and Keywords in Related Material.',
      'No abstract is available for half of the papers we study.': 'No abstract is available for half of the papers we study.',
    }).forEach(([summary, expected]) => {
      it(`should turn ${JSON.stringify(summary)} into ${JSON.stringify(expected)}`, async function () {
        const { abstract } = await lookUpSummary(summary);
        assert.equal(abstract, expected);
      });
    });

    [
      'No abstract available',
      'No abstract is available.',
      'No abstract',
      'Abstract',
      'Abstract: No abstract available.',
      '-',
      ' ',
    ].forEach((placeholder) => {
      it(`should reject the placeholder ${JSON.stringify(placeholder)}`, async function () {
        const { abstract, outcome } = await lookUpSummary(placeholder);
        assert.equal(abstract, null);
        assert.equal(outcome, 'found');
      });
    });

    ['A Paper on Feeds', 'a paper  on feeds.', 'Abstract: A Paper on Feeds'].forEach((summary) => {
      it(`should reject ${JSON.stringify(summary)}, which is the title`, async function () {
        const { abstract, outcome } = await lookUpSummary(summary, 'A Paper\n  on Feeds');
        assert.equal(abstract, null);
        assert.equal(outcome, 'found');
      });
    });

    it('should keep an abstract that contains the title', async function () {
      const { abstract } = await lookUpSummary('Feeds are a format.', 'Feeds');
      assert.equal(abstract, 'Feeds are a format.');
    });

    it('should reject a title that starts with the label', async function () {
      const { abstract } = await lookUpSummary('Abstract Deep Learning', 'Abstract Deep Learning');
      assert.equal(abstract, null);
    });

    it('should reject a label alone when OpenAlex sends no title', async function () {
      useApis({ openAlex: () => openAlexWork({ title: null, index: { Abstract: [0] } }) });
      const { abstract, outcome } = await extract('https://arxiv.org/abs/2012.00001', withoutChrome);
      assert.equal(abstract, null);
      assert.equal(outcome, 'found');
    });

    it('should reject an OpenAlex abstract that is the title', async function () {
      useApis({ openAlex: () => openAlexWork({ title: 'We Study Indexes' }), arxiv: () => arxivPaper() });
      const { abstract, source } = await extract('https://arxiv.org/abs/2012.00001', withoutChrome);
      assert.equal(abstract, 'We study feeds.');
      assert.equal(source, 'arxiv');
    });
  });

  describe('when there is an OpenAlex key', function () {
    const originalKey = process.env.OPENALEX_API_KEY;
    const setKey = (key) => {
      if (key === undefined) delete process.env.OPENALEX_API_KEY;
      else process.env.OPENALEX_API_KEY = key;
    };

    afterEach(function () {
      setKey(originalKey);
    });

    const captureLogs = async (run) => {
      const lines = [];
      const methods = ['log', 'info', 'warn', 'error'];
      const originals = methods.map((method) => console[method]);
      methods.forEach((method) => { console[method] = (...args) => lines.push(format(...args)); });
      try {
        await run();
      } finally {
        methods.forEach((method, i) => { console[method] = originals[i]; });
      }
      return lines.join('\n');
    };
    const lookUpBoth = () => extract('https://arxiv.org/abs/2012.00001', withoutChrome);
    const authorizations = () => apis.requests.map((request) => request.headers.get('authorization'));

    it('should send it only to OpenAlex, in the header, and never log it', async function () {
      setKey('secret-key');
      useApis({ openAlex: () => openAlexWork({ index: null }), arxiv: () => arxivPaper() });
      const logs = await captureLogs(lookUpBoth);
      assert.deepEqual(authorizations(), ['Bearer secret-key', null]);
      apis.requests.forEach((request) => assert.doesNotMatch(request.url, /secret-key/));
      assert.match(logs, /openalex/);
      assert.doesNotMatch(logs, /secret-key/);
    });

    it('should not log a key that cannot be sent', async function () {
      setKey('secret\nkey');
      useApis({ openAlex: () => openAlexWork(), arxiv: () => arxivPaper() });
      const logs = await captureLogs(lookUpBoth);
      assert.match(logs, /openalex lookup failed/);
      assert.doesNotMatch(logs, /secret/);
    });

    [undefined, '', '\n'].forEach((key) => {
      it(`should ask OpenAlex without a key when it is ${JSON.stringify(key)}`, async function () {
        setKey(key);
        useApis({ openAlex: () => openAlexWork() });
        const { abstract } = await lookUpBoth();
        assert.equal(abstract, 'We study indexes.');
        assert.deepEqual(authorizations(), [null]);
      });
    });
  });

  describe('when the link is not looked up', function () {
    [
      'https://doi.org/',
      'https://doi.org/the-identifier/10.1000/paper',
      'https://doi.org/10.1000/',
      'https://doi.org/https://publisher-fixture.org/paper',
      'https://doi.org/10.1000/%E0%A4%A',
      'https://dl.acm.org/doi/10.1145/3292500.3330701',
      'https://notdoi.org/10.1000/paper',
      'https://publisher-fixture.org/?url=https://doi.org/10.1000/paper',
      'https://arxiv.org/list/cs.CL/recent',
      'https://arxiv.org/abs/not-an-id',
      'https://notarxiv.org/abs/2012.00001',
      'https://doi.org/notarxiv.org/abs/2012.00001',
      'https://doi.org/2012.00001',
      'https://arxiv.org/0309136',
      'http://10.1000/paper',
      'not a url',
    ].forEach((url) => {
      it(`should only open ${url}`, async function () {
        await assert.rejects(extract(url, withoutChrome), /Browser was not found/);
        assert.deepEqual(apis.requests, []);
      });
    });
  });

  it('should reject when nothing is found and Chrome cannot be launched', async function () {
    await assert.rejects(extract('https://doi.org/10.1000/paper', withoutChrome), /Browser was not found/);
  });

  it('should return an open copy when Chrome cannot be launched', async function () {
    const location = { version: 'submittedVersion', 'pdf_url': 'https://repository-fixture.org/copy.pdf' };
    useApis({ openAlex: () => openAlexWork({ index: null, location }) });
    const { pdf, outcome } = await extract('https://doi.org/10.1000/paper', withoutChrome);
    assert.equal(pdf, 'https://repository-fixture.org/copy.pdf');
    assert.equal(outcome, 'found');
  });

  it('should return found when Chrome cannot be launched to look for the pdf', async function () {
    useApis({ openAlex: () => openAlexWork() });
    const { abstract, outcome, error } = await extract('https://doi.org/10.1000/paper', withoutChrome);
    assert.equal(abstract, 'We study indexes.');
    assert.equal(outcome, 'found');
    assert.equal(error, null);
  });
});
