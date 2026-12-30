import { OUTCOMES, classifyRefusal, parseRetryAfter } from './outcomes.js';
import { cleanProviderAbstract } from './providerText.js';
import { arxiv } from './providers/arxiv.js';
import { openAlex } from './providers/openAlex.js';

const TIMEOUT = 10_000;

const buildFinding = (value, source) => (value ? { value, source } : null);

const askProvider = async ({ name, buildRequest, readBody }, paper) => {
  try {
    const { url, headers } = buildRequest(paper);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
    console.log(`${name} HTTP status code: ${response.status}`);
    const refusal = classifyRefusal(response.status);
    if (refusal === OUTCOMES.rateLimited) {
      return { rateLimit: { source: name, retryAfter: parseRetryAfter(response.headers.get('retry-after')) } };
    }
    const answer = refusal ? null : await readBody(await response.text());
    return answer ? { answer: { ...answer, abstract: cleanProviderAbstract(answer.abstract, answer.title) } } : {};
  } catch (error) {
    // The message of an invalid header error quotes the header, which holds the API key.
    console.log(`${name} lookup failed: ${error.cause?.code ?? error.name}`);
    return {};
  }
};

const getProviders = ({ arxivId, hasVersion }) => {
  if (!arxivId) return [openAlex];
  return hasVersion ? [arxiv, openAlex] : [openAlex, arxiv];
};

const getWait = ({ retryAfter }) => retryAfter ?? Infinity;

const pickShorterWait = (current, next) => {
  if (!current || !next) return current ?? next;
  return getWait(next) < getWait(current) ? next : current;
};

/** Asks each provider in turn for what is still missing, until there is an abstract and a pdf. */
const lookUpPaper = async (paper) => {
  const found = { abstract: null, pdf: null, openCopy: null, rateLimit: null };
  for (const provider of getProviders(paper)) {
    const { answer = null, rateLimit = null } = await askProvider(provider, paper);
    found.rateLimit = pickShorterWait(found.rateLimit, rateLimit);
    if (answer) {
      found.abstract ??= buildFinding(answer.abstract, provider.name);
      found.pdf ??= buildFinding(paper.pdfUrl ?? answer.pdf, provider.name);
      found.openCopy ??= buildFinding(answer.openCopy, provider.name);
    }
    if (found.abstract && found.pdf) break;
  }
  return found;
};

export { buildFinding, lookUpPaper };
