const getHeader = (headers, name) => {
  const key = Object.keys(headers).find((p) => p.toLowerCase() === name);
  return key && headers[key];
};

/**
 * Returns a function that gives the response of the document the page currently shows, or null.
 *
 * With request interception on, the response from page.goto() is one redirect behind when Chrome
 * upgrades a redirect from http to https, so a 202 or a 429 is reported as the 302 before it.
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
