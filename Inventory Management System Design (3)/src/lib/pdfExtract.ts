// Browser-side parts extraction. pdf.js reads the text layer; scanned pages are OCR'd with
// Tesseract.js. Workers, WASM and English language data are bundled in public/tess, so this
// works offline. Extraction results are cached by PDF fingerprint for fast repeat uploads.

import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker, createScheduler, type Scheduler } from 'tesseract.js'
import { cacheKey, readCache, writeCache } from './pdfCache.js'
import {
  inferCategory,
  rowsFromOcrText,
  rowsFromTextItems,
  splitQuantityRuns,
  textLines,
} from './pdfParse.js'

export { inferCategory, splitQuantityRuns }

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface ExtractedPart {
  name: string
  category: string
  quantity: number
  sortOrder: number
  included: boolean
  serialNumber: string
}

export interface ExtractionProgress {
  phase: 'reading' | 'ocr'
  page: number
  pages: number
  percent: number
  detail: string
}

export interface ExtractionResult {
  parts: ExtractedPart[]
  usedOcr: boolean
  pageCount: number
  fromCache?: boolean
  /** Text was present but no parts were recognised; OCR may help. */
  suggestOcr?: boolean
}

export interface ExtractionOptions {
  /** OCR every page, even when a readable text layer exists. */
  forceOcr?: boolean
  /** Ignore a saved extraction for this file. */
  ignoreCache?: boolean
}

const ASSET_DIR = (() => {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/tess/`
})()

const OCR_SCALE = 2
const OCR_RETRY_SCALE = 3
/** Short documents with a text layer but no matches get an automatic OCR pass. */
const AUTO_OCR_MAX_PAGES = 8

let ocrScheduler: Promise<Scheduler> | null = null
let warmStarted = false

function workerOptions() {
  return {
    workerPath: `${ASSET_DIR}worker.min.js`,
    workerBlobURL: false,
    corePath: ASSET_DIR,
    langPath: ASSET_DIR,
    cacheMethod: 'none' as const,
  }
}

/** Up to three workers: faster than two on 4+ core machines, still memory-safe. */
function workerCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.max(1, Math.min(3, cores - 1))
}

async function getOcrScheduler(): Promise<Scheduler> {
  if (!ocrScheduler) {
    ocrScheduler = (async () => {
      const scheduler = createScheduler()
      for (let i = 0; i < workerCount(); i++) {
        scheduler.addWorker(await createWorker('eng', 1, workerOptions()))
      }
      return scheduler
    })().catch((error) => {
      ocrScheduler = null
      throw error
    })
  }
  return ocrScheduler
}

/** Called on idle after sign-in so OCR is warm before the user chooses a PDF. */
export function warmUpExtractors(): void {
  if (warmStarted || typeof window === 'undefined') return
  warmStarted = true
  const start = () => { void getOcrScheduler().catch(() => {}) }
  const idle = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined
  if (idle) idle(start, { timeout: 3000 })
  else window.setTimeout(start, 1200)
}

// ─── Fingerprint cache ──────────────────────────────────────────────────────────

async function fingerprint(bytes: Uint8Array): Promise<string | null> {
  try {
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const digest = await crypto.subtle.digest('SHA-256', buffer)
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return null // e.g. non-secure context; extraction still works, just without a cache
  }
}

/** localStorage can be unavailable (private mode, disabled storage); degrade gracefully. */
function cacheStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

// ─── Parsing helpers ────────────────────────────────────────────────────────────

function toParts(rows: Array<{ quantity: number; name: string }>): ExtractedPart[] {
  const merged = new Map<string, ExtractedPart>()
  for (const row of rows) {
    const key = row.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    const existing = merged.get(key)
    if (existing) {
      existing.quantity = Math.min(10000, existing.quantity + row.quantity)
    } else {
      merged.set(key, {
        name: row.name,
        category: inferCategory(row.name),
        quantity: row.quantity,
        sortOrder: merged.size,
        included: true,
        serialNumber: '',
      })
    }
  }
  return [...merged.values()]
}

async function renderPageToCanvas(page: pdfjsLib.PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale })
  const ratio = Math.min(1, 4096 / base.width, 8192 / base.height)
  const viewport = ratio < 1 ? page.getViewport({ scale: scale * ratio }) : base
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser cannot create a canvas for OCR.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const task = (page as any).render({ canvasContext: ctx, canvas, viewport })
  if (task?.promise) await task.promise
  return canvas
}

function ocrRows(result: any): Array<{ quantity: number; name: string }> {
  return rowsFromOcrText(result?.data?.text)
}

function cancelled(): DOMException {
  return new DOMException('Extraction cancelled', 'AbortError')
}

// ─── Main extraction ────────────────────────────────────────────────────────────

export async function extractPartsFromPdf(
  file: Blob,
  onProgress: (progress: ExtractionProgress) => void,
  signal?: AbortSignal,
  options: ExtractionOptions = {}
): Promise<ExtractionResult> {
  const forceOcr = Boolean(options.forceOcr)
  const ignoreCache = Boolean(options.ignoreCache)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const hash = await fingerprint(bytes)
  const key = hash ? cacheKey(hash, file.size) : null

  if (key && !ignoreCache && !forceOcr) {
    const cached = readCache(cacheStorage(), key)
    if (cached) {
      onProgress({
        phase: 'reading', page: cached.pageCount, pages: cached.pageCount,
        percent: 100, detail: 'Using saved extraction',
      })
      return { ...cached, fromCache: true }
    }
  }

  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise
  const pageCount = pdf.numPages
  const pageRows: Array<Array<{ quantity: number; name: string }>> = Array.from({ length: pageCount }, () => [])
  const scannedPages: number[] = []
  const textOnlyPages: number[] = []

  // Pass 1 — read text layers and note which pages need OCR.
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    if (signal?.aborted) throw cancelled()
    onProgress({
      phase: 'reading', page: pageNumber, pages: pageCount,
      percent: Math.round((pageNumber / pageCount) * 30),
      detail: `Reading page ${pageNumber} of ${pageCount}`,
    })

    if (forceOcr) {
      onProgress({
        phase: 'ocr', page: pageNumber, pages: pageCount, percent: 30,
        detail: `Preparing scanned page ${pageNumber} of ${pageCount}`,
      })
      scannedPages.push(pageNumber)
      continue
    }

    const page = await pdf.getPage(pageNumber)
    const textContent = await page.getTextContent()
    const items = textContent.items as any[]
    const lines = textLines(items)
    const found = rowsFromTextItems(items)
    const compact = lines.join(' ').replace(/\s/g, '')

    if (found.length === 0 && compact.length < 40) {
      onProgress({
        phase: 'ocr', page: pageNumber, pages: pageCount, percent: 30,
        detail: `Preparing scanned page ${pageNumber} of ${pageCount}`,
      })
      scannedPages.push(pageNumber)
    } else if (found.length === 0) {
      // A text layer exists but uses an unsupported layout. Short documents get
      // an automatic OCR pass; longer ones offer it from the empty state.
      textOnlyPages.push(pageNumber)
    } else {
      pageRows[pageNumber - 1] = found
    }
    page.cleanup()
  }

  if (!forceOcr && scannedPages.length === 0 && textOnlyPages.length > 0 && pageCount <= AUTO_OCR_MAX_PAGES) {
    for (const pageNumber of textOnlyPages) {
      if (signal?.aborted) throw cancelled()
      onProgress({
        phase: 'ocr', page: pageNumber, pages: pageCount, percent: 30,
        detail: `Preparing scanned page ${pageNumber} of ${pageCount}`,
      })
      scannedPages.push(pageNumber)
    }
    textOnlyPages.length = 0
  }

  // Pass 2 — OCR scanned pages in parallel batches. Rendering in batches keeps memory low:
  // a full-size page canvas can be tens of MB, so we never hold all pages at once.
  if (scannedPages.length > 0) {
    if (signal?.aborted) throw cancelled()
    let scheduler: Scheduler
    try {
      scheduler = await getOcrScheduler()
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`OCR could not start (${detail}). Check that the public/tess folder is present.`)
    }

    const batchSize = workerCount()
    const total = scannedPages.length
    let completed = 0
    const percent = () => 30 + Math.round((completed / total) * 70)

    for (let i = 0; i < scannedPages.length; i += batchSize) {
      const batch = scannedPages.slice(i, i + batchSize)
      const canvases: Array<{ pageNumber: number; canvas: HTMLCanvasElement }> = []
      for (const pageNumber of batch) {
        if (signal?.aborted) throw cancelled()
        onProgress({
          phase: 'ocr', page: pageNumber, pages: pageCount, percent: percent(),
          detail: `Preparing scanned page ${pageNumber} of ${pageCount} (${completed}/${total})`,
        })
        const page = await pdf.getPage(pageNumber)
        canvases.push({ pageNumber, canvas: await renderPageToCanvas(page, OCR_SCALE) })
        page.cleanup()
      }

      const results = await Promise.all(canvases.map(async ({ pageNumber, canvas }) => {
        if (signal?.aborted) throw cancelled()
        onProgress({
          phase: 'ocr', page: pageNumber, pages: pageCount, percent: percent(),
          detail: `Reading scanned page ${pageNumber} of ${pageCount} (${completed}/${total})`,
        })
        const result = await scheduler.addJob('recognize', canvas, {}, { text: true })
        return { pageNumber, rows: ocrRows(result) }
      }))

      // Count each page once, even if it is retried below.
      for (const item of results) {
        completed += 1
        onProgress({
          phase: 'ocr', page: item.pageNumber, pages: pageCount, percent: percent(),
          detail: `Read page ${item.pageNumber} of ${pageCount} (${completed}/${total})`,
        })
      }

      // Adaptive retry: a page that produced no parts at lower resolution gets one sharp pass.
      for (const item of results) {
        if (item.rows.length > 0) continue
        if (signal?.aborted) throw cancelled()
        onProgress({
          phase: 'ocr', page: item.pageNumber, pages: pageCount, percent: percent(),
          detail: `Re-reading page ${item.pageNumber} at higher resolution (${completed}/${total})`,
        })
        const page = await pdf.getPage(item.pageNumber)
        const sharp = await renderPageToCanvas(page, OCR_RETRY_SCALE)
        page.cleanup()
        const result = await scheduler.addJob('recognize', sharp, {}, { text: true })
        item.rows = ocrRows(result)
      }

      for (const item of results) pageRows[item.pageNumber - 1] = item.rows
    }
  }

  await pdf.destroy()
  if (signal?.aborted) throw cancelled()
  const parts = toParts(pageRows.flat())
  const usedOcr = scannedPages.length > 0
  const result: ExtractionResult = {
    parts,
    usedOcr,
    pageCount,
    suggestOcr: parts.length === 0 && textOnlyPages.length > 0,
  }
  if (key) writeCache(cacheStorage(), key, result)
  return result
}
