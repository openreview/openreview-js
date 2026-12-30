import { extract } from './extract.js';

/**
 * Extracts the abstract and the pdf link of a paper, from open metadata databases when the link
 * is a DOI or an arXiv link, and from its page for whatever they do not have.
 *
 * `outcome` is `found` (an abstract or a pdf was extracted), `not_available`, `blocked`,
 * `rate_limited` or `error`. `error` is set only when the outcome is `error`, and `retryAfter`
 * (seconds) only when whatever is `rate_limited` says how long to wait. `source` is `openalex`,
 * `arxiv` or `scrape`.
 *
 * @param {string} url - The url of the paper
 * @param {boolean} [skipTidy=false] - Whether to read the html without cleaning it first
 * @returns {Promise<{abstract: ?string, pdf: ?string, error: ?string, outcome: string, source: string, retryAfter: ?number, finalUrl: ?string}>}
 */
const extractAbstract = (url, skipTidy = false) => extract(url, { skipTidy });

export {
  extractAbstract
};
