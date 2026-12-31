const DOI_HOSTS = ['doi.org', 'dx.doi.org'];
const ARXIV_HOSTS = ['arxiv.org', 'www.arxiv.org', 'export.arxiv.org'];

const ARXIV_DOI_PREFIX = '10.48550/arxiv.';
// Some links to arXiv through doi.org are malformed, such as 10.48550/arXiv:2012.00001 or arxiv.org/abs/2012.00001.
const ARXIV_LINK = /^(?!10\.(?!48550\/)).*\barxiv(?:\.org\/(?:abs|pdf)\/|[^a-z\d])(.+)$/s;
const ARXIV_ID = /^(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(v\d+)?(?:\.pdf)?\/?$/;

const decode = (text) => {
  try {
    return decodeURIComponent(text).trim().toLowerCase();
  } catch (error) {
    return '';
  }
};

const parseArxivId = (text) => {
  const [, fullId, version = ''] = text.match(ARXIV_ID) ?? [];
  if (!fullId) return null;
  // arXiv finds nothing for an old id that keeps its subject class, such as the GT of math.GT/0309136.
  const id = fullId.replace(/\.[a-z-]+\//, '/');
  return {
    doi: `${ARXIV_DOI_PREFIX}${id}`,
    arxivId: `${id}${version}`,
    hasVersion: version !== '',
    pageUrl: `https://arxiv.org/abs/${id}${version}`,
    pdfUrl: `https://arxiv.org/pdf/${id}${version}`,
  };
};

const parseDoi = (doi) => {
  const [, arxivId = ''] = doi.match(ARXIV_LINK) ?? [];
  const arxivPaper = parseArxivId(arxivId);
  if (arxivPaper) return arxivPaper;
  if (!/^10\.[\d.]+\/./.test(doi)) return null;
  return { doi, pageUrl: `https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}` };
};

const findInnerUrl = (path) => path.match(/^\/(?!10\.).*?(https?:\/\/.+)$/is)?.[1];

/** Returns the ids of the paper a link names, or null when the link must only be scraped. */
const parsePaperLink = (url) => {
  const { host, pathname } = URL.parse(url) ?? {};
  if (![...DOI_HOSTS, ...ARXIV_HOSTS].includes(host)) return null;
  const path = decode(pathname);
  // The undecoded path goes first, since decoding would turn a %23 in the DOI of an inner link into the start of a fragment.
  const innerUrl = findInnerUrl(pathname) ?? findInnerUrl(path);
  if (innerUrl) return parsePaperLink(innerUrl);
  if (DOI_HOSTS.includes(host)) return parseDoi(path.slice(1));
  const [, id] = path.match(/^\/(?:abs|pdf)\/(.+)$/s) ?? [];
  return id ? parseArxivId(id) : null;
};

export { parsePaperLink };
