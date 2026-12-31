// A label needs a mark or a capital after it, since "Abstract" can also be the first word, as in "Abstract interpretation is a theory".
const LABEL = /^(?:[Aa]bstract|ABSTRACT)(?:\s*[:.|\u2013\u2014]\s*|\s+-+\s*|\s+(?=[\p{Lu}\p{N}])|(?=\p{Lu}[\p{Ll}\s]))/u;
const PLACEHOLDER = /^(?:abstract|no abstract(?: is)?(?: available)?)\W*$/i;

const toComparable = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Returns the abstract a provider sent as plain text, or null when it has none. */
const cleanProviderAbstract = (text, title) => {
  const plainText = (text ?? '').replace(/\s+/g, ' ').trim();
  const abstract = plainText.replace(LABEL, '');
  const isTitle = [plainText, abstract].some((version) => toComparable(version) === toComparable(title ?? ''));
  return isTitle || !toComparable(abstract) || PLACEHOLDER.test(abstract) ? null : abstract;
};

export { cleanProviderAbstract };
