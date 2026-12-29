import { promisify } from 'node:util';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import AnonPlugin from 'puppeteer-extra-plugin-anonymize-ua';
import { tidy as htmlTidy } from 'htmltidy2';
import { runAllRules } from './abstractExtractionRules.js';
import { trackDocumentResponse } from './documentResponse.js';
import { OUTCOMES, classifyRefusal, getErrorMessage, parseRetryAfter } from './outcomes.js';
import {
  shouldEnableJavaScript,
  htmlTidyOptions,
  urlWriteRegexMap,
  getRefreshUrl,
  initRequestInterception,
  rewriteUrl,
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

const readPage = async (page, url, { getDocumentResponse, enableJavaScript, skipTidy }) => {
  try {
    const navigationResponse = await page.goto(url, {
      waitUntil: enableJavaScript ? 'networkidle0' : 'domcontentloaded',
    });
    const documentResponse = getDocumentResponse();
    if (!navigationResponse || !documentResponse) throw new Error(`No response from ${url}`);
    console.log(`HTTP status code: ${documentResponse.status}`);

    const refusal = buildRefusal(documentResponse);
    if (refusal) return { result: refusal };

    const finalUrl = documentResponse.url;
    if (shouldEnableMultiRedirect(finalUrl)) return { nextUrl: finalUrl };

    const rawHtml = await navigationResponse.text();
    const html = skipTidy ? rawHtml : await tidyHtml(rawHtml, htmlTidyOptions);
    const { abstract, pdf, error } = await runAllRules(html, page, finalUrl);
    if (error) throw new Error(error);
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

    return {
      result: buildResult({ outcome: OUTCOMES.notAvailable, finalUrl }),
      nextUrl: await getRefreshUrl(page),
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
  const isRewritable = urlWriteRegexMap.some((p) => p.regex.test(url));
  const timeout = getTimeout(url);

  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(timeout);
  page.setDefaultTimeout(timeout);
  await page.setJavaScriptEnabled(enableJavaScript);
  await page.setRequestInterception(true);
  const getDocumentResponse = await trackDocumentResponse(page);
  // Chrome follows a meta refresh even with JavaScript off, which would replace the page while it is read.
  const isPageHeld = () => !enableJavaScript && getDocumentResponse() !== null;
  initRequestInterception(page, enableJavaScript, isRewritable, isPageHeld);

  return readPage(page, url, { getDocumentResponse, enableJavaScript, skipTidy });
};

const followHops = async (browser, url, skipTidy) => {
  let currentUrl = url;
  let shouldSkipTidy = skipTidy;
  let result;

  for (let hops = 0; hops <= MAX_HOPS; hops++) {
    let rewrittenUrl = rewriteUrl(currentUrl);
    while (rewrittenUrl) {
      console.log(`Rewriting ${currentUrl} to ${rewrittenUrl}`);
      currentUrl = rewrittenUrl;
      shouldSkipTidy = true;
      rewrittenUrl = rewriteUrl(currentUrl);
    }

    let nextUrl;
    ({ nextUrl, result } = await visit(browser, currentUrl, shouldSkipTidy));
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

const extract = async (url, { skipTidy = false, launchOptions = {} } = {}) => {
  const browser = await puppeteer.launch({ headless: 'new', ...launchOptions });
  try {
    const extractionResult = await followHops(browser, url, skipTidy);
    console.log('extractionResult: ', extractionResult);
    return extractionResult;
  } finally {
    await browser.close();
  }
};

export {
  extract
};
