const DOI_HOSTS = ['doi.org', 'dx.doi.org'];
const ARXIV_HOSTS = ['arxiv.org', 'www.arxiv.org', 'export.arxiv.org'];

const ARXIV_DOI_PREFIX = '10.48550/arxiv.';
const NEW_ARXIV_ID = /^(\d{4}\.\d{4,5})(v\d+)?$/;
// arXiv finds nothing for an old id that keeps its subject class, such as the GT of math.GT/0309136.
const OLD_ARXIV_ID = /^([a-z-]+)(?:\.[a-z-]+)?(\/\d{7})(v\d+)?$/;

const decode = (text) => {
  try {
    return decodeURIComponent(text).trim().toLowerCase();
  } catch (error) {
    return '';
  }
};

const parseArxivId = (text) => {
  const [, newId, newVersion] = text.match(NEW_ARXIV_ID) ?? [];
  const [, archive, number, oldVersion] = text.match(OLD_ARXIV_ID) ?? [];
  const id = newId ?? (archive && `${archive}${number}`);
  if (!id) return null;
  const version = newVersion ?? oldVersion ?? '';
  return {
    doi: `${ARXIV_DOI_PREFIX}${id}`,
    arxivId: `${id}${version}`,
    hasVersion: version !== '',
    pageUrl: `https://arxiv.org/abs/${id}${version}`,
    pdfUrl: `https://arxiv.org/pdf/${id}${version}`,
  };
};

const parseDoi = (doi) => {
  const arxivPaper = doi.startsWith(ARXIV_DOI_PREFIX) ? parseArxivId(doi.slice(ARXIV_DOI_PREFIX.length)) : null;
  if (arxivPaper) return arxivPaper;
  return /^10\.[\d.]+\/./.test(doi) ? { doi } : null;
};

/** Returns the ids of the paper a link names, or null when the link must only be scraped. */
const parsePaperLink = (url) => {
  const { host, pathname } = URL.parse(url) ?? {};
  if (DOI_HOSTS.includes(host)) return parseDoi(decode(pathname.slice(1)));
  if (!ARXIV_HOSTS.includes(host)) return null;
  // Some links contain another arXiv link, so the id follows the last /abs/ or /pdf/.
  const [, id] = decode(pathname).match(/^\/(?:.*\/)?(?:abs|pdf)\/(.+?)(?:\.pdf)?\/?$/) ?? [];
  return id ? parseArxivId(id) : null;
};

export { parsePaperLink };
