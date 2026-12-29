# OpenReview Meta Extractor

The extractor provides a method to extract abstracts and pdf links from different urls based on titles extracted from DBLP.


## Result

`extractAbstract(url)` resolves to:

| Field | Value |
|---|---|
| `abstract`, `pdf` | What was extracted, or `null` |
| `outcome` | `found` (an abstract or a pdf), `not_available`, `blocked`, `rate_limited` or `error` |
| `source` | What supplied the result, for example `scrape` |
| `retryAfter` | Seconds to wait, when a `rate_limited` page gives them, or `null` |
| `error` | The message when `outcome` is `error`, or `null` |
| `finalUrl` | The url of the page that decided the outcome, or `null` |
