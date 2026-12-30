# OpenReview Meta Extractor

The extractor provides a method to extract abstracts and pdf links from different urls based on titles extracted from DBLP.

## Lookups

Links to `doi.org`, `dx.doi.org` and arXiv `/abs` and `/pdf` pages are looked up in open metadata databases first.
Only what they do not have is read from the page, and Chrome is launched only then. All other links are always read from the page.
For a DOI, a pdf from OpenAlex that is not the published version is used only when the page has none.
An arXiv DOI, such as `10.48550/arXiv.2012.00001`, counts as an arXiv id, and its pdf link is built from that id.

| Link | Steps |
|---|---|
| DOI | OpenAlex, then the page |
| arXiv id without a version | OpenAlex, then arXiv, then the abs page |
| arXiv id with a version | arXiv, then OpenAlex, then the abs page |

Set `OPENALEX_API_KEY` to call OpenAlex with a key. Without it, OpenAlex is called without one, at a lower rate limit.

## Result

`extractAbstract(url)` resolves to:

| Field | Value |
|---|---|
| `abstract`, `pdf` | What was extracted, or `null` |
| `outcome` | `found` (an abstract or a pdf), `not_available`, `blocked`, `rate_limited` or `error` |
| `source` | What supplied the abstract, or the pdf when there is no abstract: `openalex`, `arxiv` or `scrape`. For `rate_limited`, what was limiting requests |
| `retryAfter` | Seconds to wait, when what limited the requests gives them, or `null` |
| `error` | The message when `outcome` is `error`, or `null` |
| `finalUrl` | The url of the page that was scraped, or `null` when no page was opened or none answered |
