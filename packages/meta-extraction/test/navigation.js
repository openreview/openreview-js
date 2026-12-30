import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { trackDocument } from '../src/documentResponse.js';
import { trackNavigation } from '../src/navigation.js';

const mainFrame = {};
const buildPage = (methods) => Object.assign(new EventEmitter(), {
  mainFrame: () => mainFrame,
  getDefaultTimeout: () => 100,
  ...methods,
});
const buildRequest = (id) => ({
  id,
  isNavigationRequest: () => true,
  frame: () => mainFrame,
  response: () => null,
  failure: () => null,
});

describe('trackNavigation', function () {
  it('should not wait again for a page whose response is reported after its commit', async function () {
    const session = new EventEmitter();
    const page = buildPage({
      goto: async () => {
        page.emit('request', buildRequest('paper'));
        session.emit('Page.frameNavigated', { frame: { id: 'main', loaderId: 'paper' } });
        page.emit('framenavigated', mainFrame);
      },
      waitForNavigation: () => new Promise(() => {}),
    });

    await trackNavigation(page, session)('https://paper-fixture.org/found');
  });

  it('should keep waiting when the old page edits its url after the next one answered', async function () {
    const session = new EventEmitter();
    let waits = 0;
    const page = buildPage({
      goto: async () => page.emit('request', { ...buildRequest('next'), response: () => ({}) }),
      waitForNavigation: async () => {
        waits += 1;
        if (waits === 1) page.emit('framenavigated', mainFrame);
        else session.emit('Page.frameNavigated', { frame: { id: 'main', loaderId: 'next' } });
      },
    });

    await trackNavigation(page, session)('https://paper-fixture.org/found');
    assert.equal(waits, 2);
  });
});

describe('trackDocument', function () {
  it('should stop waiting for a body that Chrome never hands over', async function () {
    const session = Object.assign(new EventEmitter(), {
      send: async (method) => {
        if (method === 'Network.getResponseBody') return new Promise(() => {});
        return { frameTree: { frame: { id: 'main' } } };
      },
    });
    const { readBody } = await trackDocument(buildPage(), session);
    session.emit('Network.responseReceived', {
      frameId: 'main',
      loaderId: 'paper',
      requestId: 'paper',
      response: { status: 200, url: 'https://paper-fixture.org/found', headers: {} },
    });
    session.emit('Network.loadingFinished', { requestId: 'paper' });

    await assert.rejects(readBody(), /did not finish within 100 ms/);
  });
});
