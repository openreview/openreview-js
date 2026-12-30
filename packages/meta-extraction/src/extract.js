import { promisify } from 'node:util';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import AnonPlugin from 'puppeteer-extra-plugin-anonymize-ua';
import { tidy as htmlTidy } from 'htmltidy2';
import { runAllRules } from './abstractExtractionRules.js';
import { isAbstract } from './abstractText.js';
import { trackDocument } from './documentResponse.js';
import { buildFinding, lookUpPaper } from './lookup.js';
import { trackNavigation } from './navigation.js';
import { OUTCOMES, classifyRefusal, getErrorMessage, parseRetryAfter } from './outcomes.js';
import { parsePaperLink } from './paperLink.js';
import {
  closeBrowser,
  shouldEnableJavaScript,
  htmlTidyOptions,
  initRequestInterception,
  shouldEnableMultiRedirect,
  getTimeout
} from './helpers.js';

const MAX_HOPS = 3;

puppeteer.use(StealthPlugin());
puppeteer.use(AnonPlugin());

const buildResult = (fields) => ({
  abstract: null,
  pdf: null,
  error: null,
  source: 'scrape',
  retryAfter: null,
  finalUrl: null,
  ...fields,
});

const tidyHtml = promisify(htmlTidy);

const buildRefusal = ({ status, url, retryAfter }) => {
  const outcome = classifyRefusal(status);
  if (!outcome) return null;
  return buildResult({
    outcome,
    error: outcome === OUTCOMES.error ? `HTTP status code: ${status}` : null,
    retryAfter: outcome === OUTCOMES.rateLimited ? parseRetryAfter(retryAfter) : null,
    finalUrl: url,
  });
};

const readPage = async (page, url, { goToLastPage, holdPage, trackedDocument, enableJavaScript, skipTidy }) => {
  const { catchUp, waitForLoad, readBody, getDocumentResponse, getRefreshUrl } = trackedDocument;
  try {
    if (enableJavaScript) await goToLastPage(url);
    else await page.goto(url, { waitUntil: 'domcontentloaded' });
    holdPage();
    // Puppeteer listens on its own session, which can hear of a response first.
    await catchUp();
    const documentResponse = getDocumentResponse();
    if (!documentResponse || page.url().startsWith('chrome-error:')) throw new Error(`No response from ${url}`);
    console.log(`HTTP status code: ${documentResponse.status}`);

    const refusal = buildRefusal(documentResponse);
    if (refusal) return { result: refusal };

    const finalUrl = documentResponse.url;
    if (shouldEnableMultiRedirect(finalUrl)) {
      await waitForLoad();
      return { nextUrl: getRefreshUrl() ?? finalUrl };
    }

    const rawHtml = await readBody();
    const html = skipTidy ? rawHtml : await tidyHtml(rawHtml, htmlTidyOptions);
    const { abstract, pdf, error } = await runAllRules(html, page, finalUrl)
      .catch((ruleError) => ({ error: getErrorMessage(ruleError) }));
    if (abstract || pdf) {
      return {
        result: buildResult({
          abstract: abstract || null,
          pdf: pdf || null,
          outcome: OUTCOMES.found,
          finalUrl,
        }),
      };
    }

    await waitForLoad();
    return {
      result: buildResult({
        outcome: error ? OUTCOMES.error : OUTCOMES.notAvailable,
        error: error ?? null,
        finalUrl,
      }),
      nextUrl: getRefreshUrl(),
    };
  } catch (error) {
    const documentResponse = getDocumentResponse();
    const refusal = documentResponse && buildRefusal(documentResponse);
    return {
      result: refusal ?? buildResult({
        outcome: OUTCOMES.error,
        error: getErrorMessage(error),
        finalUrl: documentResponse?.url ?? null,
      }),
    };
  }
};

const visit = async (browser, url, skipTidy) => {
  console.log(`Extracting abstract from ${url}`);
  const enableJavaScript = shouldEnableJavaScript(url);
  const timeout = getTimeout(url);

  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(timeout);
  page.setDefaultTimeout(timeout);
  await page.setJavaScriptEnabled(enableJavaScript);
  await page.setRequestInterception(true);
  const trackedDocument = await trackDocument(page);
  const goToLastPage = trackNavigation(page);
  let isLoaded = false;
  const holdPage = () => { isLoaded = true; };
  // A page that navigates away while it is read gives a mix of two pages, and Chrome follows a refresh even with JavaScript off.
  const isPageHeld = () => isLoaded || (!enableJavaScript && trackedDocument.getDocumentResponse() !== null);
  initRequestInterception(page, enableJavaScript, isPageHeld);

  return readPage(page, url, { goToLastPage, holdPage, trackedDocument, enableJavaScript, skipTidy });
};

const followHops = async (browser, url, skipTidy) => {
  let currentUrl = url;
  let shouldSkipTidy = skipTidy;
  let result = null;

  for (let hops = 0; hops <= MAX_HOPS; hops++) {
    const { result: pageResult, nextUrl } = await visit(browser, currentUrl, shouldSkipTidy).catch((error) => {
      if (!result) throw error;
      return { result };
    });
    // A refresh to a download or a broken page says nothing about the page that sent us there.
    const isFailedRefresh = result && pageResult?.outcome === OUTCOMES.error;
    if (pageResult && !isFailedRefresh) result = pageResult;
    if (!nextUrl) return result;

    console.log(`Redirecting to ${nextUrl}`);
    currentUrl = nextUrl;
    shouldSkipTidy = true;
  }

  return result ?? buildResult({
    outcome: OUTCOMES.error,
    error: `Too many redirects from ${url}`,
    finalUrl: currentUrl,
  });
};

const scrape = async (url, { skipTidy, launchOptions }) => {
  const browser = await puppeteer.launch({
    headless: 'new',
    downloadBehavior: { policy: 'deny' },
    ...launchOptions,
    // HTTPS-First mode blocks sites that only answer over http, and shows its own error page over a page that is held.
    // OmniboxEverywhere puts an icon in the macOS menu bar for every browser, headless or not.
    args: ['--disable-features=HttpsFirstBalancedModeAutoEnable,OmniboxEverywhere', ...(launchOptions.args ?? [])],
  });
  try {
    return await followHops(browser, url, skipTidy);
  } finally {
    await closeBrowser(browser);
  }
};

const dropFalseAbstract = (scraped, titles) => {
  if (!scraped.abstract || isAbstract(scraped.abstract, titles)) return scraped;
  return { ...scraped, abstract: null, outcome: scraped.pdf ? scraped.outcome : OUTCOMES.notAvailable };
};

const scrapeMissing = async (url, options, found) => {
  try {
    return dropFalseAbstract(await scrape(url, options), found.titles);
  } catch (error) {
    if (!found.abstract && !found.pdf && !found.openCopy && !found.rateLimit) throw error;
    console.log(`Could not open ${url}: ${getErrorMessage(error)}`);
    return buildResult();
  }
};

const extractPaper = async (paper, url, options) => {
  const found = await lookUpPaper(paper);
  const isComplete = found.abstract && found.pdf;
  const scraped = isComplete ? buildResult() : await scrapeMissing(paper.pageUrl ?? url, options, found);
  const abstract = found.abstract ?? buildFinding(scraped.abstract, scraped.source);
  const pdf = found.pdf ?? buildFinding(scraped.pdf, scraped.source) ?? found.openCopy;
  if (!abstract && !pdf) {
    if (!found.rateLimit) return scraped;
    return buildResult({ ...found.rateLimit, outcome: OUTCOMES.rateLimited, finalUrl: scraped.finalUrl });
  }
  return buildResult({
    abstract: abstract?.value ?? null,
    pdf: pdf?.value ?? null,
    outcome: OUTCOMES.found,
    source: (abstract ?? pdf).source,
    finalUrl: scraped.finalUrl,
  });
};

const extract = async (url, { skipTidy = false, launchOptions = {} } = {}) => {
  const options = { skipTidy, launchOptions };
  const paper = parsePaperLink(url);
  const extractionResult = paper ? await extractPaper(paper, url, options) : await scrape(url, options);
  console.log('extractionResult: ', extractionResult);
  return extractionResult;
};

export {
  extract
};
