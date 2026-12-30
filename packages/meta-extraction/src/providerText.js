const PLACEHOLDER = /^(?:no abstract(?: is)?(?: available)?|abstract(?:(?: is)? not available)?|n\/a)\.?$/i;

// Some papers open with a term such as "Abstract Meaning Representation", so a space alone does not end the label.
const LABELS = [
  /^abstract(?:\s*[:.\u2013\u2014]\s*|\s+-\s+|[^\S\n]*\n\s*)/i,
  /^ABSTRACT\s+/,
  /^Abstract\s+(?=\p{Lu}\p{L}*\s+\P{Lu})/u,
];

const stripLabel = (text) => {
  const label = LABELS.find((regex) => regex.test(text));
  return label ? text.replace(label, '') : text;
};

const normalizeWhitespace = (text) => text.replace(/\s+/g, ' ').trim();

const toComparable = (text) => normalizeWhitespace(text).replace(/\.$/, '').toLowerCase();

/** Returns the abstract a provider sent as plain text, or null when it is a placeholder or the title. */
const cleanProviderAbstract = (text, title) => {
  const trimmedText = text?.trim() ?? '';
  if (PLACEHOLDER.test(trimmedText)) return null;
  const abstract = normalizeWhitespace(stripLabel(trimmedText));
  if (!abstract || PLACEHOLDER.test(abstract)) return null;
  return title && toComparable(abstract) === toComparable(title) ? null : abstract;
};

export { cleanProviderAbstract };
