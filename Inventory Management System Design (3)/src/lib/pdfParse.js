// Pure parsing helpers for PDF parts lists. Plain JS so the Node test-suite can
// exercise exactly the same rules the browser uses (see pdfExtract.ts).

const MAX_QUANTITY = 10000;
const MAX_NAME_LENGTH = 160;

/**
 * Find quantity/name pairs in a line of text. Accepts:
 *   "10x Cross axle", "1xLarge Hub", "10 × Cross axle",
 *   "Qty 10 Cross axle", "10 pcs Cross axle" and column-style "10  Cross axle".
 *
 * The `x`/`×` must be followed by a letter, so sizes such as "ø24x7mm" and
 * "2x2" are not mistaken for quantities. A plain leading number is only a
 * quantity when the next token starts with a letter.
 */
export function splitQuantityRuns(text) {
  if (typeof text !== 'string' || !text) return [];
  const pattern = /(^|[^0-9A-Za-z])(?:qty\.?\s*[:#]?\s*)?(\d{1,4})\s*(?:[xX×]\s*(?=[A-Za-z])|pcs?\.?\s+(?=[A-Za-z])|pieces?\s+(?=[A-Za-z])|\s+(?=[A-Za-z]))/gi;
  const matches = [...text.matchAll(pattern)];
  const found = [];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const nameStart = match.index + match[0].length;
    const nameEnd = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const name = text.slice(nameStart, nameEnd)
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—:;,]+|[\s\-–—:;,]+$/g, '')
      .slice(0, MAX_NAME_LENGTH);
    const quantity = Number(match[2]);
    if (name.length < 2 || !/[A-Za-z]/.test(name)) continue;
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_QUANTITY) continue;
    found.push({ quantity, name });
  }
  return found;
}

function usableItems(items) {
  return (items || [])
    .filter((item) => typeof item?.str === 'string' && item.str.trim() && Array.isArray(item?.transform))
    .map((item, index) => ({
      index,
      str: item.str.trim(),
      x: Number.isFinite(item.transform[4]) ? item.transform[4] : 0,
      y: Number.isFinite(item.transform[5]) ? item.transform[5] : 0,
      w: Number.isFinite(item.width) ? item.width : 0,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
}

/**
 * Group pdf.js text items into visual lines using their baseline (transform[5]),
 * then order each line left-to-right (transform[4]). This keeps quantity and
 * name columns together instead of relying on pdf.js's logical reading order.
 */
export function textLines(items, tolerance = 3) {
  const usable = usableItems(items);

  const lines = [];
  let current = [];
  let currentY = null;
  for (const item of usable) {
    if (currentY === null || Math.abs(item.y - currentY) <= tolerance) {
      current.push(item);
      if (currentY === null) currentY = item.y;
    } else {
      lines.push(current.sort((a, b) => a.x - b.x).map((entry) => entry.str).join(' '));
      current = [item];
      currentY = item.y;
    }
  }
  if (current.length) lines.push(current.sort((a, b) => a.x - b.x).map((entry) => entry.str).join(' '));
  return lines;
}

const QTY_ANCHOR_RE = /^(\d{1,4})\s*[xX×]$/;
const QTY_PREFIX_RE = /^(?:(?:qty\.?\s*[:#]?\s*)(\d{1,4})|(\d{1,4})\s*(?:[xX×]|pcs?\.?|pieces?))\s*$/i;
const QTY_LINE_RE = /^(\d{1,4})\s*$/;
const HEADER_NOISE_RE = /^(lego|education|spike|prime|set|element|overview|parts?|pieces?|qty|quantity|name|description|color|colour|element id|design id|item|no\.?|#)$/i;
const FOOTER_NOISE_RE = /\b(?:lego group|all rights reserved|trademarks?|copyrights?)\b/i;

function isNoiseName(name) {
  const clean = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length < 2) return true;
  if (HEADER_NOISE_RE.test(clean)) return true;
  if (FOOTER_NOISE_RE.test(String(name || ''))) return true;
  return !/[A-Za-z]/.test(clean);
}

function normalizePartName(name) {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:;,]+|[\s\-–—:;,]+$/g, '')
    .replace(/\s*([,/])\s*/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

function dedupeNameParts(text) {
  const normalized = normalizePartName(text);
  const parts = normalized.split(/ (?=[A-Z0-9])/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const deduped = [];
    for (const part of parts) {
      const prev = deduped[deduped.length - 1]?.toLowerCase();
      if (prev === part.toLowerCase()) continue;
      deduped.push(part);
    }
    const joined = normalizePartName(deduped.join(' '));
    const words = joined.split(/\s+/).filter(Boolean);
    if (words.length >= 4 && words.length % 2 === 0) {
      const half = words.length / 2;
      const a = words.slice(0, half).join(' ').toLowerCase();
      const b = words.slice(half).join(' ').toLowerCase();
      if (a === b) return words.slice(0, half).join(' ');
    }
    return joined;
  }
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length >= 4 && words.length % 2 === 0) {
    const half = words.length / 2;
    const a = words.slice(0, half).join(' ').toLowerCase();
    const b = words.slice(half).join(' ').toLowerCase();
    if (a === b) return words.slice(0, half).join(' ');
  }
  return normalized;
}

/**
 * Grid/catalog layouts (like LEGO element overviews) place quantity labels such as
 * "10x" above part names in separate visual columns. Flattening the whole page by Y
 * merges columns and scrambles names. Detect grid anchors and pair each quantity with
 * name items below it in the same X band.
 */
function rowsFromGridItems(items) {
  const usable = usableItems(items);
  const anchors = usable
    .map((item) => {
      const match = item.str.match(QTY_ANCHOR_RE) || item.str.match(QTY_PREFIX_RE) || item.str.match(QTY_LINE_RE);
      if (!match) return null;
      const quantity = Number(match[1] || match[2]);
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
      return { ...item, quantity, plain: QTY_LINE_RE.test(item.str) && !QTY_ANCHOR_RE.test(item.str) && !QTY_PREFIX_RE.test(item.str) };
    })
    .filter(Boolean);

  if (anchors.length < 1) return [];

  const rowBands = [];
  for (const anchor of [...anchors].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const band = rowBands.find((b) => Math.abs(b.y - anchor.y) <= 8);
    if (band) band.anchors.push(anchor);
    else rowBands.push({ y: anchor.y, anchors: [anchor] });
  }
  const gridBands = rowBands.filter((b) => b.anchors.length >= 2 || b.anchors.some((a) => !a.plain));
  if (gridBands.length === 0) return [];

  const used = new Set();
  const rows = [];

  for (const band of gridBands.sort((a, b) => b.y - a.y)) {
    const sorted = [...band.anchors].sort((a, b) => a.x - b.x);
    const nextBandY = rowBands
      .filter((b) => b.y < band.y - 8)
      .sort((a, b) => b.y - a.y)[0]?.y;

    for (let i = 0; i < sorted.length; i++) {
      const anchor = sorted[i];
      used.add(anchor.index);
      const prev = sorted[i - 1];
      const next = sorted[i + 1];
      const leftBound = prev ? (prev.x + anchor.x) / 2 : anchor.x - 80;
      const rightBound = next ? (anchor.x + next.x) / 2 : anchor.x + 80;
      const bottomLimit = nextBandY != null ? nextBandY + 8 : anchor.y - 140;

      const nameItems = usable
        .filter((item) => {
          if (item.index === anchor.index || used.has(item.index)) return false;
          if (QTY_ANCHOR_RE.test(item.str)) return false;
          if (item.y >= anchor.y - 1) return false;
          if (item.y < bottomLimit) return false;
          if (FOOTER_NOISE_RE.test(item.str)) return false;
          const centerX = item.x + (item.w || 0) / 2;
          return centerX >= leftBound && centerX < rightBound;
        })
        .sort((a, b) => b.y - a.y || a.x - b.x);

      const parts = [];
      let lastY = null;
      for (const item of nameItems) {
        const text = item.str.replace(/\s+/g, ' ').trim();
        if (!text) continue;
        if (parts.length && parts[parts.length - 1].toLowerCase() === text.toLowerCase()) continue;
        if (lastY != null && Math.abs(lastY - item.y) > 8 && parts.length) parts.push(' ');
        parts.push(text);
        lastY = item.y;
      }
      let name = dedupeNameParts(parts.join(' '));
      // Collapse repeated phrase artifacts from duplicated PDF text objects.
      const words = name.split(/\s+/).filter(Boolean);
      if (words.length >= 4 && words.length % 2 === 0) {
        const half = words.length / 2;
        const a = words.slice(0, half).join(' ').toLowerCase();
        const b = words.slice(half).join(' ').toLowerCase();
        if (a === b) name = words.slice(0, half).join(' ');
      }
      if (isNoiseName(name)) continue;
      rows.push({ quantity: anchor.quantity, name });
      for (const item of nameItems) used.add(item.index);
    }
  }

  return rows;
}

/** Extract quantity/name pairs from pdf.js text items, line by line. */
export function rowsFromTextItems(items) {
  const lineRows = textLines(items).flatMap(splitQuantityRuns);
  const gridRows = rowsFromGridItems(items);
  if (gridRows.length === 0) return lineRows;
  if (lineRows.length === 0) return gridRows;

  // Grid extraction wins when it finds substantially more structured rows,
  // which indicates a multi-column catalog/layout that line flattening scrambled.
  if (gridRows.length >= lineRows.length + 4 || gridRows.length >= lineRows.length * 1.5) {
    return gridRows;
  }
  return lineRows;
}

/** Extract quantity/name pairs from Tesseract's newline-separated text. */
export function rowsFromOcrText(text) {
  return String(text || '').split(/\r?\n/).flatMap(splitQuantityRuns);
}

export function inferCategory(name) {
  const n = String(name || '').toLowerCase();
  if (/(smart )?hub|ev3 brick|programmable brick|controller/.test(n)) return 'Controller Hub';
  if (/motor|servo/.test(n)) return 'Motor';
  if (/sensor|ultrasonic|gyro|colour|color|infrared/.test(n)) return 'Sensor';
  if (/battery|power pack/.test(n)) return 'Battery';
  if (/axle|beam|plate|connector|wheel|tyre|tire|peg|biscuit|tile|gear|ball|tube|rod|clip|rubber|track|brick|cross block/.test(n)) return 'Accessory';
  return 'Robotics Kit';
}
