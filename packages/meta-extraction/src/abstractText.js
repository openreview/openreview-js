const PLACEHOLDER = new RegExp([
  '^[^\\p{L}\\p{N}]*(?:(?:',
  '(?:(?:there is|this \\p{L}+ has) )?no abstracts?(?: is| was)?(?: currently)?(?: available| provided| found)?(?: for this \\p{L}+)?',
  '|(?:(?:an |the )?abstract (?:for this \\p{L}+ )?)?(?:is |was )?(?:currently )?',
  '(?:not (?:currently )?(?:available|provided|found)|unavailable|missing)(?: for this \\p{L}+)?',
  '|this \\p{L}+ does not have an abstract',
  ')(?: so a preview .*|[.!] .*)?|abstract|n/a)[^\\p{L}\\p{N}]*$',
].join(''), 'iu');

// Papers about these open with the term itself, so the word before them is not a label.
const ABSTRACT_TERMS = [
  'Algebra', 'Argumentation', 'Art', 'Data Type', 'Interpretation', 'Interpreter', 'Meaning Representation',
  'Reasoning', 'Rewriting', 'State Machine', 'Syntax', 'Visual Reasoning',
];

const LABELS = [
  /^abstract(?:\s*[:.|\u2013\u2014]\s*|\s+-+\s*|[^\S\n]*\n\s*)/i,
  /^ABSTRACT(?:\s+|-+\s*(?=[\p{Lu}\p{N}])|(?=\p{Lu}\p{Ll}))/u,
  new RegExp(`^Abstract(?:\\s+|-+\\s*)?(?!(?:${ABSTRACT_TERMS.join('|')})s?\\b)(?=["'\u201c\u2018([]*[\\p{Lu}\\p{N}])`, 'u'),
];

const stripLabel = (text) => {
  const label = LABELS.find((regex) => regex.test(text));
  return label ? text.replace(label, '') : text;
};

const normalizeWhitespace = (text) => text.replace(/\s+/g, ' ').trim();

const toPlainAbstract = (text) => normalizeWhitespace(stripLabel(stripLabel(text?.trim() ?? '')));

// A note without a period can still end with its line, as before a list of keywords.
const endSentencesAtLines = (text) => text.split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line, i) => (i > 0 && /^\p{Lu}/u.test(line) ? `. ${line}` : ` ${line}`))
  .join('');

const MARKUP = /<[^<>]*>|&#?\w+;/g;

const toComparable = (text) => text
  .replace(MARKUP, '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]/gu, '')
  .replace(/^abstract/, '');

/** Tells whether text can be an abstract, which a placeholder and any part of the paper's titles cannot. */
const isAbstract = (text, titles) => {
  const abstract = toPlainAbstract(endSentencesAtLines((text ?? '').replace(MARKUP, ' ')));
  if (!/[\p{L}\p{N}]/u.test(abstract) || PLACEHOLDER.test(abstract)) return false;
  return !titles.some((title) => typeof title === 'string' && toComparable(title).includes(toComparable(text)));
};

/** Returns the abstract a provider sent as plain text, or null when it is not one. */
const cleanProviderAbstract = (text, title) => (isAbstract(text, [title]) ? toPlainAbstract(text) : null);

export { cleanProviderAbstract, isAbstract };
