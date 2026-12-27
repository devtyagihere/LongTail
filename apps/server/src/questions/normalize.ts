/** Canonical form used for matching typed guesses against listed answers. */
export function normalize(input: string): string {
  let s = input.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  s = s.replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/#/g, ' sharp ');
  // Blood groups: "O-" means "O negative". Must run before punctuation is stripped.
  s = s.replace(/\b(ab|a|b|o)\s*[-−–](?=\s|$)/g, '$1 negative');
  s = s.replace(/['’`]/g, '');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  // Drop a leading article, but keep the "a" of "A positive".
  s = s.replace(/^(?:the|a|an) (?!positive|negative|plus)(?=.)/, '');
  s = s.replace(/\bst\b/g, 'saint').replace(/\bmt\b/g, 'mount');
  const asNumber = wordsToNumber(s);
  return asNumber === null ? s : String(asNumber);
}

/** Spacing differences never matter: "spider man" equals "spiderman". */
export function squash(normalized: string): string {
  return normalized.replace(/ /g, '');
}

export function singular(squashed: string): string {
  if (squashed.length < 4) return squashed;
  if (squashed.endsWith('ies')) return `${squashed.slice(0, -3)}y`;
  if (/(?:ch|sh|x|ss|o)es$/.test(squashed)) return squashed.slice(0, -2);
  if (squashed.endsWith('s') && !squashed.endsWith('ss')) return squashed.slice(0, -1);
  return squashed;
}

const GENERIC = /^(?:the )?(?:river|mount|lake|sea of|strait of) | (?:river|lake|mountain|mountains|desert|island|islands|falls|strait)$/g;

/** Removes words people add around a place name: "river nile", "sahara desert". */
export function stripGeneric(normalized: string): string {
  return normalized.replace(GENERIC, '').trim();
}

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** "one hundred and eighty" -> 180. Returns null unless the whole string is a number in words. */
export function wordsToNumber(text: string): number | null {
  if (!text || /\d/.test(text)) return null;
  const words = text.split(' ').filter((w) => w !== 'and');
  if (words.length === 0 || words.length > 8) return null;
  let total = 0;
  let current = 0;
  let seen = false;
  for (const word of words) {
    const unit = UNITS.indexOf(word);
    const ten = TENS.indexOf(word);
    if (unit >= 0) {
      current += unit;
      seen = true;
    } else if (ten >= 2) {
      current += ten * 10;
      seen = true;
    } else if (word === 'hundred' && seen) {
      current *= 100;
    } else if (word === 'thousand' && seen) {
      total += current * 1000;
      current = 0;
    } else {
      return null;
    }
  }
  return seen ? total + current : null;
}

/** Optimal string alignment distance, abandoning early once it exceeds `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length]!;
}
