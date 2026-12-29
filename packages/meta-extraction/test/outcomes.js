import assert from 'assert';
import { classifyRefusal, parseRetryAfter } from '../src/outcomes.js';

describe('classifyRefusal', function () {
  const expectedOutcomes = {
    blocked: [202, 401, 402, 403, 406, 418, 451],
    // eslint-disable-next-line camelcase
    rate_limited: [429, 503],
    // eslint-disable-next-line camelcase
    not_available: [404, 410],
    error: [300, 302, 304, 400, 405, 500, 502, 504, 520],
  };

  Object.entries(expectedOutcomes).forEach(([outcome, statuses]) => {
    it(`should classify ${statuses.join(', ')} as ${outcome}`, function () {
      statuses.forEach((status) => assert.equal(classifyRefusal(status), outcome, `status ${status}`));
    });
  });

  it('should not refuse pages that can be read', function () {
    [200, 203, 206].forEach((status) => assert.equal(classifyRefusal(status), null, `status ${status}`));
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

  it('should not return a negative wait for a date in the past', function () {
    assert.equal(parseRetryAfter('Tue, 29 Dec 2026 11:00:00 GMT', now), 0);
  });

  it('should return null when the header is missing or invalid', function () {
    [undefined, '', '-5', '1.5', 'soon', 'soon GMT', '2026-12-29'].forEach((value) => {
      assert.equal(parseRetryAfter(value, now), null, `value ${value}`);
    });
  });
});
