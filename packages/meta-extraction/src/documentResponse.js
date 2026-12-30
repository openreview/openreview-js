import { setTimeout } from 'node:timers/promises';

const getHeader = (headers, name) => {
  const key = Object.keys(headers).find((p) => p.toLowerCase() === name);
  return key && headers[key];
};

const REFRESH_REASONS = ['metaTagRefresh', 'httpHeaderRefresh'];
const MAX_REFRESH_DELAY_SECONDS = 5;
const MAX_REFRESH_URL_LENGTH = 2048;
const MAX_LOAD_WAIT = 5000;
const strictDecoder = new TextDecoder('utf-8', { fatal: true });

const isFollowable = (url, delay) => delay <= MAX_REFRESH_DELAY_SECONDS
  && url.length <= MAX_REFRESH_URL_LENGTH
  && /^https?:/.test(url);

/**
 * Follows what Chrome reports about the document of a page. `getDocumentResponse` gives the latest
 * response the page got for its own document, even when page.goto() rejects, and `getRefreshUrl`
 * the web address that document refreshes to within a few seconds. Both give null when there is none.
 * `catchUp` waits for the events Chrome has already sent, and `waitForLoad` for the load event, which
 * comes before Chrome reports a refresh. `waitForLastPage` waits until the page a script ends on has
 * loaded and its network is quiet. It and `readBody` reject when that takes longer than the page timeout.
 *
 * The response of page.goto() can belong to a page a script has since left, or, with request interception
 * on, carry the status and headers of a redirect that Chrome upgraded from http to https.
 */
const trackDocument = async (page) => {
  const session = await page.createCDPSession();
  const { frameTree } = await session.send('Page.getFrameTree');
  const mainFrameId = frameTree.frame.id;
  let documentResponse = null;
  let refreshUrl = null;
  let load = Promise.withResolvers();
  let body = Promise.withResolvers();
  let currentLoaderId = null;
  let pendingLoaderId = null;
  let onSettled = () => {};
  const idleLoaderIds = new Set();

  const checkSettled = () => {
    if (!pendingLoaderId && idleLoaderIds.has(currentLoaderId)) onSettled();
  };

  session.on('Network.requestWillBeSent', ({ frameId, loaderId, requestId }) => {
    if (frameId === mainFrameId && requestId === loaderId) pendingLoaderId = loaderId;
  });
  session.on('Network.responseReceived', ({ frameId, loaderId, requestId, response }) => {
    if (frameId !== mainFrameId || requestId !== loaderId) return;
    refreshUrl = null;
    currentLoaderId = loaderId;
    pendingLoaderId = null;
    load = Promise.withResolvers();
    body = Promise.withResolvers();
    documentResponse = {
      requestId,
      status: response.status,
      url: response.url,
      retryAfter: getHeader(response.headers, 'retry-after'),
    };
  });
  ['Network.loadingFinished', 'Network.loadingFailed'].forEach((event) => {
    session.on(event, ({ requestId }) => {
      if (requestId === documentResponse?.requestId) body.resolve(requestId);
    });
  });
  session.on('Network.loadingFailed', ({ requestId }) => {
    if (requestId === pendingLoaderId) pendingLoaderId = null;
    // Chrome never reports a download or a 204 as idle.
    if (requestId === documentResponse?.requestId) idleLoaderIds.add(requestId);
    checkSettled();
  });
  session.on('Page.lifecycleEvent', ({ frameId, loaderId, name }) => {
    if (frameId !== mainFrameId || name !== 'networkIdle') return;
    idleLoaderIds.add(loaderId);
    checkSettled();
  });
  // Chrome's error page for a site that cannot be reached has no response.
  session.on('Page.frameNavigated', ({ frame }) => {
    if (frame.id === mainFrameId) currentLoaderId = frame.loaderId;
  });
  session.on('Page.frameScheduledNavigation', ({ frameId, reason, delay, url }) => {
    if (frameId !== mainFrameId || !REFRESH_REASONS.includes(reason)) return;
    refreshUrl = isFollowable(url, delay) ? url : null;
  });
  session.on('Page.loadEventFired', () => load.resolve());
  await Promise.all([
    session.send('Network.enable'),
    session.send('Page.enable'),
    session.send('Page.setLifecycleEventsEnabled', { enabled: true }),
  ]);

  const catchUp = () => session.send('Page.getFrameTree');

  const withinTimeout = async (promise) => {
    const timeout = page.getDefaultTimeout();
    const controller = new AbortController();
    const expiry = setTimeout(timeout, null, { ref: false, signal: controller.signal })
      .then(() => { throw new Error(`The page did not finish within ${timeout} ms`); });
    try {
      return await Promise.race([promise, expiry]);
    } finally {
      controller.abort();
    }
  };

  const settle = async () => {
    await catchUp();
    await new Promise((resolve) => {
      onSettled = resolve;
      checkSettled();
    });
  };

  const readBody = async () => {
    const requestId = await body.promise;
    const { body: content, base64Encoded } = await session.send('Network.getResponseBody', { requestId });
    return base64Encoded ? strictDecoder.decode(Buffer.from(content, 'base64')) : content;
  };

  return {
    catchUp,
    waitForLoad: async () => {
      await Promise.race([load.promise, setTimeout(MAX_LOAD_WAIT, null, { ref: false })]);
      await catchUp();
    },
    waitForLastPage: () => withinTimeout(settle()),
    readBody: () => withinTimeout(readBody()),
    getDocumentResponse: () => documentResponse,
    getRefreshUrl: () => refreshUrl,
  };
};

export {
  trackDocument
};
