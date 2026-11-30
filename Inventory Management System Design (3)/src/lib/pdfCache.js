// Pure localStorage cache helpers for PDF extraction results.
// Kept as plain JS so the Node test-suite can exercise the same code the browser uses.

export const PARSER_VERSION = 'v2';
export const CACHE_NAME = 'felta-pdf-extractions';
export const MAX_CACHE_ENTRIES = 20;

export function cacheKey(hash, size) {
  return `${PARSER_VERSION}:${hash}:${size}`;
}

export function readCache(storage, key) {
  try {
    const raw = storage?.getItem(CACHE_NAME);
    if (!raw) return null;
    const entries = JSON.parse(raw);
    return entries[key] || null;
  } catch {
    return null;
  }
}

export function writeCache(storage, key, result) {
  try {
    const raw = storage?.getItem(CACHE_NAME);
    const entries = raw ? JSON.parse(raw) : {};
    entries[key] = {
      parts: result.parts,
      usedOcr: result.usedOcr,
      pageCount: result.pageCount,
      at: Date.now(),
    };
    const keys = Object.keys(entries).sort((a, b) => entries[b].at - entries[a].at);
    for (const old of keys.slice(MAX_CACHE_ENTRIES)) delete entries[old];
    storage?.setItem(CACHE_NAME, JSON.stringify(entries));
  } catch {
    // A full or disabled localStorage must never break extraction.
  }
}
