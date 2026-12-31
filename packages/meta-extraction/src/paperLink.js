const HOSTS = ['doi.org', 'dx.doi.org', 'arxiv.org', 'www.arxiv.org', 'export.arxiv.org'];

const ARXIV_DOI_PREFIX = '10.48550/arxiv.';
const ARXIV_ID = /^(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(v\d+)?(?:\.pdf)?(?:\/|&.*)?$/s;
const DOI = /^10\.[\d.]+\/./s;

// Some links hold another link or a malformed one, such as https://doi.org/doi:10.1000/paper or https://doi.org/https:/arxiv.org/abs/2012.00001.
const WRAPPER = '[/\\s]|https?:|(?:www\\.|dx\\.)?doi\\.org/|doi:|(?:www\\.|export\\.)?arxiv\\.org/|(?:abs|pdf)/';
const DOI_WRAPPERS = new RegExp(`^(?:${WRAPPER})*`);
const ARXIV_WRAPPERS = new RegExp(`^(?:${WRAPPER}|10\\.48550/|arxiv[^a-z\\d])*`);
const ARXIV_MARK = /arxiv\.org\/+(?:abs|pdf)\/|10\.48550\/|arxiv(?!\.org\/)[^a-z\d]/;

const ENCODED_LINK = /^\/(?:(?:abs|pdf)\/)?https?%3a%2f%2f/i;

const decodePath = (path) => {
  try {
    const text = decodeURIComponent(path);
    return ENCODED_LINK.test(path) ? decodeURIComponent(text.replace(/[?#].*$/s, '')) : text;
  } catch (error) {
    return '';
  }
};

// DOIs ignore the case of ASCII letters only.
const toLowerCase = (text) => text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());

const buildArxivPaper = (fullId, version = '') => {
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

/** Returns the ids of the paper a link names, or null when the link must only be scraped. */
const parsePaperLink = (url) => {
  const { host, pathname } = URL.parse(url) ?? {};
  if (!HOSTS.includes(host)) return null;
  const link = toLowerCase(`${host}${decodePath(pathname)}`).trim();
  const [arxivWrappers] = link.match(ARXIV_WRAPPERS);
  const [, arxivId, version] = link.slice(arxivWrappers.length).match(ARXIV_ID) ?? [];
  if (arxivId && ARXIV_MARK.test(arxivWrappers)) return buildArxivPaper(arxivId, version);
  const doi = link.replace(DOI_WRAPPERS, '');
  return DOI.test(doi) ? { doi, pageUrl: `https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}` } : null;
};

export { parsePaperLink };
