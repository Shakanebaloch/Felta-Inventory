import { useState, useEffect } from "react"
import { Card } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import { Filter, Eye, Download } from "lucide-react"
import { api } from "@/lib/api"
import { downloadCsv, errorMessage, formatDateTime, localDate, localDayBounds } from "@/lib/utils"
import ErrorBanner from "@/components/ui/ErrorBanner"
import SearchInput, { filterSelectCls } from "@/components/ui/SearchInput"
import EmptyRow from "@/components/ui/EmptyRow"

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuditLog {
  id: string
  time: string
  module: string
  action: string
  item: string
  prop: string
  status: string
  details: string
  before: string | null
  after: string | null
  user_name: string
}

const PAGE_SIZE = 100

const MODULE_COLORS: Record<string, string> = {
  Inventory: "bg-blue-100 text-blue-700 border-blue-200",
  Loans: "bg-emerald-100 text-emerald-700 border-emerald-200",
  Incidents: "bg-amber-100 text-amber-700 border-amber-200",
  Repairs: "bg-orange-100 text-orange-700 border-orange-200",
  Replacements: "bg-red-100 text-red-700 border-red-200",
  Account: "bg-slate-100 text-slate-700 border-slate-200",
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function LF({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{label}</div>
      <div className="text-sm font-medium">{value || <span className="text-muted-foreground italic">—</span>}</div>
    </div>
  )
}

function ModuleBadge({ module }: { module: string }) {
  const cls = MODULE_COLORS[module] ?? "bg-secondary text-secondary-foreground border-border"
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{module}</span>
}

function StatusBadge({ status }: { status: string }) {
  const variant = status === "Failure" ? "destructive" : status === "Warning" ? "warning" : "success"
  return <Badge variant={variant}>{status}</Badge>
}

/** Stored states are compact JSON; show them indented so a person can read them. */
function prettyState(raw: string | null): string {
  if (!raw) return ""
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

// ─── View Log Modal ───────────────────────────────────────────────────────────

function ViewLogModal({ log, onClose }: { log: AuditLog; onClose: () => void }) {
  const before = prettyState(log.before)
  const after = prettyState(log.after)
  return (
    <Modal isOpen onClose={onClose} title="Audit Log Details" description={`Full record for ${log.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Audit ID" value={<span className="font-mono">{log.id}</span>} />
          <LF label="Date & Time" value={formatDateTime(log.time)} />
          <LF label="Module" value={<ModuleBadge module={log.module} />} />
          <LF label="Action" value={log.action} />
          <LF label="Affected Item" value={log.item} />
          <LF label="Property No." value={<span className="font-mono">{log.prop}</span>} />
          <LF label="Status" value={<StatusBadge status={log.status} />} />
          <LF label="Done By" value={log.user_name} />
        </div>

        <div className="border-t pt-4">
          <LF label="Details" value={log.details} />
        </div>

        {(before || after) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-red-50 border border-red-100 rounded-lg p-3">
              <div className="text-xs font-medium text-red-700 uppercase tracking-wide mb-1.5">Before</div>
              <pre className="text-xs text-red-900 font-mono whitespace-pre-wrap break-words max-h-64 overflow-auto">{before || "—"}</pre>
            </div>
            <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3">
              <div className="text-xs font-medium text-emerald-700 uppercase tracking-wide mb-1.5">After</div>
              <pre className="text-xs text-emerald-900 font-mono whitespace-pre-wrap break-words max-h-64 overflow-auto">{after || "—"}</pre>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AuditLogs() {
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null)
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [moduleFilter, setModuleFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [date, setDate] = useState("")
  const [limit, setLimit] = useState(PAGE_SIZE)

  // Wait for a pause in typing before asking the server
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  // Any change to the filters starts again from the first page
  useEffect(() => {
    setLimit(PAGE_SIZE)
  }, [debouncedSearch, moduleFilter, statusFilter, date])

  /** The server does the filtering: the log grows with every action, so it can't all live in the browser. */
  const buildQuery = (rows: number) => {
    const params = new URLSearchParams()
    if (debouncedSearch) params.set("search", debouncedSearch)
    if (moduleFilter) params.set("module", moduleFilter)
    if (statusFilter) params.set("status", statusFilter)
    if (date) {
      const { from, to } = localDayBounds(date) // "that day" in the user's own time zone
      params.set("from", from)
      params.set("to", to)
    }
    params.set("limit", String(rows))
    return params.toString()
  }

  useEffect(() => {
    let cancelled = false // ignore a slow response that was overtaken by a newer search
    setLoading(true)
    api
      .get<AuditLog[]>(`/audit-logs?${buildQuery(limit)}`)
      .then((rows) => {
        if (cancelled) return
        setLogs(rows)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, moduleFilter, statusFilter, date, limit])

  const filtersActive = Boolean(search || moduleFilter || statusFilter || date)
  const clearFilters = () => {
    setSearch("")
    setDebouncedSearch("")
    setModuleFilter("")
    setStatusFilter("")
    setDate("")
  }

  /** Export everything that matches the current filters, not just the page on screen. */
  const exportLogs = async () => {
    setExporting(true)
    try {
      const rows = await api.get<AuditLog[]>(`/audit-logs?${buildQuery(100000)}`)
      downloadCsv(`audit-logs-${localDate()}.csv`, rows.map((l) => ({
        "Audit ID": l.id, "Date & Time": formatDateTime(l.time), Module: l.module, Action: l.action,
        "Affected Item": l.item, "Property No.": l.prop, Status: l.status, "Done By": l.user_name,
        Details: l.details, Before: l.before ?? "", After: l.after ?? "",
      })))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
          <p className="text-muted-foreground">Complete history of all system activity and changes.</p>
        </div>
        <Button variant="outline" onClick={exportLogs} disabled={exporting || logs.length === 0}>
          <Download className="mr-2 h-4 w-4" />{exporting ? "Exporting..." : "Export Logs"}
        </Button>
      </div>

      <ErrorBanner message={error} />

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search audit ID, action, item, property number, details, user..." />
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter by module" className={filterSelectCls} value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
            <option value="">All Modules</option>
            <option>Inventory</option>
            <option>Loans</option>
            <option>Incidents</option>
            <option>Repairs</option>
            <option>Replacements</option>
            <option>Account</option>
          </select>
          <select aria-label="Filter by status" className={filterSelectCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option>Success</option>
            <option>Warning</option>
            <option>Failure</option>
          </select>
          <input
            type="date"
            aria-label="Filter by date"
            className={filterSelectCls}
            value={date}
            max={localDate()}
            onChange={(e) => setDate(e.target.value)}
          />
          <Button variant="outline" size="sm" onClick={clearFilters} disabled={!filtersActive} title="Clear search and filters">
            <Filter className="mr-1.5 h-4 w-4" />Clear
          </Button>
        </div>
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Audit ID</TableHead>
              <TableHead>Date & Time</TableHead>
              <TableHead>Module</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Affected Item</TableHead>
              <TableHead>Property No.</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && logs.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">Loading...</TableCell>
              </TableRow>
            )}
            {!loading && logs.length === 0 && (
              <EmptyRow colSpan={8} filtered={filtersActive} empty="No activity has been recorded yet. Changes you make in the system will appear here." />
            )}
            {logs.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="font-mono text-xs font-medium text-blue-600">{log.id}</TableCell>
                <TableCell className="text-muted-foreground text-xs whitespace-nowrap">{formatDateTime(log.time)}</TableCell>
                <TableCell><ModuleBadge module={log.module} /></TableCell>
                <TableCell className="text-sm">{log.action}</TableCell>
                <TableCell className="text-muted-foreground">{log.item}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{log.prop}</TableCell>
                <TableCell><StatusBadge status={log.status} /></TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" title="View Details" onClick={() => setSelectedLog(log)}>
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {logs.length >= limit && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
            <span>Showing the latest {logs.length} entries.</span>
            <Button variant="outline" size="sm" disabled={loading} onClick={() => setLimit((n) => n + PAGE_SIZE)}>
              {loading ? "Loading..." : `Show ${PAGE_SIZE} more`}
            </Button>
          </div>
        )}
      </Card>

      {selectedLog && <ViewLogModal log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  )
}
