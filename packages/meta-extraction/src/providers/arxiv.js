import xml2js from 'xml2js';

const arxiv = {
  name: 'arxiv',
  knowsVersions: true,
  buildRequest: ({ arxivId }) => ({ url: `https://export.arxiv.org/api/query?id_list=${arxivId}` }),
  readBody: async (body) => {
    const { feed } = await xml2js.parseStringPromise(body);
    const entry = feed.entry?.[0];
    if (!entry) return null;
    return { title: entry.title?.[0], abstract: entry.summary?.[0] };
  },
};

export { arxiv };
