import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CACHE_NAME, MAX_CACHE_ENTRIES, PARSER_VERSION,
  cacheKey, clearPdfCache, readCache, writeCache,
} from '../src/lib/pdfCache.js';

function fakeStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    values,
  };
}

const result = (name) => ({
  parts: [{ name, category: 'Accessory', quantity: 1, sortOrder: 0, included: true, serialNumber: '' }],
  usedOcr: false,
  pageCount: 1,
});

test('cache key includes parser version, hash and file size', () => {
  const key = cacheKey('abc', 123);
  assert.equal(key, `${PARSER_VERSION}:abc:123`);
  assert.notEqual(cacheKey('abc', 124), key);
});

test('a stored extraction is read back unchanged', () => {
  const storage = fakeStorage();
  const key = cacheKey('hash1', 100);
  assert.equal(readCache(storage, key), null);
  writeCache(storage, key, result('Cross axle 2m'));
  const cached = readCache(storage, key);
  assert.equal(cached.parts[0].name, 'Cross axle 2m');
  assert.equal(cached.pageCount, 1);
  assert.ok(cached.at > 0);
});

test('the cache prunes old entries so it stays bounded', () => {
  const storage = fakeStorage();
  for (let i = 0; i < MAX_CACHE_ENTRIES + 5; i++) {
    writeCache(storage, cacheKey(`hash${i}`, i), result(`Part ${i}`));
    // Stagger timestamps so the first entries are unambiguously oldest.
    const entries = JSON.parse(storage.getItem(CACHE_NAME));
    entries[cacheKey(`hash${i}`, i)].at = i;
    storage.setItem(CACHE_NAME, JSON.stringify(entries));
  }
  const entries = JSON.parse(storage.getItem(CACHE_NAME));
  assert.equal(Object.keys(entries).length, MAX_CACHE_ENTRIES);
  assert.equal(readCache(storage, cacheKey('hash0', 0)), null);
  assert.ok(readCache(storage, cacheKey(`hash${MAX_CACHE_ENTRIES + 4}`, MAX_CACHE_ENTRIES + 4)));
});

test('an empty extraction is never cached, so a PDF can be scanned again', () => {
  const storage = fakeStorage();
  const key = cacheKey('empty', 100);
  writeCache(storage, key, { parts: [], usedOcr: false, pageCount: 2 });
  assert.equal(readCache(storage, key), null);
  assert.equal(storage.getItem(CACHE_NAME), null);
});

test('clearing the cache removes every saved extraction', () => {
  const storage = fakeStorage();
  const key = cacheKey('clear-me', 100);
  writeCache(storage, key, result('Cross axle 2m'));
  assert.ok(readCache(storage, key));
  clearPdfCache(storage);
  assert.equal(readCache(storage, key), null);
  assert.doesNotThrow(() => clearPdfCache(null));
});

test('corrupt or unavailable storage never throws', () => {
  const storage = fakeStorage();
  storage.setItem(CACHE_NAME, '{not json');
  assert.equal(readCache(storage, cacheKey('x', 1)), null);
  assert.doesNotThrow(() => writeCache(storage, cacheKey('x', 1), result('Part')));
  assert.equal(readCache(null, cacheKey('x', 1)), null);
  assert.doesNotThrow(() => writeCache(null, cacheKey('x', 1), result('Part')));
});
