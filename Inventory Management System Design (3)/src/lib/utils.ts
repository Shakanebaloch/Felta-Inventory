import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ─── Dates (always the user's LOCAL calendar, never UTC) ──────────────────────

/** Today's date — or N days from today — as YYYY-MM-DD in the local time zone. */
export function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Whole days from one YYYY-MM-DD date to another (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((parse(to) - parse(from)) / 86400000);
}

/** A stored UTC timestamp shown in the user's local time, e.g. "Oct 07, 2026, 02:45 PM". */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Compact form for activity feeds: just the time if it was today ("02:45 PM"), otherwise the date ("Oct 05"). */
export function formatRecent(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "2-digit" });
}

/** The ISO timestamps bounding one local calendar day: [from, to). Used to filter by "that day" in local time. */
export function localDayBounds(date: string): { from: string; to: string } {
  const [y, m, d] = date.split("-").map(Number);
  return { from: new Date(y, m - 1, d).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() };
}

// ─── Search ───────────────────────────────────────────────────────────────────

/** Case-insensitive "contains" match of every word in `query` against any of the given fields. */
export function matchesSearch(query: string, ...fields: Array<string | number | null | undefined>): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields.map((f) => (f == null ? "" : String(f).toLowerCase())).join(" \n ");
  return words.every((w) => haystack.includes(w));
}

// ─── Export & print ───────────────────────────────────────────────────────────

/**
 * Download rows as a CSV file that opens correctly in Excel (UTF-8 BOM, quoted fields).
 * Cells that start with = + - @ are prefixed with ' so a spreadsheet never treats user text as a formula.
 */
export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const cell = (value: unknown) => {
    let text = value == null ? "" : String(value);
    if (/^(?:[=+@\t\r]|-.)/.test(text)) text = `'${text}`; // a lone "-" placeholder is left alone
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [headers.map(cell).join(","), ...rows.map((row) => headers.map((h) => cell(row[h])).join(","))];
  saveBlob(filename, new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }));
}

/** "1.4 MB", "820 KB" ... */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Hand a file to the browser to save (it normally goes to the Downloads folder). */
export function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // revoking immediately can cancel the download in some browsers
}

export function printPage() {
  window.print();
}
