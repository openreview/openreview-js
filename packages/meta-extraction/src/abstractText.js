const MISSING_NOTES = [
  '(?:(?:there is|this \\p{L}+ has) )?no abstracts?(?: is| was)?(?: currently)?(?: available| provided| found)?(?: for this \\p{L}+)?',
  '(?:(?:an |the )?abstract (?:for this \\p{L}+ )?)?(?:is |was )?(?:currently )?not (?:currently )?(?:available|provided|found)(?: for this \\p{L}+)?',
  '(?:(?:an |the )?abstract (?:for this \\p{L}+ )?)?(?:is |was )?(?:currently )?(?:unavailable|missing)(?: for this \\p{L}+)?',
  'this \\p{L}+ does not have an abstract',
].join('|');
const PLACEHOLDER = new RegExp(
  `^[^\\p{L}\\p{N}]*(?:(?:${MISSING_NOTES})(?: so a preview .*|[.!] .*)?|abstract|n/a)[^\\p{L}\\p{N}]*$`,
  'iu',
);

// Papers about these open with the term itself, so the word before them is not a label.
const ABSTRACT_TERMS = [
  'Algebra', 'Argumentation', 'Art', 'Data Type', 'Interpretation', 'Interpreter', 'Meaning Representation',
  'Reasoning', 'Rewriting', 'State Machine', 'Syntax', 'Visual Reasoning',
].join('|');

const MARKED_LABEL = /^abstract(?:\s*[:.|\u2013\u2014]\s*|\s+-+\s*|[^\S\n]*\n\s*)/i;

const LABELS = [
  MARKED_LABEL,
  new RegExp(`^ABSTRACT(?:\\s+(?=\\S)|-+\\s*(?=[\\p{Lu}\\p{N}])|(?=\\p{Lu}\\p{Ll}))(?!(?:${ABSTRACT_TERMS}|${ABSTRACT_TERMS.toLowerCase()}|${ABSTRACT_TERMS.toUpperCase()})[sS]?\\b)`, 'u'),
  new RegExp(`^Abstract(?:\\s+|-+\\s*)?(?!(?:${ABSTRACT_TERMS})s?\\b)(?=["'\u201c\u2018([]*[\\p{Lu}\\p{N}])`, 'u'),
];

const stripLabel = (text) => {
  const label = LABELS.find((regex) => regex.test(text));
  // What follows a label is a second one only when it is marked, since a real first word can be "Abstract" too.
  return label ? text.replace(label, '').replace(MARKED_LABEL, '') : text;
};

const normalizeWhitespace = (text) => text.replace(/\s+/g, ' ').trim();

const toPlainAbstract = (text) => normalizeWhitespace(stripLabel(text?.trim() ?? ''));

// A note without a period can still end with its line, as before a list of keywords.
const endSentencesAtLines = (text) => text.split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line, i, lines) => (/^\p{Lu}/u.test(lines[i + 1] ?? '') && !/[.!]$/.test(line) ? `${line}. ` : `${line} `))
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

/** Tells whether text is a title or says that there is no abstract, unlike a blank text or a heading. */
const isTitleOrNote = (text, titles) => toComparable(text).replaceAll('abstract', '') !== '' && !isAbstract(text, titles);

/** Returns the abstract a provider sent as plain text, or null when it is not one. */
const cleanProviderAbstract = (text, title) => {
  const abstract = toPlainAbstract(text);
  return isAbstract(text, [title]) && isAbstract(abstract, [title]) ? abstract : null;
};

export { cleanProviderAbstract, isAbstract, isTitleOrNote };
