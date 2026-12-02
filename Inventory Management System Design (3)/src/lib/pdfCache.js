// Pure localStorage cache helpers for PDF extraction results.
// Kept as plain JS so the Node test-suite can exercise the same code the browser uses.

export const PARSER_VERSION = 'v3';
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
  // Never cache a zero-part extraction: a PDF that was misread once must get a
  // fresh chance when the parser or OCR settings change.
  if (!result || !Array.isArray(result.parts) || result.parts.length === 0) return;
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

/** Remove every saved extraction so a re-scan always starts from the PDF. */
export function clearPdfCache(storage) {
  try {
    if (!storage) return;
    if (typeof storage.removeItem === 'function') storage.removeItem(CACHE_NAME);
    else storage.setItem(CACHE_NAME, '{}');
  } catch {
    // Disabled storage must never break the UI.
  }
}
