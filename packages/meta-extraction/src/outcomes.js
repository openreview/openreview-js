const OUTCOMES = Object.freeze({
  found: 'found',
  notAvailable: 'not_available',
  blocked: 'blocked',
  rateLimited: 'rate_limited',
  error: 'error',
});

const outcomeByStatus = new Map([
  // Bot checks, such as the AWS WAF one in front of ieeexplore.ieee.org, are served as 202.
  [202, OUTCOMES.blocked],
  [401, OUTCOMES.blocked],
  [402, OUTCOMES.blocked],
  [403, OUTCOMES.blocked],
  [404, OUTCOMES.notAvailable],
  [406, OUTCOMES.blocked],
  [410, OUTCOMES.notAvailable],
  [418, OUTCOMES.blocked],
  [429, OUTCOMES.rateLimited],
  [451, OUTCOMES.blocked],
  [503, OUTCOMES.rateLimited],
]);

/** Returns the outcome of a page that must not be read, or null when its status allows reading it. */
const classifyRefusal = (status) => {
  if (outcomeByStatus.has(status)) return outcomeByStatus.get(status);
  return status >= 200 && status < 300 ? null : OUTCOMES.error;
};

const ASCTIME_DATE = /^[A-Z][a-z]{2} [A-Z][a-z]{2} [ \d]\d \d{2}:\d{2}:\d{2} \d{4}$/;

/** Converts a Retry-After header, in seconds or as an HTTP date, to seconds. Returns null when unknown. */
const parseRetryAfter = (header, now = Date.now()) => {
  const value = header?.trim() ?? '';
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }
  // An HTTP date in the asctime format is in UTC but does not say so.
  const httpDate = ASCTIME_DATE.test(value) ? `${value} GMT` : value;
  if (!httpDate.endsWith('GMT')) return null;
  const date = Date.parse(httpDate);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - now) / 1000));
};

/** Returns the message of a thrown value, since htmltidy2 rejects with a plain string. */
const getErrorMessage = (error) => error?.message ?? String(error);

export {
  OUTCOMES,
  classifyRefusal,
  getErrorMessage,
  parseRetryAfter
};
