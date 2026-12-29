import sanitizeHtml from "sanitize-html";
import {
  englishDataset,
  englishRecommendedTransformers,
  pattern,
  DataSet,
  RegExpMatcher,
} from "obscenity";

export const REVIEW_TEXT_MAX_LENGTH = 2000;

// Ordinary words, mostly food, that the lists below would otherwise block.
const SAFE_WORDS =
  /\b(?:cumin\w*|assort\w*|shii?take\w*|rapeseeds?|fagioli|spotted dick|pussy willows?|dickson|dickinson|cum laude|retardants?)\b/gi;

// Hindi words in Latin letters. "|" marks a word boundary. Doubled letters are
// collapsed before matching, so write each letter once except b, e, o, l, s, g.
// Words that are also names or places (Lund, Randi, Gandhi) are left out.
const HINGLISH_PATTERNS = [
  pattern`|chutiy`,
  pattern`|chutia`,
  pattern`|chut|`,
  pattern`madarchod`,
  pattern`maderchod`,
  pattern`|behenchod`,
  pattern`|behnchod`,
  pattern`|bhenchod`,
  pattern`|bhen chod`,
  pattern`|behen chod`,
  pattern`|benchod`,
  pattern`|bahenchod`,
  pattern`|bhosdi`,
  pattern`|bhosadi`,
  pattern`|bhosda`,
  pattern`|gandu|`,
  pattern`|gand|`,
  pattern`|lauda|`,
  pattern`|laude|`,
  pattern`|lavda|`,
  pattern`|lavde|`,
  pattern`|lawda|`,
  pattern`|jhant`,
  pattern`|haramzad`,
  pattern`|haramkhor`,
  pattern`|harami|`,
];

// The matcher above only looks at Latin letters, so Devanagari is separate.
const DEVANAGARI_WORDS =
  /चूतिय|चुतिय|मादरचोद|बहनचोद|बहिनचोद|भेनचोद|भोसड़|भोसड़|गांडू|गाण्डू|हरामज़ाद|हरामज़ाद|हरामजाद|हरामखोर/;

const matcher = new RegExpMatcher({
  ...new DataSet<{ originalWord: string }>().addAll(englishDataset).build(),
  ...englishRecommendedTransformers,
});
const hinglishMatcher = new RegExpMatcher({
  blacklistedTerms: HINGLISH_PATTERNS.map((p, id) => ({ id, pattern: p })),
  ...englishRecommendedTransformers,
});

export const hasBadWords = (value: string): boolean => {
  const text = value.replace(SAFE_WORDS, " ");
  return (
    matcher.hasMatch(text) ||
    hinglishMatcher.hasMatch(text) ||
    DEVANAGARI_WORDS.test(text)
  );
};

// Returns plain text, not HTML: "Salt & pepper" and "I <3 this" stay as typed.
// Repeats until stable so that encoded tags ("&lt;script&gt;") are removed too.
export const stripHtml = (value: string): string => {
  let current = value;
  for (;;) {
    const next = sanitizeHtml(current, { allowedTags: [], allowedAttributes: {} })
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
    if (next.length >= current.length) return next.trim();
    current = next;
  }
};
