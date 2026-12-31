import assert from 'assert';
import { format } from 'node:util';
import { extract } from '../src/extract.js';
import { arxivFeed, arxivPaper, openAlexWork, stubApis } from './fixtures/fakeApis.js';
import { redirectTo, startFakeWeb } from './fixtures/fakeWeb.js';

const page = ({ abstract, pdf, title } = {}) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Paper</title>
${title ? `<meta name="citation_title" content="${title}">` : ''}
${abstract ? `<meta name="citation_abstract" content="${abstract}">` : ''}
${pdf ? `<meta name="citation_pdf_url" content="${pdf}">` : ''}
</head><body><p>Paper</p></body></html>`;

const longTitle = 'A Paper on Indexes and on Every Other Structure That Makes a Search Fast';
const pagesReadInOrder = {
  'www.jstage.jst.go.jp/article/1': '<div class="section-title">Abstract</div><p>We study brevity.</p>',
  'eprint.iacr.org/2023/1': '<h5>Abstract</h5><p>We study brevity.</p>',
};
const pagesWithLongTitle = {
  ...pagesReadInOrder,
  'link.springer.com/chapter/1': '<div id="Abs1-content"><p>We study brevity.</p></div>',
  'aclanthology.org/1/': '<div class="acl-abstract">We study brevity.</div>',
  'papers.neurips.cc/paper/1': '<h4>Abstract</h4><p>We study brevity.</p>',
  'onlinelibrary.wiley.com/doi/1': '<section class="article-section__abstract"><p>We study brevity.</p></section>',
  'www.mdpi.com/1': '<section class="html-abstract"><div class="html-p">We study brevity.</div></section>',
  'www.ijcai.org/proceedings/1': '<div class="article__abstract">We study brevity.</div>',
  'academic.oup.com/article/1': '<section class="abstract"><p class="chapter-para">We study brevity.</p><p>Topic: indexes</p></section>',
  'content.iospress.com/articles/1': '<div data-abstract="We study brevity."></div>',
};

const pagesWithDescription = {
  'a note': [{ abstract: 'No abstract available' }, '', null],
  'a title longer than it': [{ abstract: longTitle }, '', null],
  'a title once it is cleaned': [{ abstract: `${longTitle} References 1. Paper` }, '', null],
  'a heading': [{}, '<h2 id="abstract">Abstract</h2>', 'We study what a page says about itself.'],
  'a blank text': [{ abstract: ' ' }, '', 'We study what a page says about itself.'],
  'a label in markup': [{ abstract: '<p>Abstract</p>' }, '', 'We study what a page says about itself.'],
  'two labels': [{}, '<div class="abstract"><h2>Abstract</h2> <h3>Abstract</h3></div>', 'We study what a page says about itself.'],
  'a dash': [{ abstract: '-' }, '', 'We study what a page says about itself.'],
  'a label in brackets': [{}, '<h2 id="abstract">[Abstract]</h2>', 'We study what a page says about itself.'],
  'a label and keywords': [{}, '<div class="abstract"><h2>Abstract</h2>\n<p>Keywords: indexes, search</p></div>', 'We study what a page says about itself.'],
  'a note and the same text': [
    { abstract: 'We study what a page says about itself.' },
    '<div class="abstract">No abstract available</div>',
    'We study what a page says about itself.',
  ],
};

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
        ...Object.fromEntries(Object.entries(pagesWithLongTitle).flatMap(([address, body]) => [
          [`doi.org/10.1000/${address}`, redirectTo(`https://${address}`)],
          [address, { body: page({ abstract: longTitle }).replace('<p>Paper</p>', body) }],
        ])),
        ...Object.fromEntries(Object.values(pagesWithDescription).flatMap(([metas, body], i) => [
          [`doi.org/10.1000/description-${i}`, redirectTo(`https://paper-fixture.org/description-${i}`)],
          [`paper-fixture.org/description-${i}`, {
            body: page(metas)
              .replace('</head>', '<meta name="description" content="We study what a page says about itself."></head>')
              .replace('<p>Paper</p>', body),
          }],
        ])),
        ...Object.fromEntries(Object.entries(pagesReadInOrder).flatMap(([address, body]) => [
          [`doi.org/10.1000/${address}/placeholder`, redirectTo(`https://${address}/placeholder`)],
          [`${address}/placeholder`, { body: page({ abstract: 'No abstract available' }).replace('<p>Paper</p>', body) }],
          [`${address}/short`, { body: page({ abstract: 'We study.' }).replace('<p>Paper</p>', body) }],
        ])),
        'doi.org/10.1000/paper': redirectTo('https://paper-fixture.org/paper'),
        'paper-fixture.org/paper': { body: page({ abstract: 'We study pages.', pdf: 'https://paper-fixture.org/paper.pdf' }) },
        'doi.org/10.1000/%23%3Cpaper%3E%3F': redirectTo('https://paper-fixture.org/encoded'),
        'paper-fixture.org/encoded': { body: page({ abstract: 'We study encoding.' }) },
        'doi.org/10.1000/abstract-only': redirectTo('https://paper-fixture.org/abstract-only'),
        'paper-fixture.org/abstract-only': { body: page({ abstract: 'We study pages.' }) },
        'doi.org/10.1000/plain': redirectTo('https://paper-fixture.org/plain'),
        'paper-fixture.org/plain': { body: page() },
        'doi.org/10.1000/title': redirectTo('https://paper-fixture.org/title'),
        'paper-fixture.org/title': { body: page({ abstract: 'A paper on indexes.' }) },
        'doi.org/10.1000/title-with-two-labels': redirectTo('https://paper-fixture.org/title-with-two-labels'),
        'paper-fixture.org/title-with-two-labels': { body: page({ abstract: 'Abstract Abstract A Paper on Indexes' }) },
        'doi.org/10.1000/own-title': redirectTo('https://paper-fixture.org/own-title'),
        'paper-fixture.org/own-title': { body: page({ abstract: 'A Paper on Pages', title: 'A paper on pages' }) },
        'doi.org/10.1000/title-and-abstract': redirectTo('https://paper-fixture.org/title-and-abstract'),
        'paper-fixture.org/title-and-abstract': {
          body: page({ abstract: 'We study brevity.' }).replace('</head>', '<meta name="description" content="A Paper on Indexes"></head>'),
        },
        'doi.org/10.1000/acm': redirectTo('https://dl.acm.org/doi/10.1000/acm'),
        'dl.acm.org/doi/10.1000/acm': {
          body: `<html><head><meta name="DCTERMS.Abstract" content="No abstract available"></head><body>
<a title="PDF" href="/doi/pdf/10.1000/acm">PDF</a><div class="abstract">We study general rules.</div></body></html>`,
        },
        'doi.org/10.1000/acm-without-abstract': redirectTo('https://dl.acm.org/doi/10.1000/acm-without-abstract'),
        'dl.acm.org/doi/10.1000/acm-without-abstract': {
          body: `<html><head><meta name="DCTERMS.Abstract" content="No abstract available"></head><body>
<a title="PDF" href="/doi/pdf/10.1000/acm">PDF</a></body></html>`,
        },
        'doi.org/10.1000/blank-with-pdf': redirectTo('https://www.jstage.jst.go.jp/article/3'),
        'www.jstage.jst.go.jp/article/3': {
          body: page({ abstract: ' ', pdf: 'https://www.jstage.jst.go.jp/article/3/_pdf' })
            .replace('</head>', '<meta name="description" content="Access full-text academic articles."></head>'),
        },
        'doi.org/10.1000/iospress-note': redirectTo('https://content.iospress.com/articles/2'),
        'content.iospress.com/articles/2': {
          body: page().replace('</head>', '<meta name="description" content="A publisher of journals."></head>')
            .replace('<p>Paper</p>', '<div data-abstract="No abstract"></div>'),
        },
        ...Object.fromEntries(Object.entries({
          'dl.acm.org/doi/blank': '<meta name="DCTERMS.Abstract" content=" "></head><body><a title="PDF" href="/blank.pdf">PDF</a><div class="abstractInFull">We study blanks.</div>',
          'www.sciencedirect.com/science/article/blank': '<meta name="citation_abstract" content="Abstract"><meta name="citation_pdf_url" content="/blank.pdf"></head><body><div class="abstract">We study blanks.</div>',
        }).flatMap(([address, html]) => [
          [`doi.org/10.1000/${address}`, redirectTo(`https://${address}`)],
          [address, { body: `<html><head><title>Paper</title>${html}</body></html>` }],
        ])),
        'doi.org/10.1000/blank': redirectTo('https://www.jstage.jst.go.jp/article/4'),
        'www.jstage.jst.go.jp/article/4': {
          body: page({ abstract: ' ' }).replace('</head>', '<meta name="description" content="Access full-text academic articles."></head>'),
        },
        'doi.org/10.1000/description-only': redirectTo('https://www.jstage.jst.go.jp/article/5'),
        'www.jstage.jst.go.jp/article/5': {
          body: page().replace('</head>', '<meta name="description" content="We study descriptions."></head>'),
        },
        ...Object.fromEntries(Object.entries({
          'paper-fixture.org/short-tag': page({ abstract: 'We study.' }),
          'paper-fixture.org/short-element': page().replace('<p>Paper</p>', '<div class="abstract">We study.</div>'),
          'dl.acm.org/short-tag': page({ abstract: 'We study.' }),
        }).flatMap(([address, body]) => [
          [`doi.org/10.1000/${address}`, redirectTo(`https://${address}`)],
          [address, { body: body.replace('</head>', '<meta name="description" content="Access full-text academic articles."></head>') }],
        ])),
        'doi.org/10.1000/pdf-only': redirectTo('https://www.jstage.jst.go.jp/article/6'),
        'www.jstage.jst.go.jp/article/6': {
          body: page({ pdf: 'https://www.jstage.jst.go.jp/article/6/_pdf' }).replace('<p>Paper</p>', '<div class="abstract">Abstracts of this issue</div>'),
        },
        'www.mdpi.com/empty-formula': {
          body: page({ abstract: '<inline-formula></inline-formula>', pdf: 'https://www.mdpi.com/empty-formula/pdf' })
            .replace('</head>', '<meta name="description" content="We study the general rules that every page falls back to."></head>'),
        },
        'doi.org/10.1000/site-description': redirectTo('https://www.jstage.jst.go.jp/article/2'),
        'www.jstage.jst.go.jp/article/2': {
          body: page({ abstract: 'No abstract available', pdf: 'https://www.jstage.jst.go.jp/article/2/_pdf' })
            .replace('</head>', '<meta name="description" content="Access full-text academic articles."></head>'),
        },
        'doi.org/10.1000/two-labels': redirectTo('https://paper-fixture.org/two-labels'),
        'paper-fixture.org/two-labels': {
          body: '<html><body><div class="abstract"><h2>Abstract</h2> <p>Abstract. We study labels.</p></div></body></html>',
        },
        'doi.org/10.1000/site-title': redirectTo('https://paper-fixture.org/site-title'),
        'paper-fixture.org/site-title': {
          body: '<html><head><title>A Paper on Pages | Publisher</title><meta name="description" content="A Paper on Pages"></head></html>',
        },
        'doi.org/10.1000/og-title': redirectTo('https://paper-fixture.org/og-title'),
        'paper-fixture.org/og-title': {
          body: '<html><head><title>Publisher</title><meta name="og:title" content="A Paper on Pages"><meta name="description" content="A Paper on Pages"></head></html>',
        },
        'doi.org/10.1000/og-property-title': redirectTo('https://paper-fixture.org/og-property-title'),
        'paper-fixture.org/og-property-title': {
          body: '<html><head><title>Publisher</title><meta property="og:title" content="A Paper on Pages"><meta name="description" content="A Paper on Pages"></head></html>',
        },
        'doi.org/10.1000/dc-title': redirectTo('https://paper-fixture.org/dc-title'),
        'paper-fixture.org/dc-title': {
          body: '<html><head><title>Publisher</title><meta name="DC.Title" content="A Paper on Pages"><meta name="description" content="A Paper on Pages"></head></html>',
        },
        'doi.org/10.1000/untidy': redirectTo('https://ieeexplore.ieee.org/document/3/'),
        'ieeexplore.ieee.org/document/3/': {
          body: `<!DOCTYPE html><html><head><title>Paper</title></head><body>
<p>xplGlobal.document.metadata={"abstract":"Reading & writing.","pdfPath":"/iel7/3.pdf"}</p></body></html>`,
        },
        'doi.org/10.1000/quoted-title': redirectTo('https://paper-fixture.org/quoted-title'),
        'paper-fixture.org/quoted-title': { body: page({ abstract: '“Why Trust You?”: Explaining Classifiers' }) },
        'doi.org/10.1000/clipped-title': redirectTo('https://paper-fixture.org/clipped-title'),
        'paper-fixture.org/clipped-title': { body: page({ abstract: 'Extracting Keywords from Text' }) },
        'doi.org/10.1000/marked-up-title': redirectTo('https://paper-fixture.org/marked-up-title'),
        'paper-fixture.org/marked-up-title': { body: page({ abstract: 'Fast k-means &amp; friends' }) },
        'doi.org/10.1000/placeholder-with-keywords': redirectTo('https://paper-fixture.org/placeholder-with-keywords'),
        'paper-fixture.org/placeholder-with-keywords': {
          body: '<html><body><div class="abstract"><h2>Abstract</h2><p>No abstract available.</p><p>Keywords: indexes</p></div></body></html>',
        },
        'doi.org/10.1000/title-with-references': redirectTo('https://paper-fixture.org/title-with-references'),
        'paper-fixture.org/title-with-references': { body: page({ abstract: 'A Paper on Indexes References 1. Paper' }) },
        'doi.org/10.1000/placeholder-in-markup': redirectTo('https://paper-fixture.org/placeholder-in-markup'),
        'paper-fixture.org/placeholder-in-markup': { body: page({ abstract: '&lt;p&gt;No abstract available.&lt;/p&gt;' }) },
        'doi.org/10.1000/title-and-pdf': redirectTo('https://paper-fixture.org/title-and-pdf'),
        'paper-fixture.org/title-and-pdf': { body: page({ abstract: 'A Paper on Indexes', pdf: 'https://paper-fixture.org/title.pdf' }) },
        'doi.org/10.1000/placeholder': redirectTo('https://paper-fixture.org/placeholder'),
        'paper-fixture.org/placeholder': { body: page({ abstract: 'Abstract not available' }) },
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

    ['title', 'title-with-references', 'title-with-two-labels', 'placeholder', 'placeholder-with-keywords', 'placeholder-in-markup'].forEach((name) => {
      it(`should return not_available for a ${name}, which the page gives as its abstract`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null }) });
        assert.deepEqual(await extractPage(`https://doi.org/10.1000/${name}`), {
          abstract: null,
          pdf: null,
          error: null,
          outcome: 'not_available',
          source: 'scrape',
          retryAfter: null,
          finalUrl: `https://paper-fixture.org/${name}`,
        });
      });
    });

    Object.entries({
      'quoted-title': '“Why Trust You?”: Explaining Classifiers',
      'clipped-title': 'Extracting Keywords from Text',
      'marked-up-title': 'Fast <i>k</i>-means &amp; friends',
    }).forEach(([name, title]) => {
      it(`should recognize the ${name}, which the page gives as its abstract`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null, title }) });
        const { abstract, outcome } = await extractPage(`https://doi.org/10.1000/${name}`);
        assert.equal(abstract, null);
        assert.equal(outcome, 'not_available');
      });
    });

    ['own-title', 'site-title', 'og-title', 'og-property-title', 'dc-title'].forEach((name) => {
      it(`should recognize the ${name} of a page OpenAlex does not know, which the page gives as its abstract`, async function () {
        const { abstract, outcome } = await extractPage(`https://doi.org/10.1000/${name}`);
        assert.equal(abstract, null);
        assert.equal(outcome, 'not_available');
      });
    });

    Object.entries({ 'own-title': 'A Paper on Pages', placeholder: 'not available' }).forEach(([name, expected]) => {
      it(`should still return the ${name} of a page that is not looked up`, async function () {
        const { abstract } = await extractPage(`https://paper-fixture.org/${name}`);
        assert.equal(abstract, expected);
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

    it('should read the abstract next to a longer title', async function () {
      useApis({ openAlex: () => openAlexWork({ index: null }) });
      const { abstract } = await extractPage('https://doi.org/10.1000/title-and-abstract');
      assert.equal(abstract, 'We study brevity.');
    });

    Object.keys(pagesWithLongTitle).forEach((address) => {
      it(`should read the abstract next to a longer title on ${address}`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null, title: longTitle }) });
        const { abstract } = await extractPage(`https://doi.org/10.1000/${address}`);
        assert.equal(abstract, 'We study brevity.');
      });
    });

    Object.keys(pagesReadInOrder).forEach((address) => {
      it(`should read the abstract next to a placeholder on ${address}`, async function () {
        const { abstract } = await extractPage(`https://doi.org/10.1000/${address}/placeholder`);
        assert.equal(abstract, 'We study brevity.');
      });

      it(`should still return the citation_abstract before a longer abstract on ${address}`, async function () {
        const { abstract } = await extractPage(`https://${address}/short`);
        assert.equal(abstract, 'We study.');
      });
    });

    Object.entries({ acm: 'We study general rules.', 'acm-without-abstract': null }).forEach(([name, expected]) => {
      it(`should keep the pdf of a site and look for the abstract elsewhere on its page for ${name}`, async function () {
        const { abstract, pdf, outcome } = await extractPage(`https://doi.org/10.1000/${name}`);
        assert.equal(abstract, expected);
        assert.equal(pdf, 'https://dl.acm.org/doi/pdf/10.1000/acm');
        assert.equal(outcome, 'found');
      });
    });

    Object.entries(pagesWithDescription).forEach(([name, [, , expected]], i) => {
      it(`should ${expected ? 'use' : 'not use'} the description of a page next to ${name}`, async function () {
        useApis({ openAlex: () => openAlexWork({ index: null, title: longTitle }) });
        const { abstract, outcome } = await extractPage(`https://doi.org/10.1000/description-${i}`);
        assert.equal(abstract, expected);
        assert.equal(outcome, expected ? 'found' : 'not_available');
      });
    });

    Object.entries({
      blank: [null, null, 'not_available'],
      'description-only': ['We study descriptions.', null, 'found'],
      'pdf-only': [null, 'https://www.jstage.jst.go.jp/article/6/_pdf', 'found'],
    }).forEach(([name, [expectedAbstract, expectedPdf, expectedOutcome]]) => {
      it(`should read what a page with a site rule gives for ${name}`, async function () {
        const { abstract, pdf, outcome } = await extractPage(`https://doi.org/10.1000/${name}`);
        assert.equal(abstract, expectedAbstract);
        assert.equal(pdf, expectedPdf);
        assert.equal(outcome, expectedOutcome);
      });
    });

    ['paper-fixture.org/short-tag', 'paper-fixture.org/short-element', 'dl.acm.org/short-tag'].forEach((address) => {
      it(`should prefer the abstract of ${address} to a longer description`, async function () {
        const { abstract } = await extractPage(`https://doi.org/10.1000/${address}`);
        assert.equal(abstract, 'We study.');
      });
    });

    it('should not take the description of a site for the abstract IOS Press says is missing', async function () {
      const { abstract, outcome } = await extractPage('https://doi.org/10.1000/iospress-note');
      assert.equal(abstract, null);
      assert.equal(outcome, 'not_available');
    });

    ['dl.acm.org/doi/blank', 'www.sciencedirect.com/science/article/blank'].forEach((address) => {
      it(`should read the abstract next to a blank one on ${address}`, async function () {
        const { abstract, pdf } = await extractPage(`https://doi.org/10.1000/${address}`);
        assert.equal(abstract, 'We study blanks.');
        assert.equal(pdf, `https://${address.split('/')[0]}/blank.pdf`);
      });
    });

    it('should not look for another abstract on a page that is not looked up', async function () {
      const { abstract, pdf } = await extractPage('https://www.mdpi.com/empty-formula');
      assert.equal(abstract, null);
      assert.equal(pdf, 'https://www.mdpi.com/empty-formula/pdf');
    });

    Object.entries({ 'site-description': 2, 'blank-with-pdf': 3 }).forEach(([name, article]) => {
      it(`should not take the description of a site for the abstract of ${name}`, async function () {
        const { abstract, pdf, outcome } = await extractPage(`https://doi.org/10.1000/${name}`);
        assert.equal(abstract, null);
        assert.equal(pdf, `https://www.jstage.jst.go.jp/article/${article}/_pdf`);
        assert.equal(outcome, 'found');
      });
    });

    it('should keep an abstract that the page labels twice', async function () {
      const { abstract } = await extractPage('https://doi.org/10.1000/two-labels');
      assert.equal(abstract, 'Abstract. We study labels.');
    });

    it('should keep the pdf next to a title, which the page gives as its abstract', async function () {
      useApis({ openAlex: () => openAlexWork({ index: null }) });
      const { abstract, pdf, outcome } = await extractPage('https://doi.org/10.1000/title-and-pdf');
      assert.equal(abstract, null);
      assert.equal(pdf, 'https://paper-fixture.org/title.pdf');
      assert.equal(outcome, 'found');
    });

    it('should compare a title that starts with Abstract, which the page gives as its abstract', async function () {
      useApis({ openAlex: () => openAlexWork({ index: null, title: 'Abstract: A Paper on Indexes' }) });
      const { abstract } = await extractPage('https://doi.org/10.1000/title');
      assert.equal(abstract, null);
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
      'ABSTRACT In China, we study labels.': 'In China, we study labels.',
      'Abstract: we study labels.': 'we study labels.',
      'Abstract. We study labels.': 'We study labels.',
      'Abstract—We study labels.': 'We study labels.',
      'Abstract–We study labels.': 'We study labels.',
      'Abstract - We study labels.': 'We study labels.',
      'Abstract\nBreast Cancer is studied.': 'Breast Cancer is studied.',
      '  We study\n  line\tbreaks. ': 'We study line breaks.',
      'Abstract interpretation is a theory.': 'Abstract interpretation is a theory.',
      'Abstract Meaning Representation (AMR) is a formalism.': 'Abstract Meaning Representation (AMR) is a formalism.',
      'Abstract-level reasoning helps.': 'Abstract-level reasoning helps.',
      'Abstract Background: Cancer is common.': 'Background: Cancer is common.',
      'Abstract Recently, large models have grown.': 'Recently, large models have grown.',
      'Abstract Large Language Models have grown.': 'Large Language Models have grown.',
      'Abstract In China, we study labels.': 'In China, we study labels.',
      'Abstract COVID-19 is studied.': 'COVID-19 is studied.',
      'Abstract 3D printing is studied.': '3D printing is studied.',
      'Abstract- We study labels.': 'We study labels.',
      'Abstract-We study labels.': 'We study labels.',
      'Abstract Abstract. We study labels.': 'We study labels.',
      'Abstract: Abstract Interpretation is a theory.': 'Abstract Interpretation is a theory.',
      '[Abstract. We study labels.]': '[Abstract. We study labels.]',
      'Abstract: Abstract Machine models are studied.': 'Abstract Machine models are studied.',
      'ABSTRACT interpretation is a theory.': 'ABSTRACT interpretation is a theory.',
      'ABSTRACT INTERPRETATION IS A THEORY.': 'ABSTRACT INTERPRETATION IS A THEORY.',
      'ABSTRACT  SYNTAX TREES ARE STUDIED.': 'ABSTRACT SYNTAX TREES ARE STUDIED.',
      'ABSTRACT WE STUDY LABELS.': 'WE STUDY LABELS.',
      'ABSTRACT-We study labels.': 'We study labels.',
      'ABSTRACT Interpretation is a theory.': 'ABSTRACT Interpretation is a theory.',
      'ABSTRACTWe study labels.': 'We study labels.',
      'AbstractWe study labels.': 'We study labels.',
      'Abstract-Interpretation-based analyzers are sound.': 'Abstract-Interpretation-based analyzers are sound.',
      'Abstractive summarization is studied.': 'Abstractive summarization is studied.',
      'ABSTRACTION IS STUDIED.': 'ABSTRACTION IS STUDIED.',
      'Abstract--We study labels.': 'We study labels.',
      'Abstract -- We study labels.': 'We study labels.',
      'Abstract -We study labels.': 'We study labels.',
      'Abstract | We study labels.': 'We study labels.',
      'Abstract “Big data” is studied.': '“Big data” is studied.',
      'Abstract- and object-level reasoning differ.': 'Abstract- and object-level reasoning differ.',
      'Abstract Machine learning is studied.': 'Machine learning is studied.',
      'Abstract Domain adaptation is studied.': 'Domain adaptation is studied.',
      'Abstract Interpretation is a theory.': 'Abstract Interpretation is a theory.',
      'Abstract Artificial intelligence is studied.': 'Artificial intelligence is studied.',
      ...Object.fromEntries([
        'Algebra', 'Art', 'Data Types', 'Interpreters', 'Reasoning', 'Rewriting', 'State Machines', 'Visual Reasoning',
      ].map((term) => [`Abstract ${term} and proofs are studied.`, `Abstract ${term} and proofs are studied.`])),
      'Abstract Argumentation frameworks are graphs.': 'Abstract Argumentation frameworks are graphs.',
      'Abstract Syntax Trees represent programs.': 'Abstract Syntax Trees represent programs.',
      'We resolve References and Keywords in Related Material.': 'We resolve References and Keywords in Related Material.',
      'We study papers with no abstract available.': 'We study papers with no abstract available.',
      'No abstract is available\nfor half of the papers.': 'No abstract is available for half of the papers.',
      '... We study ellipses.': '... We study ellipses.',
      'No abstract is available for half of the papers we study.': 'No abstract is available for half of the papers we study.',
    }).forEach(([summary, expected]) => {
      it(`should turn ${JSON.stringify(summary)} into ${JSON.stringify(expected)}`, async function () {
        const { abstract } = await lookUpSummary(summary);
        assert.equal(abstract, expected);
      });
    });

    [
      'No abstract available',
      'No abstract available.',
      'Abstract not available',
      'Abstract is not available.',
      'No abstract',
      'N/A',
      'Abstract',
      'No abstract is available for this article.',
      '[No abstract available]',
      'There is no abstract available.',
      'No abstract provided.',
      'Abstract\n  No abstract available\n  Keywords\n  indexes',
      'No abstract available.\nKeywords: indexes',
      'Abstract unavailable',
      'Abstract: Not available',
      'Abstract Not Available',
      'An abstract is not available for this content so a preview has been provided. Please use the Get access link above.',
      'The abstract is not available.',
      'No abstract was provided.',
      'No abstracts available',
      'No Abstract Found',
      'This article has no abstract.',
      'This article does not have an abstract.',
      'An abstract for this article is not available.',
      'An abstract is not available for this content. As you have access to this content, full HTML content is provided.',
      'No abstract is currently available.',
      'Abstract is missing.',
      '&lt;p&gt;No abstract available&lt;/p&gt;',
      '-',
      '.',
      ' ',
    ].forEach((placeholder) => {
      it(`should reject the placeholder ${JSON.stringify(placeholder)}`, async function () {
        const { abstract, outcome } = await lookUpSummary(placeholder);
        assert.equal(abstract, null);
        assert.equal(outcome, 'found');
      });
    });

    ['A Paper on Feeds', 'a paper  on feeds.', 'Abstract: A Paper on Feeds', 'Abstract Abstract. A Paper on Feeds'].forEach((summary) => {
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

    it('should clean text with many unclosed tags quickly', async function () {
      useApis({ openAlex: () => openAlexWork({ index: { ['<'.repeat(200_000)]: [0], We: [1], 'study.': [2] } }) });
      const startTime = performance.now();
      const { abstract } = await extract('https://arxiv.org/abs/2012.00001', withoutChrome);
      assert.match(abstract, /We study\.$/);
      assert.ok(performance.now() - startTime < 5000);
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
