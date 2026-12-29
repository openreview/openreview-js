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

const readPage = async (page, url, { enableJavaScript, skipTidy }) => {
  const getDocumentResponse = await trackDocumentResponse(page);
  let documentResponse = null;
  let result;

  try {
    const navigationResponse = await page.goto(url, {
      waitUntil: enableJavaScript ? 'networkidle0' : 'domcontentloaded',
    });
    documentResponse = getDocumentResponse();
    if (!navigationResponse || !documentResponse) throw new Error(`No response from ${url}`);
    console.log(`HTTP status code: ${documentResponse.status}`);

    const refusal = buildRefusal(documentResponse);
    if (refusal) return refusal;

    const finalUrl = documentResponse.url;
    if (shouldEnableMultiRedirect(finalUrl)) return { nextUrl: finalUrl };

    const rawHtml = await navigationResponse.text();
    const html = skipTidy ? rawHtml : await tidyHtml(rawHtml, htmlTidyOptions);
    const { abstract, pdf, error } = await runAllRules(html, page, finalUrl);
    if (error) throw new Error(error);

    result = buildResult({
      abstract: abstract || null,
      pdf: pdf || null,
      outcome: abstract || pdf ? OUTCOMES.found : OUTCOMES.notAvailable,
      finalUrl,
    });
  } catch (error) {
    result = buildResult({
      outcome: OUTCOMES.error,
      error: getErrorMessage(error),
      finalUrl: getDocumentResponse()?.url ?? null,
    });
  }

  // A meta refresh can replace the page after page.goto() resolves, while it is being read.
  const latestResponse = getDocumentResponse();
  if (!latestResponse) return result;
  const lateRefusal = buildRefusal(latestResponse);
  if (lateRefusal) return lateRefusal;

  const wasReplaced = documentResponse && latestResponse !== documentResponse;
  const isResultUsable = latestResponse.url === documentResponse?.url && result.outcome !== OUTCOMES.error;
  return wasReplaced && !isResultUsable ? { nextUrl: latestResponse.url } : result;
};

const visit = async (url, { skipTidy, launchOptions }) => {
  console.log(`Extracting abstract from ${url}`);
  const enableJavaScript = shouldEnableJavaScript(url);
  const isRewritable = urlWriteRegexMap.some((p) => p.regex.test(url));

  const browserInstance = await puppeteer.launch({ headless: 'new', ...launchOptions });
  try {
    const page = await browserInstance.newPage();
    const timeout = getTimeout(url);
    page.setDefaultNavigationTimeout(timeout);
    page.setDefaultTimeout(timeout);
    await page.setJavaScriptEnabled(enableJavaScript);
    await page.setRequestInterception(true);
    initRequestInterception(page, enableJavaScript, isRewritable);
    return await readPage(page, url, { enableJavaScript, skipTidy });
  } finally {
    await browserInstance.close();
  }
};

const followHops = async (url, { skipTidy, launchOptions }) => {
  let currentUrl = url;
  let shouldSkipTidy = skipTidy;

  for (let hops = 0; hops <= MAX_HOPS; hops++) {
    let rewrittenUrl = rewriteUrl(currentUrl);
    while (rewrittenUrl) {
      console.log(`Rewriting ${currentUrl} to ${rewrittenUrl}`);
      currentUrl = rewrittenUrl;
      shouldSkipTidy = true;
      rewrittenUrl = rewriteUrl(currentUrl);
    }

    const { nextUrl, ...result } = await visit(currentUrl, { skipTidy: shouldSkipTidy, launchOptions });
    if (!nextUrl) return result;

    console.log(`Redirecting to ${nextUrl}`);
    currentUrl = nextUrl;
    shouldSkipTidy = true;
  }

  return buildResult({
    outcome: OUTCOMES.error,
    error: `Too many redirects from ${url}`,
    finalUrl: currentUrl,
  });
};

const extract = async (url, { skipTidy = false, launchOptions = {} } = {}) => {
  const extractionResult = await followHops(url, { skipTidy, launchOptions });
  console.log('extractionResult: ', extractionResult);
  return extractionResult;
};

export {
  extract
};
