const getHeader = (headers, name) => {
  const key = Object.keys(headers).find((p) => p.toLowerCase() === name);
  return key && headers[key];
};

/**
 * Returns a function that gives the response of the document the page currently shows, or null.
 *
 * With request interception on, page.goto() gives the right body but the status and headers of the
 * redirect before it when Chrome upgrades that redirect from http to https.
 */
const trackDocumentResponse = async (page) => {
  const session = await page.createCDPSession();
  const responses = new Map();
  session.on('Network.responseReceived', ({ loaderId, requestId, response }) => {
    if (requestId === loaderId) responses.set(loaderId, response);
  });
  await session.send('Network.enable');

  return async () => {
    const { frameTree } = await session.send('Page.getFrameTree');
    const response = responses.get(frameTree.frame.loaderId);
    if (!response) return null;
    return {
      status: response.status,
      url: response.url,
      retryAfter: getHeader(response.headers, 'retry-after'),
    };
  };
};

export {
  trackDocumentResponse
};
