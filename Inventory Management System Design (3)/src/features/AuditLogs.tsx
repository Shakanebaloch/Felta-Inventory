import { useState, useEffect } from "react"
import { Card } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import { Search, Filter, Eye, Download } from "lucide-react"
import { api } from "@/lib/api"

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
  before: string
  after: string
}

// ─── Data ─────────────────────────────────────────────────────────────────────

const AUDIT_DATA: AuditLog[] = [
  { id: "AUD-8835", time: "2024-10-15 02:45 PM", module: "Inventory", action: "Added new item", item: "V5 Robot Brain", prop: "CS-0005-01", status: "Success", details: "New component added to Core Set CS-0005.", before: "—", after: "Component record created with status: Available." },
  { id: "AUD-8834", time: "2024-10-15 02:12 PM", module: "Loans", action: "Logged borrow", item: "Advanced Student Kit V2", prop: "PROP-1042", status: "Success", details: "Borrowing transaction recorded for Dr. H. Wells. Due: 2024-10-17.", before: "Status: In Stock · Qty: 40", after: "Status: In Stock · Qty: 38 (2 units borrowed)" },
  { id: "AUD-8833", time: "2024-10-15 10:32 AM", module: "Inventory", action: "Updated inventory item", item: "Robotics Kit", prop: "PROP-1042", status: "Success", details: "Serviceable count updated after inspection.", before: "Serviceable: 33", after: "Serviceable: 35" },
  { id: "AUD-8832", time: "2024-10-15 09:15 AM", module: "Loans", action: "Processed return", item: "VEX V5 Classroom Starter Kit", prop: "CS-0005", status: "Success", details: "Return processed for Engineering Dept. All components verified complete.", before: "Status: Active · Due: 2024-09-22", after: "Status: Returned · Date: 2024-09-21 · Condition: Good" },
  { id: "AUD-8831", time: "2024-10-14 04:45 PM", module: "Incidents", action: "Added incident", item: "Main Processing Unit", prop: "PROP-1043", status: "Success", details: "Incident INC-2024 filed. Type: Power Failure. Status: Repairable.", before: "—", after: "Incident record created. Repair request pending." },
  { id: "AUD-8830", time: "2024-10-14 02:30 PM", module: "Repairs", action: "Updated repair status", item: "V5 Smart Motor", prop: "CS-0005-03", status: "Success", details: "Repair status updated from Pending Pickup to In Progress.", before: "Status: Pending Pickup", after: "Status: In Progress · Technician: VEX Authorized Center" },
  { id: "AUD-8829", time: "2024-10-14 10:20 AM", module: "Inventory", action: "Deleted inventory item", item: "Legacy Hub", prop: "PROP-004", status: "Warning", details: "Item removed from active inventory. Record archived.", before: "Status: Out of Stock · Total: 0", after: "Record archived." },
  { id: "AUD-8828", time: "2024-10-13 03:10 PM", module: "Replacements", action: "Approved replacement", item: "Ultrasonic Distance Sensor", prop: "PROP-1044", status: "Success", details: "Replacement RPL-0018 approved. Purchase order to be submitted.", before: "Status: Pending Approval", after: "Status: Approved" },
]

const MODULE_COLORS: Record<string, string> = {
  Inventory: "bg-blue-100 text-blue-700 border-blue-200",
  Loans: "bg-emerald-100 text-emerald-700 border-emerald-200",
  Incidents: "bg-amber-100 text-amber-700 border-amber-200",
  Repairs: "bg-orange-100 text-orange-700 border-orange-200",
  Replacements: "bg-red-100 text-red-700 border-red-200",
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

// ─── View Log Modal ───────────────────────────────────────────────────────────

function ViewLogModal({ log, onClose }: { log: AuditLog; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Audit Log Details" description={`Full record for ${log.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Audit ID" value={<span className="font-mono">{log.id}</span>} />
          <LF label="Date & Time" value={log.time} />
          <LF label="Module" value={<ModuleBadge module={log.module} />} />
          <LF label="Action" value={log.action} />
          <LF label="Affected Item" value={log.item} />
          <LF label="Property No." value={<span className="font-mono">{log.prop}</span>} />
          <LF label="Status" value={<Badge variant={log.status === "Warning" ? "warning" : "success"}>{log.status}</Badge>} />
        </div>

        <div className="border-t pt-4">
          <LF label="Details" value={log.details} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-red-50 border border-red-100 rounded-lg p-3">
            <div className="text-xs font-medium text-red-700 uppercase tracking-wide mb-1.5">Before</div>
            <div className="text-sm text-red-900 font-mono">{log.before}</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3">
            <div className="text-xs font-medium text-emerald-700 uppercase tracking-wide mb-1.5">After</div>
            <div className="text-sm text-emerald-900 font-mono">{log.after}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AuditLogs() {
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null)
  const [logs, setLogs] = useState<AuditLog[]>([])

  useEffect(() => {
    api.get<AuditLog[]>('/audit-logs').then(setLogs).catch(console.error)
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
          <p className="text-muted-foreground">Complete history of all system activity and changes.</p>
        </div>
        <Button variant="outline"><Download className="mr-2 h-4 w-4" />Export Logs</Button>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search audit ID, action, item, property number..."
            className="w-full bg-muted border-transparent rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <div className="flex items-center gap-2">
          <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
            <option>All Modules</option>
            <option>Inventory</option>
            <option>Loans</option>
            <option>Incidents</option>
            <option>Repairs</option>
            <option>Replacements</option>
          </select>
          <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
            <option>All Statuses</option>
            <option>Success</option>
            <option>Warning</option>
          </select>
          <input type="date" className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
          <Button variant="outline" size="icon"><Filter className="h-4 w-4" /></Button>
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
            {logs.map(log => (
              <TableRow key={log.id}>
                <TableCell className="font-mono text-xs font-medium text-blue-600">{log.id}</TableCell>
                <TableCell className="text-muted-foreground text-xs whitespace-nowrap">{log.time}</TableCell>
                <TableCell><ModuleBadge module={log.module} /></TableCell>
                <TableCell className="text-sm">{log.action}</TableCell>
                <TableCell className="text-muted-foreground">{log.item}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{log.prop}</TableCell>
                <TableCell>
                  <Badge variant={log.status === "Warning" ? "warning" : "success"}>{log.status}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" title="View Details" onClick={() => setSelectedLog(log)}>
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {selectedLog && <ViewLogModal log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  )
}
