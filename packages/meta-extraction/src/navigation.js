import { withinTimeout } from './helpers.js';

const waitOptions = { waitUntil: 'networkidle0', timeout: 0 };
const MAX_REPLACEMENT_WAIT = 500;

const isCancelled = (request) => request.failure()?.errorText === 'net::ERR_ABORTED';
// After any other failure Chrome moves on to its own error page.
const canCommit = (request) => Boolean(request.response() || request.failure()) && !isCancelled(request);

/**
 * Returns a function that goes to a url and waits until the network is quiet on the page its scripts end
 * on. page.goto() alone ends on the first page when a script leaves it for one that is slow to answer.
 * Call this before other request handlers are added, so that a request is seen before it can fail.
 */
const trackNavigation = (page) => {
  let pendingRequest = null;
  let onCancel = () => {};

  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) pendingRequest = request;
  });
  page.on('requestfailed', (request) => {
    if (request !== pendingRequest || !isCancelled(request)) return;
    // Chrome cancels a navigation before it reports the one that replaces it.
    setTimeout(() => {
      if (request !== pendingRequest) return;
      pendingRequest = null;
      onCancel();
    }, MAX_REPLACEMENT_WAIT);
  });
  page.on('framenavigated', (frame) => {
    // Puppeteer also reports a change of the url within the page, such as history.replaceState().
    if (frame !== page.mainFrame() || !pendingRequest || !canCommit(pendingRequest)) return;
    pendingRequest = null;
    onCancel = () => {};
  });

  const goToLastPage = async (url) => {
    await page.goto(url, waitOptions);
    while (pendingRequest) {
      await Promise.race([
        page.waitForNavigation(waitOptions),
        new Promise((resolve) => { onCancel = resolve; }),
      ]);
    }
  };
  return (url) => withinTimeout(goToLastPage(url), page.getDefaultTimeout());
};

export {
  trackNavigation
};
