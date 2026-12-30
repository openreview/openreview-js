import { withinTimeout } from './helpers.js';

const waitOptions = { waitUntil: 'networkidle0', timeout: 0 };
const MAX_REPLACEMENT_WAIT = 500;

/**
 * Returns a function that goes to a url and waits until the network is quiet on the page its scripts end
 * on. page.goto() alone ends on the first page when a script leaves it for one that is slow to answer.
 * Call this before other request handlers are added, so that a request is seen before it can fail.
 */
const trackNavigation = (page) => {
  const waits = new Map();
  let onCancel = () => {};
  const getLastRequest = () => [...waits.keys()].at(-1);

  page.on('request', (request) => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    // Without this option a page that only edits its url, as with history.replaceState(), ends the wait.
    const wait = page.waitForNavigation({ ...waitOptions, ignoreSameDocumentNavigation: true });
    wait.catch(() => {});
    waits.set(request, wait);
  });
  page.on('requestfailed', (request) => {
    // After any other failure Chrome moves on to its own error page.
    if (!waits.has(request) || request.failure()?.errorText !== 'net::ERR_ABORTED') return;
    // Chrome cancels a navigation before it reports the one that replaces it.
    setTimeout(() => {
      [request, ...request.redirectChain()].forEach((hop) => waits.delete(hop));
      onCancel();
    }, MAX_REPLACEMENT_WAIT);
  });

  const goToLastPage = async (url) => {
    await page.goto(url, waitOptions);
    let settledRequest;
    while (settledRequest !== getLastRequest()) {
      const request = getLastRequest();
      settledRequest = await Promise.race([
        waits.get(request).then(() => request),
        new Promise((resolve) => { onCancel = resolve; }),
      ]);
    }
  };
  return (url) => withinTimeout(goToLastPage(url), page.getDefaultTimeout());
};

export {
  trackNavigation
};
