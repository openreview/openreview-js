import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import AnonPlugin from 'puppeteer-extra-plugin-anonymize-ua';
import { tidy as htmlTidy } from 'htmltidy2';
import { runAllRules } from './abstractExtractionRules.js';
import { trackDocumentResponse } from './documentResponse.js';
import { OUTCOMES, classifyRefusal, parseRetryAfter } from './outcomes.js';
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

const tidyHtml = (rawHtml) => new Promise((resolve, reject) => {
  htmlTidy(rawHtml, htmlTidyOptions, (err, html) => {
    if (err) reject(err);
    else resolve(html);
  });
});

const readPage = async (page, url, { enableJavaScript, skipTidy }) => {
  let finalUrl = null;
  try {
    const getDocumentResponse = await trackDocumentResponse(page);
    const navigationResponse = await page.goto(url, {
      waitUntil: enableJavaScript ? 'networkidle0' : 'domcontentloaded',
    });
    const documentResponse = await getDocumentResponse();
    if (!navigationResponse || !documentResponse) throw new Error(`No response from ${url}`);

    const { status, retryAfter } = documentResponse;
    finalUrl = documentResponse.url;
    console.log(`HTTP status code: ${status}`);

    const refusal = classifyRefusal(status);
    if (refusal === OUTCOMES.error) throw new Error(`HTTP status code: ${status}`);
    if (refusal) {
      return buildResult({
        outcome: refusal,
        retryAfter: refusal === OUTCOMES.rateLimited ? parseRetryAfter(retryAfter) : null,
        finalUrl,
      });
    }

    if (shouldEnableMultiRedirect(finalUrl)) return { nextUrl: finalUrl };

    const rawHtml = await navigationResponse.text();
    const html = skipTidy ? rawHtml : await tidyHtml(rawHtml);
    const { abstract, pdf, error } = await runAllRules(html, page, finalUrl);
    if (error) throw new Error(error);

    return buildResult({
      abstract: abstract || null,
      pdf: pdf || null,
      outcome: abstract || pdf ? OUTCOMES.found : OUTCOMES.notAvailable,
      finalUrl,
    });
  } catch (error) {
    return buildResult({ outcome: OUTCOMES.error, error: error.message, finalUrl });
  }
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
  let isOriginalPage = true;

  for (let hops = 0; hops <= MAX_HOPS; hops++) {
    const rewrittenUrl = rewriteUrl(currentUrl);
    if (rewrittenUrl) {
      console.log(`Rewriting ${currentUrl} to ${rewrittenUrl}`);
      currentUrl = rewrittenUrl;
      isOriginalPage = false;
    }

    const { nextUrl, ...result } = await visit(currentUrl, {
      skipTidy: skipTidy || !isOriginalPage,
      launchOptions,
    });
    if (!nextUrl) return result;

    console.log(`Redirecting to ${nextUrl}`);
    currentUrl = nextUrl;
    isOriginalPage = false;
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
