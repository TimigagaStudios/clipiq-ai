const DEFAULT_HASHTAGS = ["#contentcreator", "#shorts", "#viral", "#fyp"];

/** Create a small, predictable hashtag set when no external AI provider is configured. */
export function generateHashtags({ transcript = "", title = "", limit = 8 } = {}) {
  const words = `${title} ${transcript}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
  const topical = [...new Set(words)].slice(0, Math.max(0, limit - DEFAULT_HASHTAGS.length))
    .map((word) => `#${word}`);
  return [...new Set([...topical, ...DEFAULT_HASHTAGS])].slice(0, limit);
}

const STOP_WORDS = new Set(["that", "this", "with", "from", "have", "your", "about", "video", "what", "when", "just", "they", "will", "into", "then", "than", "been", "were", "there", "their"]);
