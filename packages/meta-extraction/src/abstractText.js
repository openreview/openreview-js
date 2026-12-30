const PLACEHOLDER = new RegExp([
  '^[^\\p{L}\\p{N}]*(?:',
  '(?:(?:there is|this \\p{L}+ has) )?no abstracts?(?: is| was)?(?: currently)?(?: available| provided| found)?(?: for this \\p{L}+)?',
  '|(?:(?:an |the )?abstract (?:for this \\p{L}+ )?)?(?:is |was )?(?:currently )?',
  '(?:not (?:currently )?(?:available|provided|found)|unavailable|missing)(?: for this \\p{L}+)?',
  '|this \\p{L}+ does not have an abstract|abstract|n/a',
  ')(?: so a preview .*|[.!] .*)?[^\\p{L}\\p{N}]*$',
].join(''), 'iu');

// Papers about these open with the term itself, so the word before them is not a label.
const ABSTRACT_TERMS = [
  'Algebra', 'Argumentation', 'Art', 'Data Type', 'Interpretation', 'Interpreter', 'Meaning Representation',
  'Reasoning', 'Rewriting', 'State Machine', 'Syntax', 'Visual Reasoning',
];

const LABELS = [
  /^abstract(?:\s*[:.|\u2013\u2014]\s*|\s+-+\s*|[^\S\n]*\n\s*)/i,
  /^(?:Abstract|ABSTRACT)-+\s*(?=[\p{Lu}\p{N}])/u,
  /^ABSTRACT\s+/,
  new RegExp(`^Abstract\\s+(?!(?:${ABSTRACT_TERMS.join('|')})s?\\b)(?=["'\u201c\u2018([]*[\\p{Lu}\\p{N}])`, 'u'),
];

const stripLabel = (text) => {
  const label = LABELS.find((regex) => regex.test(text));
  return label ? text.replace(label, '') : text;
};

const normalizeWhitespace = (text) => text.replace(/\s+/g, ' ').trim();

const toPlainAbstract = (text) => normalizeWhitespace(stripLabel(text?.trim() ?? ''));

const MARKUP = /<[^<>]*>|&#?\w+;/g;

const toComparable = (text) => text
  .replace(MARKUP, '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]/gu, '')
  .replace(/^abstract/, '');

/** Tells whether text can be an abstract, which a placeholder and any part of the paper's titles cannot. */
const isAbstract = (text, titles) => {
  const abstract = toPlainAbstract(text?.replace(MARKUP, ' '));
  if (!/[\p{L}\p{N}]/u.test(abstract) || PLACEHOLDER.test(abstract)) return false;
  return !titles.some((title) => typeof title === 'string' && toComparable(title).includes(toComparable(text)));
};

/** Returns the abstract a provider sent as plain text, or null when it is not one. */
const cleanProviderAbstract = (text, title) => (isAbstract(text, [title]) ? toPlainAbstract(text) : null);

export { cleanProviderAbstract, isAbstract };
