import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { trackDocument } from '../src/documentResponse.js';
import { trackNavigation } from '../src/navigation.js';

const url = 'https://paper-fixture.org/found';
const mainFrame = {};
const buildPage = (methods) => Object.assign(new EventEmitter(), {
  mainFrame: () => mainFrame,
  getDefaultTimeout: () => 1000,
  ...methods,
});
const buildRequest = (redirectChain = [], errorText = 'net::ERR_ABORTED') => ({
  isNavigationRequest: () => true,
  frame: () => mainFrame,
  failure: () => ({ errorText }),
  redirectChain: () => redirectChain,
});
const startNavigation = (goto) => {
  const waits = [];
  const page = buildPage({
    goto: async () => goto(page, waits),
    waitForNavigation: () => {
      waits.push(Promise.withResolvers());
      return waits.at(-1).promise;
    },
  });
  const navigation = { waits, isDone: false };
  navigation.lastPage = trackNavigation(page)(url).then(() => { navigation.isDone = true; });
  return navigation;
};

describe('trackNavigation', function () {
  it('should wait for the last page even when page.goto() ends after that page is shown', async function () {
    const navigation = startNavigation((page, waits) => {
      [buildRequest(), buildRequest()].forEach((request) => page.emit('request', request));
      waits[0].resolve();
    });

    await setTimeout(10);
    assert.equal(navigation.isDone, false);
    navigation.waits[1].resolve();
    await navigation.lastPage;
  });

  it('should go back to waiting for the page that stays when a redirected navigation is cancelled', async function () {
    const navigation = startNavigation((page) => {
      const firstHop = buildRequest();
      const lastHop = buildRequest([firstHop]);
      [buildRequest(), firstHop, lastHop].forEach((request) => page.emit('request', request));
      page.emit('requestfailed', lastHop);
    });

    await setTimeout(600);
    assert.equal(navigation.isDone, false);
    navigation.waits[0].resolve();
    await navigation.lastPage;
  });

  it('should wait for the page Chrome shows when a navigation fails', async function () {
    const navigation = startNavigation((page, waits) => {
      const failed = buildRequest([], 'net::ERR_CONNECTION_RESET');
      [buildRequest(), failed].forEach((request) => page.emit('request', request));
      waits[0].resolve();
      page.emit('requestfailed', failed);
    });

    await setTimeout(600);
    assert.equal(navigation.isDone, false);
    navigation.waits[1].resolve();
    await navigation.lastPage;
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
