import { RE2JS } from 're2js';

export default function reactionPattern(pattern: string, flags?: string) {
  return RE2JS.compile(pattern,
    (flags?.includes('i') ? RE2JS.CASE_INSENSITIVE : 0)
    | (flags?.includes('m') ? RE2JS.MULTILINE : 0)
    | (flags?.includes('s') ? RE2JS.DOTALL : 0));
}
