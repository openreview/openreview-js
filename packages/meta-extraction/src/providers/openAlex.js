const rebuildAbstract = (invertedIndex) => Object.entries(invertedIndex ?? {})
  .flatMap(([word, positions]) => positions.map((position) => ({ word, position })))
  .sort((a, b) => a.position - b.position)
  .map(({ word }) => word)
  .join(' ');

const FIELDS = 'id,title,abstract_inverted_index,best_oa_location';

const buildHeaders = () => {
  const key = process.env.OPENALEX_API_KEY?.trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
};

const openAlex = {
  name: 'openalex',
  buildRequest: ({ doi }) => ({
    url: `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=${FIELDS}`,
    headers: buildHeaders(),
  }),
  readBody: (body) => {
    const work = JSON.parse(body);
    const { version, pdf_url: pdfUrl } = work.best_oa_location ?? {};
    const isPublished = version === 'publishedVersion';
    return {
      title: work.title,
      abstract: rebuildAbstract(work.abstract_inverted_index),
      pdf: isPublished ? pdfUrl : null,
      openCopy: isPublished ? null : pdfUrl,
    };
  },
};

export { openAlex };
