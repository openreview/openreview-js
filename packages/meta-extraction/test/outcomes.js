import assert from 'assert';
import { classifyRefusal, getErrorMessage, parseRetryAfter } from '../src/outcomes.js';

describe('classifyRefusal', function () {
  [
    ['blocked', [202, 401, 402, 403, 406, 418, 451]],
    ['rate_limited', [429, 503]],
    ['not_available', [404, 410]],
    ['error', [300, 302, 304, 400, 405, 500, 502, 504, 520]],
  ].forEach(([outcome, statuses]) => {
    it(`should classify ${statuses.join(', ')} as ${outcome}`, function () {
      statuses.forEach((status) => assert.equal(classifyRefusal(status), outcome, `status ${status}`));
    });
  });

  it('should not refuse pages that can be read', function () {
    [200, 203, 206].forEach((status) => assert.equal(classifyRefusal(status), null, `status ${status}`));
  });
});

describe('getErrorMessage', function () {
  it('should read the message of an error', function () {
    assert.equal(getErrorMessage(new Error('timeout')), 'timeout');
  });

  it('should keep an error that is a string', function () {
    assert.equal(getErrorMessage('Error: write EPIPE'), 'Error: write EPIPE');
  });
});

describe('parseRetryAfter', function () {
  const now = Date.parse('Tue, 29 Dec 2026 12:00:00 GMT');

  it('should read a number of seconds', function () {
    assert.equal(parseRetryAfter('120', now), 120);
    assert.equal(parseRetryAfter(' 0 ', now), 0);
  });

  it('should convert an HTTP date to seconds from now', function () {
    assert.equal(parseRetryAfter('Tue, 29 Dec 2026 12:01:30 GMT', now), 90);
  });

  it('should read a date in the asctime format as UTC', function () {
    assert.equal(parseRetryAfter('Tue Dec 29 12:01:30 2026', now), 90);
    assert.equal(parseRetryAfter('Fri Jan  1 12:00:00 2027', now), 3 * 24 * 60 * 60);
  });

  it('should round a partial second up', function () {
    assert.equal(parseRetryAfter('Tue, 29 Dec 2026 12:01:30 GMT', now + 500), 90);
  });

  it('should not return a negative wait for a date in the past', function () {
    assert.equal(parseRetryAfter('Tue, 29 Dec 2026 11:00:00 GMT', now), 0);
  });

  it('should return null when the header is missing or invalid', function () {
    [undefined, '', '-5', '1.5', 'soon', 'soon GMT', '2026-12-29', '9'.repeat(23), '9'.repeat(400)].forEach((value) => {
      assert.equal(parseRetryAfter(value, now), null, `value ${value}`);
    });
  });
});
