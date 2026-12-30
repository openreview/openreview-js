const openAlexNotFound = () => Response.json({ error: 'Not Found', message: 'Work not found' }, { status: 404 });

const arxivFeed = (entry = '', status = 200) => new Response(`<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/" xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom">
  <title>arXiv Query</title>
  <opensearch:startIndex>0</opensearch:startIndex>
  ${entry}
</feed>`, { status, headers: { 'content-type': 'application/atom+xml; charset=utf-8' } });

const arxivPaper = ({ id = '2012.00001v1', title = 'A Paper on Feeds', summary = 'We study feeds.' } = {}) => arxivFeed(`<entry>
    <id>http://arxiv.org/abs/${id}</id>
    <title>${title}</title>
    <link href="https://arxiv.org/abs/${id}" rel="alternate" type="text/html"/>
    <link href="https://arxiv.org/pdf/${id}" rel="related" type="application/pdf" title="pdf"/>
    <summary>${summary}</summary>
  </entry>`);

const openAlexWork = ({ title = 'A Paper on Indexes', index = { We: [0], study: [1], 'indexes.': [2] }, location = null } = {}) => (
  Response.json({
    id: 'https://openalex.org/W1',
    title,
    'abstract_inverted_index': index,
    'best_oa_location': location,
  })
);

/** Replaces `fetch`, so that no test can call a live service. By default no provider knows the paper. */
const stubApis = ({ openAlex = openAlexNotFound, arxiv = () => arxivFeed() } = {}) => {
  const originalFetch = globalThis.fetch;
  const handlers = new Map([['api.openalex.org', openAlex], ['export.arxiv.org', arxiv]]);
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const request = new Request(url, options);
    requests.push(request);
    const handler = handlers.get(new URL(request.url).host);
    if (!handler) throw new Error(`Unexpected request to ${request.url}`);
    return handler(request);
  };
  return {
    requests,
    hosts: () => requests.map((request) => new URL(request.url).host),
    restore: () => { globalThis.fetch = originalFetch; },
  };
};

export { arxivFeed, arxivPaper, openAlexWork, stubApis };
