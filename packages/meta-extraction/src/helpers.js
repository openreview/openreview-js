const shouldEnableJavaScript = (url) => [/linkinghub.elsevier.com/, /aaai.org/, /isca-speech.org/, /aclweb.org/].some((regex) => regex.test(url));

const shouldEnableMultiRedirect = (url) => [/doi.org/, /linkinghub.elsevier.com/].some((regex) => regex.test(url));

const getTimeout = (url) => {
  const defaultTimeout = 15_000;
  if ([/doi.org/, /spiedigitallibrary.org/, /iospress.com/].some((regex) => regex.test(url))) return defaultTimeout*3;
  return defaultTimeout;
};

const htmlTidyOptions = [
  'clean: no',
  'custom-tags: blocklevel',
  'drop-empty-elements: no',
  'drop-empty-paras: no',
  'force-output: yes',
  'indent-cdata: yes',
  'indent-spaces: 4',
  'indent: yes',
  'join-styles: no',
  'markup: yes',
  'merge-divs: no',
  'merge-spans: no',
  'output-xhtml: yes',
  'tab-size: 4',
  'tidy-mark: no',
  'wrap-asp: no',
  'wrap-attributes: no',
  'wrap-jste: no',
  'wrap-php: no',
  'wrap-script-literals: no',
  'wrap-sections: no',
  'wrap: 0',
];

const initRequestInterception = (page, enableJavaScript, isPageHeld) => {
  if (!page.browser().process()?.pid) return;
  page.on('request', async (interceptedRequest) => {
    if (interceptedRequest.isInterceptResolutionHandled()) return;
    const resType = interceptedRequest.resourceType();
    const allowedResources = enableJavaScript
      ? ['document', 'script']
      : ['document'];
    if (!allowedResources.includes(resType)) {
      interceptedRequest.abort('aborted' /* = ErrorCode*/);
      return;
    }

    // Unlike 'blockedbyclient', 'aborted' leaves the current document in place.
    if (isPageHeld() && interceptedRequest.isNavigationRequest() && interceptedRequest.frame() === page.mainFrame()) {
      interceptedRequest.abort('aborted');
      return;
    }

    await interceptedRequest.continue(
      interceptedRequest.continueRequestOverrides(),
      0
    );
  });
};

const withinTimeout = async (promise, timeout) => {
  let timer;
  const expiry = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The page did not finish within ${timeout} ms`)), timeout);
  });
  try {
    return await Promise.race([promise, expiry]);
  } finally {
    clearTimeout(timer);
  }
};

// Chrome sometimes never exits after a navigation that became a download.
const closeBrowser = async (browser, timeout = 5000) => {
  const killTimer = setTimeout(() => browser.process()?.kill('SIGKILL'), timeout);
  try {
    await browser.close();
  } finally {
    clearTimeout(killTimer);
  }
};

export {
  closeBrowser,
  withinTimeout,
  shouldEnableJavaScript,
  shouldEnableMultiRedirect,
  htmlTidyOptions,
  initRequestInterception,
  getTimeout
};
