import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { trackDocument } from '../src/documentResponse.js';
import { trackNavigation } from '../src/navigation.js';

const url = 'https://paper-fixture.org/found';
const mainFrame = {};
const buildPage = (methods) => Object.assign(new EventEmitter(), {
  mainFrame: () => mainFrame,
  getDefaultTimeout: () => 1000,
  ...methods,
});
const buildRequest = (redirectChain = []) => ({
  isNavigationRequest: () => true,
  frame: () => mainFrame,
  failure: () => ({ errorText: 'net::ERR_ABORTED' }),
  redirectChain: () => redirectChain,
});

describe('trackNavigation', function () {
  it('should wait for the last page even when page.goto() ends after that page is shown', async function () {
    const waits = [];
    const page = buildPage({
      goto: async () => {
        page.emit('request', buildRequest());
        page.emit('request', buildRequest());
        waits[0].resolve();
      },
      waitForNavigation: () => {
        waits.push(Promise.withResolvers());
        return waits.at(-1).promise;
      },
    });
    let isDone = false;
    const lastPage = trackNavigation(page)(url).then(() => { isDone = true; });

    await setImmediate();
    assert.equal(isDone, false);
    waits[1].resolve();
    await lastPage;
  });

  it('should go back to waiting for the page that stays when a redirected navigation is cancelled', async function () {
    const waits = [];
    const page = buildPage({
      goto: async () => {
        const firstHop = buildRequest();
        const lastHop = buildRequest([firstHop]);
        [buildRequest(), firstHop, lastHop].forEach((request) => page.emit('request', request));
        waits[0].resolve();
        page.emit('requestfailed', lastHop);
      },
      waitForNavigation: () => {
        waits.push(Promise.withResolvers());
        return waits.at(-1).promise;
      },
    });

    await trackNavigation(page)(url);
  });
});

describe('trackDocument', function () {
  [
    { name: 'a document that never ends', isFinished: false },
    { name: 'a body that Chrome never hands over', isFinished: true },
  ].forEach(({ name, isFinished }) => {
    it(`should stop waiting for ${name}`, async function () {
      const session = Object.assign(new EventEmitter(), {
        send: async (method) => {
          if (method === 'Network.getResponseBody') return new Promise(() => {});
          return { frameTree: { frame: { id: 'main' } } };
        },
      });
      const { readBody } = await trackDocument(buildPage({
        createCDPSession: async () => session,
        getDefaultTimeout: () => 100,
      }));
      session.emit('Network.responseReceived', {
        frameId: 'main',
        loaderId: 'paper',
        requestId: 'paper',
        response: { status: 200, url, headers: {} },
      });
      if (isFinished) session.emit('Network.loadingFinished', { requestId: 'paper' });

      await assert.rejects(readBody(), /did not finish within 100 ms/);
    });
  });
});
