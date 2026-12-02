export interface CachedExtraction {
  parts: any[]
  usedOcr: boolean
  pageCount: number
  at: number
}

export declare const PARSER_VERSION: string
export declare const CACHE_NAME: string
export declare const MAX_CACHE_ENTRIES: number

export declare function cacheKey(hash: string, size: number): string
export declare function readCache(storage: Storage | null, key: string): CachedExtraction | null
export declare function writeCache(
  storage: Storage | null,
  key: string,
  result: { parts: any[]; usedOcr: boolean; pageCount: number }
): void
export declare function clearPdfCache(storage: Storage | null): void
