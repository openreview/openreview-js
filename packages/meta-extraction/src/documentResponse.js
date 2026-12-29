const getHeader = (headers, name) => {
  const key = Object.keys(headers).find((p) => p.toLowerCase() === name);
  return key && headers[key];
};

/**
 * Returns a function that gives the latest response the page got for its own document, or null.
 * It works even when page.goto() rejects.
 *
 * With request interception on, page.goto() gives the right body but the status and headers of the
 * redirect before it when Chrome upgrades that redirect from http to https.
 */
const trackDocumentResponse = async (page) => {
  const session = await page.createCDPSession();
  const { frameTree } = await session.send('Page.getFrameTree');
  let documentResponse = null;
  session.on('Network.responseReceived', ({ frameId, loaderId, requestId, response }) => {
    if (frameId !== frameTree.frame.id || requestId !== loaderId) return;
    documentResponse = {
      status: response.status,
      url: response.url,
      retryAfter: getHeader(response.headers, 'retry-after'),
    };
  });
  await session.send('Network.enable');

  return () => documentResponse;
};

export {
  trackDocumentResponse
};
