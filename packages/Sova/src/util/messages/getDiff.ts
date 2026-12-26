import { diffChars } from 'diff';

export default function getDiff(before: string, after: string, maxLength = Infinity) {
  // A formatted diff contains at least the longer input, even before markup.
  if (Math.max(before.length, after.length) > maxLength) return null;
  if (before === after) return before;

  try {
    // Every added or removed character uses at least one code unit. Unchanged
    // text occurs in both inputs but only once in the result. A diff that fits
    // can therefore have at most 2 * maxLength - (before + after) edits.
    const maxEditLength = 2 * maxLength - before.length - after.length;
    const diff = diffChars(before, after, { maxEditLength });
    if (!diff) return null;
    const formatted = diff.map(part => part.added ? `**${part.value}**` : part.removed ? `~~${part.value}~~` : part.value).join('');
    return formatted.length <= maxLength ? formatted : null;
  }
  catch (err) {
    logger.warn(err);
    return null;
  }
}
