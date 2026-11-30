// Browser-side parts extraction. pdf.js reads the text layer; scanned pages are OCR'd with
// Tesseract.js. Workers, WASM and English language data are bundled in public/tess, so this
// works offline. Extraction results are cached by PDF fingerprint for fast repeat uploads.

import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker, createScheduler, type Scheduler } from 'tesseract.js'
import { cacheKey, readCache, writeCache } from './pdfCache.js'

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
}

const ASSET_DIR = (() => {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/tess/`
})()

const OCR_SCALE = 2
const OCR_RETRY_SCALE = 3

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

/** Two workers is a good balance: roughly twice the speed of one without doubling memory too far. */
function workerCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.max(1, Math.min(2, cores - 1))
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

export function inferCategory(name: string): string {
  const n = name.toLowerCase()
  if (/(smart )?hub|ev3 brick|programmable brick|controller/.test(n)) return 'Controller Hub'
  if (/motor|servo/.test(n)) return 'Motor'
  if (/sensor|ultrasonic|gyro|colour|color|infrared/.test(n)) return 'Sensor'
  if (/battery|power pack/.test(n)) return 'Battery'
  if (/axle|beam|plate|connector|wheel|tyre|tire|peg|biscuit|tile|gear|ball|tube|rod|clip|rubber|track|brick|cross block/.test(n)) return 'Accessory'
  return 'Robotics Kit'
}

/**
 * Split "10x Cross axle ... 1xLarge Hub" into quantity/name pairs. The `x` must be followed
 * by a letter, so sizes such as "ø24x7mm" and "2x2" are not mistaken for quantities.
 */
export function splitQuantityRuns(text: string): Array<{ quantity: number; name: string }> {
  const found: Array<{ quantity: number; name: string }> = []
  const pattern = /(^|[^0-9A-Za-z])(\d{1,3})\s*[xX]\s*(?=[A-Za-z])/g
  const matches = [...text.matchAll(pattern)]
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const nameStart = m.index! + m[0].length
    const nameEnd = i + 1 < matches.length ? matches[i + 1].index! : text.length
    const name = text.slice(nameStart, nameEnd)
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—:;,]+|[\s\-–—:;,]+$/g, '')
      .slice(0, 160)
    if (name.length < 2 || !/[A-Za-z]/.test(name)) continue
    const quantity = Number(m[2])
    if (quantity < 1 || quantity > 10000) continue
    found.push({ quantity, name })
  }
  return found
}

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
  const text = result?.data?.text || ''
  return text.split(/\r?\n/).flatMap(splitQuantityRuns)
}

// ─── Main extraction ────────────────────────────────────────────────────────────

export async function extractPartsFromPdf(
  file: Blob,
  onProgress: (progress: ExtractionProgress) => void,
  signal?: AbortSignal
): Promise<ExtractionResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const hash = await fingerprint(bytes)
  const key = hash ? cacheKey(hash, file.size) : null

  if (key) {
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
  let usedOcr = false

  // Pass 1 — read text layers and note which pages need OCR.
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    if (signal?.aborted) throw new DOMException('Extraction cancelled', 'AbortError')
    onProgress({
      phase: 'reading', page: pageNumber, pages: pageCount,
      percent: Math.round((pageNumber / pageCount) * 30),
      detail: `Reading page ${pageNumber} of ${pageCount}`,
    })

    const page = await pdf.getPage(pageNumber)
    const textContent = await page.getTextContent()
    const items = (textContent.items as any[]).filter(
      (item): item is { str: string; transform: number[] } =>
        typeof item?.str === 'string' && Array.isArray(item?.transform)
    )
    // pdf.js returns items in logical reading order; sorting by coordinates separates columns.
    const text = items.map((item) => item.str.trim()).filter(Boolean).join(' ')
    const found = splitQuantityRuns(text)

    if (found.length === 0 && text.replace(/\s/g, '').length < 40) {
      usedOcr = true
      onProgress({
        phase: 'ocr', page: pageNumber, pages: pageCount, percent: 30,
        detail: `Preparing scanned page ${pageNumber} of ${pageCount}`,
      })
      scannedPages.push(pageNumber)
    } else {
      pageRows[pageNumber - 1] = found
    }
    page.cleanup()
  }

  // Pass 2 — OCR scanned pages in parallel batches. Rendering in batches keeps memory low:
  // a full-size page canvas can be tens of MB, so we never hold all pages at once.
  if (scannedPages.length > 0) {
    if (signal?.aborted) throw new DOMException('Extraction cancelled', 'AbortError')
    const scheduler = await getOcrScheduler()
    const batchSize = workerCount()
    let completed = 0
    const report = (pageNumber: number) => {
      completed += 1
      const fraction = Math.min(1, completed / scannedPages.length)
      onProgress({
        phase: 'ocr', page: pageNumber, pages: pageCount,
        percent: 30 + Math.round(fraction * 70),
        detail: `Reading scanned page ${pageNumber} of ${pageCount} (${Math.min(completed, scannedPages.length)}/${scannedPages.length})`,
      })
    }

    for (let i = 0; i < scannedPages.length; i += batchSize) {
      const batch = scannedPages.slice(i, i + batchSize)
      const canvases: Array<{ pageNumber: number; canvas: HTMLCanvasElement }> = []
      for (const pageNumber of batch) {
        const page = await pdf.getPage(pageNumber)
        canvases.push({ pageNumber, canvas: await renderPageToCanvas(page, OCR_SCALE) })
        page.cleanup()
      }

      const results = await Promise.all(canvases.map(async ({ pageNumber, canvas }) => {
        const result = await scheduler.addJob('recognize', canvas, {}, { text: true })
        report(pageNumber)
        return { pageNumber, rows: ocrRows(result) }
      }))

      // Adaptive retry: a page that produced no parts at lower resolution gets one sharp pass.
      for (const item of results) {
        if (item.rows.length > 0) continue
        if (signal?.aborted) throw new DOMException('Extraction cancelled', 'AbortError')
        const page = await pdf.getPage(item.pageNumber)
        const sharp = await renderPageToCanvas(page, OCR_RETRY_SCALE)
        page.cleanup()
        const result = await scheduler.addJob('recognize', sharp, {}, { text: true })
        item.rows = ocrRows(result)
        report(item.pageNumber)
      }

      for (const item of results) pageRows[item.pageNumber - 1] = item.rows
    }
  }

  await pdf.destroy()
  if (signal?.aborted) throw new DOMException('Extraction cancelled', 'AbortError')
  const result: ExtractionResult = { parts: toParts(pageRows.flat()), usedOcr, pageCount }
  if (key) writeCache(cacheStorage(), key, result)
  return result
}
