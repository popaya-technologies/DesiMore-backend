"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripHtml = exports.hasBadWords = exports.REVIEW_TEXT_MAX_LENGTH = void 0;
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const obscenity_1 = require("obscenity");
exports.REVIEW_TEXT_MAX_LENGTH = 2000;
// Ordinary words, mostly food, that the lists below would otherwise block.
const SAFE_WORDS = /\b(?:cumin\w*|assort\w*|shii?take\w*|rapeseeds?|fagioli|spotted dick|pussy willows?|dickson|dickinson|cum laude|retardants?)\b/gi;
// Hindi words in Latin letters. "|" marks a word boundary. Doubled letters are
// collapsed before matching, so write each letter once except b, e, o, l, s, g.
// Words that are also names or places (Lund, Randi, Gandhi) are left out.
const HINGLISH_PATTERNS = [
    (0, obscenity_1.pattern) `|chutiy`,
    (0, obscenity_1.pattern) `|chutia`,
    (0, obscenity_1.pattern) `|chut|`,
    (0, obscenity_1.pattern) `madarchod`,
    (0, obscenity_1.pattern) `maderchod`,
    (0, obscenity_1.pattern) `|behenchod`,
    (0, obscenity_1.pattern) `|behnchod`,
    (0, obscenity_1.pattern) `|bhenchod`,
    (0, obscenity_1.pattern) `|bhen chod`,
    (0, obscenity_1.pattern) `|behen chod`,
    (0, obscenity_1.pattern) `|benchod`,
    (0, obscenity_1.pattern) `|bahenchod`,
    (0, obscenity_1.pattern) `|bhosdi`,
    (0, obscenity_1.pattern) `|bhosadi`,
    (0, obscenity_1.pattern) `|bhosda`,
    (0, obscenity_1.pattern) `|gandu|`,
    (0, obscenity_1.pattern) `|gand|`,
    (0, obscenity_1.pattern) `|lauda|`,
    (0, obscenity_1.pattern) `|laude|`,
    (0, obscenity_1.pattern) `|lavda|`,
    (0, obscenity_1.pattern) `|lavde|`,
    (0, obscenity_1.pattern) `|lawda|`,
    (0, obscenity_1.pattern) `|jhant`,
    (0, obscenity_1.pattern) `|haramzad`,
    (0, obscenity_1.pattern) `|haramkhor`,
    (0, obscenity_1.pattern) `|harami|`,
];
// The matcher above only looks at Latin letters, so Devanagari is separate.
const DEVANAGARI_WORDS = /चूतिय|चुतिय|मादरचोद|बहनचोद|बहिनचोद|भेनचोद|भोसड़|भोसड़|गांडू|गाण्डू|हरामज़ाद|हरामज़ाद|हरामजाद|हरामखोर/;
const matcher = new obscenity_1.RegExpMatcher(Object.assign(Object.assign({}, new obscenity_1.DataSet().addAll(obscenity_1.englishDataset).build()), obscenity_1.englishRecommendedTransformers));
const hinglishMatcher = new obscenity_1.RegExpMatcher(Object.assign({ blacklistedTerms: HINGLISH_PATTERNS.map((p, id) => ({ id, pattern: p })) }, obscenity_1.englishRecommendedTransformers));
const hasBadWords = (value) => {
    const text = value.replace(SAFE_WORDS, " ");
    return (matcher.hasMatch(text) ||
        hinglishMatcher.hasMatch(text) ||
        DEVANAGARI_WORDS.test(text));
};
exports.hasBadWords = hasBadWords;
// Returns plain text, not HTML: "Salt & pepper" and "I <3 this" stay as typed.
// Repeats until stable so that encoded tags ("&lt;script&gt;") are removed too.
const stripHtml = (value) => {
    let current = value;
    for (;;) {
        const next = (0, sanitize_html_1.default)(current, { allowedTags: [], allowedAttributes: {} })
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, "&");
        if (next.length >= current.length)
            return next.trim();
        current = next;
    }
};
exports.stripHtml = stripHtml;
