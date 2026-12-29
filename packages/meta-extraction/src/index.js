import { extract } from './extract.js';

/**
 * Extracts the abstract and the pdf link from the page of a paper.
 *
 * `outcome` is `found` (an abstract or a pdf was extracted), `not_available`, `blocked`,
 * `rate_limited` or `error`. `error` is set only when the outcome is `error`, and `retryAfter`
 * (seconds) only when a `rate_limited` page says how long to wait.
 *
 * @param {string} url - The url of the paper
 * @param {boolean} [skipTidy=false] - Whether to read the html without cleaning it first
 * @returns {Promise<{abstract: ?string, pdf: ?string, error: ?string, outcome: string, source: string, retryAfter: ?number, finalUrl: ?string}>}
 */
const extractAbstract = (url, skipTidy = false) => extract(url, { skipTidy });

export {
  extractAbstract
};
