const getHeader = (headers, name) => {
  const key = Object.keys(headers).find((p) => p.toLowerCase() === name);
  return key && headers[key];
};

const REFRESH_REASONS = ['metaTagRefresh', 'httpHeaderRefresh'];
const MAX_REFRESH_DELAY_SECONDS = 5;

/**
 * Follows what Chrome reports about the document of a page. `getDocumentResponse` gives the latest
 * response the page got for its own document, even when page.goto() rejects, and `getRefreshUrl`
 * the web address that document refreshes to within a few seconds. Both give null when there is none.
 *
 * With request interception on, page.goto() gives the right body but the status and headers of the
 * redirect before it when Chrome upgrades that redirect from http to https.
 */
const trackDocument = async (page) => {
  const session = await page.createCDPSession();
  const { frameTree } = await session.send('Page.getFrameTree');
  const mainFrameId = frameTree.frame.id;
  let documentResponse = null;
  let refreshUrl = null;

  session.on('Network.responseReceived', ({ frameId, loaderId, requestId, response }) => {
    if (frameId !== mainFrameId || requestId !== loaderId) return;
    refreshUrl = null;
    documentResponse = {
      status: response.status,
      url: response.url,
      retryAfter: getHeader(response.headers, 'retry-after'),
    };
  });
  session.on('Page.frameScheduledNavigation', ({ frameId, reason, delay, url }) => {
    if (frameId !== mainFrameId || !REFRESH_REASONS.includes(reason)) return;
    refreshUrl = delay <= MAX_REFRESH_DELAY_SECONDS && /^https?:/.test(url) ? url : null;
  });
  await Promise.all([session.send('Network.enable'), session.send('Page.enable')]);

  return {
    getDocumentResponse: () => documentResponse,
    getRefreshUrl: () => refreshUrl,
  };
};

export {
  trackDocument
};
