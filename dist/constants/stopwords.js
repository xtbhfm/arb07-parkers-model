"use strict";
/**
 * Stop words to filter out during keyword extraction
 * These words don't help distinguish markets
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOP_WORDS = void 0;
exports.extractKeywords = extractKeywords;
exports.jaccardSimilarity = jaccardSimilarity;
exports.keywordOverlap = keywordOverlap;
exports.STOP_WORDS = new Set([
    // Articles
    'a', 'an', 'the',
    // Prepositions
    'in', 'on', 'at', 'to', 'for', 'of', 'by', 'with', 'from', 'into',
    'during', 'before', 'after', 'above', 'below', 'between', 'under', 'over',
    // Conjunctions
    'and', 'or', 'but', 'if', 'then', 'than', 'so', 'yet', 'nor',
    // Common verbs
    'will', 'be', 'is', 'are', 'was', 'were', 'been', 'being',
    'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing',
    'can', 'could', 'would', 'should', 'may', 'might', 'must',
    'get', 'got', 'getting',
    // Pronouns
    'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'she', 'it',
    'him', 'her', 'his', 'its', 'they', 'them', 'their',
    // Question/demonstrative words
    'this', 'that', 'these', 'those', 'which', 'what', 'when', 'where',
    'how', 'why', 'who', 'whom', 'whose',
    // Market-specific noise
    'market', 'markets', 'resolve', 'resolves', 'resolved', 'resolution',
    'yes', 'no', 'outcome', 'outcomes', 'price', 'prices',
    'prediction', 'predict', 'event', 'events',
    // Common filler
    'any', 'all', 'some', 'each', 'every', 'both', 'few', 'more', 'most',
    'other', 'such', 'only', 'own', 'same', 'just', 'also', 'very',
    'about', 'up', 'down', 'out', 'off', 'here', 'there', 'now', 'then'
]);
/**
 * Extract meaningful keywords from text
 */
function extractKeywords(text) {
    if (!text)
        return [];
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ') // Remove punctuation
        .split(/\s+/)
        .filter(word => word.length > 2) // Skip very short words
        .filter(word => !exports.STOP_WORDS.has(word))
        .filter((word, index, arr) => arr.indexOf(word) === index); // Dedupe
}
/**
 * Calculate Jaccard similarity between two keyword sets
 */
function jaccardSimilarity(keywords1, keywords2) {
    if (keywords1.length === 0 || keywords2.length === 0)
        return 0;
    const set1 = new Set(keywords1);
    const set2 = new Set(keywords2);
    const intersection = [...set1].filter(x => set2.has(x)).length;
    const union = new Set([...set1, ...set2]).size;
    return intersection / union;
}
/**
 * Calculate keyword overlap ratio
 */
function keywordOverlap(keywords1, keywords2) {
    if (keywords1.length === 0 || keywords2.length === 0)
        return 0;
    const set1 = new Set(keywords1);
    const set2 = new Set(keywords2);
    const intersection = [...set1].filter(x => set2.has(x)).length;
    const minSize = Math.min(set1.size, set2.size);
    return intersection / minSize;
}
