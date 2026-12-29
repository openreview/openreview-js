import assert from 'node:assert';
import puppeteer from 'puppeteer';
import { closeBrowser } from '../src/helpers.js';

describe('closeBrowser', function () {
  it('should kill a Chrome that does not close', async function () {
    const browser = await puppeteer.launch({ headless: true });
    const chrome = browser.process();
    chrome.kill('SIGSTOP');

    await closeBrowser(browser, 500);
    assert.equal(chrome.signalCode, 'SIGKILL');
  });
});
