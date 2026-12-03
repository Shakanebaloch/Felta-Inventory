import { useState, useRef, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import ConfirmDialog from "@/components/ui/ConfirmDialog"
import { Plus, Download, Filter, AlertTriangle, Wrench, RefreshCw, Eye, Edit, MoreVertical, CheckCircle, Trash2 } from "lucide-react"
import { api } from "@/lib/api"
import { downloadCsv, errorMessage, localDate, matchesSearch } from "@/lib/utils"
import ErrorBanner from "@/components/ui/ErrorBanner"
import SearchInput, { filterSelectCls } from "@/components/ui/SearchInput"
import EmptyRow from "@/components/ui/EmptyRow"

// ─── Types ────────────────────────────────────────────────────────────────────

interface Incident {
  id: string
  date: string
  desc: string
  prop: string
  cat: string
  qty: number
  cond: string
  type: string
  loc: string
  status: string
  notes: string
  reportedBy: string
}

interface RepairRecord {
  id: string
  date: string
  desc: string
  prop: string
  cat: string
  qty: number
  technician: string
  priority: string
  status: string
  estimatedReturn: string
  notes: string
  /** Set when this repair was filed from an incident; the incident then owns the item and quantity. */
  incidentId?: string | null
}

interface ReplacementRecord {
  id: string
  date: string
  desc: string
  prop: string
  cat: string
  qty: number
  reason: string
  status: string
  requestedBy: string
  notes: string
  /** Set when this request was filed from an incident; the incident then owns the item and quantity. */
  incidentId?: string | null
}


// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputCls = "w-full bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
const selectCls = inputCls

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

function LF({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{label}</div>
      <div className="text-sm font-medium">{value || <span className="text-muted-foreground italic">—</span>}</div>
    </div>
  )
}

function IncidentStatusBadge({ status }: { status: string }) {
  const v = status === "Repairable" ? "warning" : status === "For Replacement" ? "destructive" : status === "Under Repair" ? "secondary" : "outline"
  return <Badge variant={v as any}>{status}</Badge>
}

function RepairStatusBadge({ status }: { status: string }) {
  const v = status === "Completed" ? "success" : status === "In Progress" ? "warning" : "secondary"
  return <Badge variant={v as any}>{status}</Badge>
}

function ReplacementStatusBadge({ status }: { status: string }) {
  const v = status === "Completed" ? "success" : "warning"
  return <Badge variant={v as any}>{status}</Badge>
}

// ─── Three-dots menu ──────────────────────────────────────────────────────────

function ThreeDots({ items }: { items: { label: string; icon: React.ReactNode; onClick: () => void; className?: string }[] }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  const updatePos = () => {
    const btn = btnRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const menuWidth = 176
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
    setPos({ top: rect.bottom + 4, left })
  }

  useEffect(() => {
    if (!open) return
    updatePos()
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return
      setOpen(false)
    }
    const onHide = () => setOpen(false)
    document.addEventListener("mousedown", onDoc)
    window.addEventListener("resize", onHide)
    window.addEventListener("scroll", onHide, true)
    return () => {
      document.removeEventListener("mousedown", onDoc)
      window.removeEventListener("resize", onHide)
      window.removeEventListener("scroll", onHide, true)
    }
  }, [open])

  return (
    <div ref={ref} className="relative inline-block">
      <Button
        ref={btnRef}
        variant="ghost"
        size="icon"
        onClick={() => {
          if (!open) updatePos()
          setOpen(v => !v)
        }}
      >
        <MoreVertical className="h-4 w-4 text-muted-foreground" />
      </Button>
      {open && pos && (
        <div
          ref={menuRef}
          className="fixed w-44 bg-card border rounded-lg shadow-lg z-50 overflow-hidden"
          style={{ top: pos.top, left: pos.left }}
        >
          {items.map(it => (
            <button key={it.label} className={`flex items-center gap-2 w-full px-3 py-2 text-sm hover:bg-muted transition-colors ${it.className ?? ""}`}
              onClick={() => { setOpen(false); it.onClick() }}>
              {it.icon}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}



// ─── Modals: Incidents ────────────────────────────────────────────────────────

function ViewIncidentModal({ item, onClose }: { item: Incident; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Incident Details" description={`Record for ${item.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Incident ID" value={<span className="font-mono">{item.id}</span>} />
          <LF label="Date Reported" value={item.date} />
          <LF label="Equipment" value={item.desc} />
          <LF label="Property No." value={<span className="font-mono">{item.prop}</span>} />
          <LF label="Category" value={item.cat} />
          <LF label="Quantity Affected" value={item.qty} />
          <LF label="Condition" value={<Badge variant={item.cond === "Broken" ? "destructive" : "warning"}>{item.cond}</Badge>} />
          <LF label="Incident Type" value={item.type} />
          <LF label="Location" value={item.loc} />
          <LF label="Status" value={<IncidentStatusBadge status={item.status} />} />
          <LF label="Reported By" value={item.reportedBy} />
        </div>
        <div className="border-t pt-4">
          <LF label="Notes" value={item.notes} />
        </div>
      </div>
    </Modal>
  )
}

function IncidentFormModal({
  initial, title, onSave, onClose, error
}: { initial: Incident; title: string; onSave: (i: Incident) => void; onClose: () => void; error?: string | null }) {
  const [f, setF] = useState(initial)
  const submit = () => onSave(f)
  const set = (k: keyof Incident) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in all incident details.">
      <div className="space-y-4">
        <ErrorBanner message={error} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="Incident ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="Auto-generated if left blank" disabled={Boolean(initial.id)} /></Field>
          <Field label="Date Reported"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} placeholder="Item name" /></Field>
          <Field label="Property No.">
            <input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} placeholder="PROP-XXXX / CS-XXXX" />
          </Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Same as the item</option>
              <option>Controller Hub</option>
              <option>Controller</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
              <option>Robotics Kit</option>
            </select>
          </Field>
          <Field label="Quantity Affected"><input type="number" className={inputCls} value={f.qty} onChange={set("qty")} /></Field>
          <Field label="Condition">
            <select className={selectCls} value={f.cond} onChange={set("cond")}>
              <option>Broken</option>
              <option>Defective</option>
              <option>Under Repair</option>
              <option>Lost</option>
            </select>
          </Field>
          <Field label="Incident Type">
            <select className={selectCls} value={f.type} onChange={set("type")}>
              <option>Physical Damage</option>
              <option>Water Damage</option>
              <option>Power Failure</option>
              <option>Mechanical Failure</option>
              <option>Loss / Missing</option>
              <option>Other</option>
            </select>
          </Field>
          <Field label="Location"><input className={inputCls} value={f.loc} onChange={set("loc")} placeholder="e.g. Room 101" /></Field>
          <Field label="Status">
            <select className={selectCls} value={f.status} onChange={set("status")}>
              <option>Repairable</option>
              <option>For Replacement</option>
              <option>Under Repair</option>
              <option>Resolved</option>
            </select>
          </Field>
          <Field label="Reported By"><input className={inputCls} value={f.reportedBy} onChange={set("reportedBy")} placeholder="Name" /></Field>
        </div>
        <Field label="Notes">
          <textarea className={inputCls + " resize-none"} rows={3} value={f.notes} onChange={set("notes")} placeholder="Describe what happened..." />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}><AlertTriangle className="mr-2 h-4 w-4" />Save Incident</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Modals: Repairs ──────────────────────────────────────────────────────────

function ViewRepairModal({ item, onClose }: { item: RepairRecord; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Repair Record" description={`Record for ${item.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Repair ID" value={<span className="font-mono">{item.id}</span>} />
          <LF label="Date Filed" value={item.date} />
          <LF label="Equipment" value={item.desc} />
          <LF label="Property No." value={<span className="font-mono">{item.prop}</span>} />
          <LF label="Category" value={item.cat} />
          <LF label="Quantity" value={item.qty} />
          <LF label="Technician / Shop" value={item.technician} />
          <LF label="Priority" value={item.priority} />
          <LF label="Status" value={<RepairStatusBadge status={item.status} />} />
          <LF label="Est. Return Date" value={item.estimatedReturn} />
        </div>
        <div className="border-t pt-4">
          <LF label="Notes" value={item.notes} />
        </div>
      </div>
    </Modal>
  )
}

function RepairFormModal({
  initial, title, onSave, onClose, error
}: { initial: RepairRecord; title: string; onSave: (r: RepairRecord) => void; onClose: () => void; error?: string | null }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof RepairRecord) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  const linked = Boolean(f.incidentId)
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in repair request details.">
      <div className="space-y-4">
        <ErrorBanner message={error} />
        {linked && (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
            Linked to incident <span className="font-mono font-semibold">{f.incidentId}</span>. The item and quantity come from the incident,
            and completing this repair resolves it.
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Repair ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="Auto-generated if left blank" disabled={Boolean(initial.id)} /></Field>
          <Field label="Date Filed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} placeholder="Defaults to the item's name" /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} disabled={linked} /></Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Same as the item</option>
              <option>Controller Hub</option>
              <option>Controller</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
            </select>
          </Field>
          <Field label="Quantity"><input type="number" min={1} className={inputCls} value={f.qty} onChange={set("qty")} disabled={linked} /></Field>
          <Field label="Technician / Shop"><input className={inputCls} value={f.technician} onChange={set("technician")} placeholder="Name of technician or service center" /></Field>
          <Field label="Priority">
            <select className={selectCls} value={f.priority} onChange={set("priority")}>
              <option>Urgent</option>
              <option>Normal</option>
              <option>Low</option>
            </select>
          </Field>
          <Field label="Status">
            <select className={selectCls} value={f.status} onChange={set("status")}>
              <option>Pending Pickup</option>
              <option>In Progress</option>
              <option>Completed</option>
            </select>
          </Field>
          <Field label="Est. Return Date"><input type="date" className={inputCls} value={f.estimatedReturn} onChange={set("estimatedReturn")} /></Field>
        </div>
        <Field label="Notes">
          <textarea className={inputCls + " resize-none"} rows={3} value={f.notes} onChange={set("notes")} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(f)}><Wrench className="mr-2 h-4 w-4" />Save Repair Record</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Modals: Replacements ─────────────────────────────────────────────────────

function ViewReplacementModal({ item, onClose }: { item: ReplacementRecord; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Replacement Record" description={`Record for ${item.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Replacement ID" value={<span className="font-mono">{item.id}</span>} />
          <LF label="Date Filed" value={item.date} />
          <LF label="Equipment" value={item.desc} />
          <LF label="Property No." value={<span className="font-mono">{item.prop}</span>} />
          <LF label="Category" value={item.cat} />
          <LF label="Quantity" value={item.qty} />
          <LF label="Reason" value={item.reason} />
          <LF label="Status" value={<ReplacementStatusBadge status={item.status} />} />
          <LF label="Requested By" value={item.requestedBy} />
        </div>
        <div className="border-t pt-4">
          <LF label="Notes" value={item.notes} />
        </div>
      </div>
    </Modal>
  )
}

function ReplacementFormModal({
  initial, title, onSave, onClose, error
}: { initial: ReplacementRecord; title: string; onSave: (r: ReplacementRecord) => void; onClose: () => void; error?: string | null }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof ReplacementRecord) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  const linked = Boolean(f.incidentId)
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in replacement request details.">
      <div className="space-y-4">
        <ErrorBanner message={error} />
        {linked && (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
            Linked to incident <span className="font-mono font-semibold">{f.incidentId}</span>. The item and quantity come from the incident,
            and completing this request resolves it.
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Replacement ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="Auto-generated if left blank" disabled={Boolean(initial.id)} /></Field>
          <Field label="Date Filed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} placeholder="Defaults to the item's name" /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} disabled={linked} /></Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Same as the item</option>
              <option>Controller Hub</option>
              <option>Controller</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
            </select>
          </Field>
          <Field label="Quantity"><input type="number" min={1} className={inputCls} value={f.qty} onChange={set("qty")} disabled={linked} /></Field>
          <Field label="Reason">
            <select className={selectCls} value={f.reason} onChange={set("reason")}>
              <option>Water Damage — Total Loss</option>
              <option>End of Life</option>
              <option>Beyond Repair</option>
              <option>Lost / Missing</option>
              <option>Other</option>
            </select>
          </Field>
          <Field label="Status">
            <select className={selectCls} value={f.status} onChange={set("status")}>
              <option>Waiting for Replacement</option>
              <option>Completed</option>
            </select>
          </Field>
          <Field label="Requested By"><input className={inputCls} value={f.requestedBy} onChange={set("requestedBy")} /></Field>
        </div>
        <Field label="Notes">
          <textarea className={inputCls + " resize-none"} rows={3} value={f.notes} onChange={set("notes")} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(f)}><RefreshCw className="mr-2 h-4 w-4" />Save Replacement</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Mark Resolved Modal ──────────────────────────────────────────────────────

function MarkResolvedModal({
  id, onClose, onConfirm, error
}: {
  id: string; onClose: () => void; onConfirm: (data: { date: string; notes: string }) => void; error?: string | null
}) {
  const [date, setDate] = useState(localDate())
  const [notes, setNotes] = useState("")

  return (
    <Modal isOpen onClose={onClose} title="Mark as Resolved" description={`Close incident ${id}`}>
      <div className="space-y-4">
        <ErrorBanner message={error} />
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-800">
          This will mark the incident as resolved and return its units to serviceable stock. Ensure the equipment has been repaired or replaced before proceeding.
        </div>
        <Field label="Resolution Notes">
          <textarea className={inputCls + " resize-none"} rows={3} placeholder="Describe how this was resolved..." value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
        <Field label="Resolution Date"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onConfirm({ date, notes })} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            <CheckCircle className="mr-2 h-4 w-4" />Confirm Resolved
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Empty-record factories ───────────────────────────────────────────────────

const newIncident = (): Incident => ({
  id: "", date: localDate(), desc: "", prop: "", cat: "",
  qty: 1, cond: "Defective", type: "Physical Damage", loc: "", status: "Repairable",
  notes: "", reportedBy: ""
})

const newRepair = (from?: Incident): RepairRecord => ({
  id: "", date: localDate(), desc: from?.desc ?? "", prop: from?.prop ?? "", cat: from?.cat ?? "",
  qty: from?.qty ?? 1, technician: "", priority: "Normal", status: "Pending Pickup",
  estimatedReturn: "", notes: "", incidentId: from?.id ?? null
})

const newReplacement = (from?: Incident): ReplacementRecord => ({
  id: "", date: localDate(), desc: from?.desc ?? "", prop: from?.prop ?? "", cat: from?.cat ?? "",
  qty: from?.qty ?? 1, reason: "Beyond Repair", status: "Waiting for Replacement", requestedBy: "", notes: "",
  incidentId: from?.id ?? null
})

function deleteRecordCopy(kind: "incident" | "repair" | "replacement", id: string) {
  const label = kind === "incident" ? "incident" : kind === "repair" ? "repair" : "replacement"
  const message = kind === "incident"
    ? "Its stock hold is released. Any repairs/replacements filed against it will keep going for the same item and quantity. This cannot be undone."
    : kind === "repair"
      ? "This repair will be removed. This cannot be undone."
      : "Its stock hold is released. This replacement record will be removed. This cannot be undone."
  return { title: `Delete ${label} ${id}?`, message }
}

// ─── Main Component ───────────────────────────────────────────────────────────

type ModalState =
  | { kind: "none" }
  | { kind: "addIncident" }
  | { kind: "viewIncident"; item: Incident }
  | { kind: "editIncident"; item: Incident }
  | { kind: "resolveIncident"; id: string }
  | { kind: "addRepair"; from?: Incident }
  | { kind: "viewRepair"; item: RepairRecord }
  | { kind: "editRepair"; item: RepairRecord }
  | { kind: "addReplacement"; from?: Incident }
  | { kind: "viewReplacement"; item: ReplacementRecord }
  | { kind: "editReplacement"; item: ReplacementRecord }
  | { kind: "deleteRecord"; recordKind: "incident" | "repair" | "replacement"; id: string }
  | { kind: "completeReplacement"; item: ReplacementRecord }

export default function Incidents() {
  const [activeTab, setActiveTab] = useState("incidents")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [repairs, setRepairs] = useState<RepairRecord[]>([])
  const [replacements, setReplacements] = useState<ReplacementRecord[]>([])

  const [modal, setModal] = useState<ModalState>({ kind: "none" })
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    setModal({ kind: "none" })
    setError(null)
  }

  const loadData = () => {
    // Incidents, repairs, replacements and loans all affect each other (and stock), so reload them together
    Promise.all([
      api.get<Incident[]>('/incidents').then(setIncidents),
      api.get<RepairRecord[]>('/repairs').then(setRepairs),
      api.get<ReplacementRecord[]>('/replacements').then(setReplacements),
    ]).catch((err) => setError(errorMessage(err)))
  }

  useEffect(() => {
    loadData()
  }, [])

  // Opening a different modal starts with a clean slate (a failed save keeps the same modal, and its error)
  useEffect(() => {
    if (modal.kind !== "none") setError(null)
  }, [modal])

  /** Run a save/resolve; close the modal only if the server accepted it, otherwise show why it didn't. */
  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action()
      close()
      loadData()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const saveIncident = (item: Incident) => {
    const payload = {
      id: item.id || undefined,
      prop: item.prop,
      desc: item.desc,
      cat: item.cat,
      qty: Number(item.qty),
      cond: item.cond,
      type: item.type,
      loc: item.loc,
      status: item.status,
      reportedBy: item.reportedBy,
      date: item.date,
      notes: item.notes,
    }
    return attempt(() => incidents.some(x => x.id === item.id) ? api.put(`/incidents/${item.id}`, payload) : api.post('/incidents', payload))
  }

  const saveRepair = (item: RepairRecord) => {
    const payload = {
      id: item.id || undefined,
      prop: item.prop,
      desc: item.desc,
      cat: item.cat,
      qty: Number(item.qty),
      technician: item.technician,
      priority: item.priority,
      status: item.status,
      date: item.date,
      estimatedReturn: item.estimatedReturn,
      notes: item.notes,
    }
    return attempt(() => repairs.some(x => x.id === item.id) ? api.put(`/repairs/${item.id}`, payload) : api.post('/repairs', payload))
  }

  const saveReplacement = (item: ReplacementRecord) => {
    const payload = {
      id: item.id || undefined,
      prop: item.prop,
      desc: item.desc,
      cat: item.cat,
      qty: Number(item.qty),
      reason: item.reason,
      status: item.status,
      requestedBy: item.requestedBy,
      date: item.date,
      notes: item.notes,
    }
    return attempt(() => replacements.some(x => x.id === item.id) ? api.put(`/replacements/${item.id}`, payload) : api.post('/replacements', payload))
  }

  const deleteRecord = (kind: "incident" | "repair" | "replacement", id: string) => {
    setModal({ kind: "deleteRecord", recordKind: kind, id })
  }

  const confirmDeleteRecord = async (kind: "incident" | "repair" | "replacement", id: string) => {
    await (kind === "incident"
      ? api.delete(`/incidents/${id}`)
      : kind === "repair"
        ? api.delete(`/repairs/${id}`)
        : api.delete(`/replacements/${id}`))
    loadData()
  }

  const completeReplacement = (r: ReplacementRecord) => {
    setModal({ kind: "completeReplacement", item: r })
  }

  const handleResolve = (id: string, data: { date: string; notes: string }) =>
    attempt(() => api.post(`/incidents/${id}/resolve`, data))

  const switchTab = (tab: string) => {
    setActiveTab(tab)
    setStatusFilter("") // each tab has its own set of statuses
  }
  const clearFilters = () => {
    setSearch("")
    setStatusFilter("")
  }
  const filtersActive = Boolean(search || statusFilter)
  const byStatus = <T extends { status: string }>(rows: T[]) => rows.filter(r => !statusFilter || r.status === statusFilter)

  const tabIncidents = activeTab === "done"
    ? incidents.filter(i => i.status === "Resolved")
    : incidents.filter(i => i.status !== "Resolved")
  const shownIncidents = byStatus(tabIncidents).filter(i => matchesSearch(search, i.id, i.desc, i.prop, i.cat, i.type, i.cond, i.loc, i.reportedBy, i.notes))
  const shownRepairs = byStatus(repairs).filter(r => matchesSearch(search, r.id, r.desc, r.prop, r.cat, r.technician, r.priority, r.notes, r.incidentId))
  const shownReplacements = byStatus(replacements).filter(r => matchesSearch(search, r.id, r.desc, r.prop, r.cat, r.reason, r.requestedBy, r.notes, r.incidentId))
  const shownCount = activeTab === "incidents" || activeTab === "done" ? shownIncidents.length : activeTab === "repair" ? shownRepairs.length : shownReplacements.length

  const exportCsv = () => {
    if (activeTab === "incidents" || activeTab === "done") {
      downloadCsv(`${activeTab === "done" ? "incidents-done" : "incidents"}-${localDate()}.csv`, shownIncidents.map(i => ({
        "Incident ID": i.id, Date: i.date, Equipment: i.desc, "Property No.": i.prop, Category: i.cat, Quantity: i.qty,
        Condition: i.cond, Type: i.type, Location: i.loc, Status: i.status, "Reported By": i.reportedBy, Notes: i.notes,
      })))
    } else if (activeTab === "repair") {
      downloadCsv(`repairs-${localDate()}.csv`, shownRepairs.map(r => ({
        "Repair ID": r.id, "Date Filed": r.date, Equipment: r.desc, "Property No.": r.prop, Category: r.cat, Quantity: r.qty,
        "Technician / Shop": r.technician, Priority: r.priority, Status: r.status, "Est. Return": r.estimatedReturn,
        "Linked Incident": r.incidentId ?? "", Notes: r.notes,
      })))
    } else {
      downloadCsv(`replacements-${localDate()}.csv`, shownReplacements.map(r => ({
        "Replacement ID": r.id, "Date Filed": r.date, Equipment: r.desc, "Property No.": r.prop, Category: r.cat, Quantity: r.qty,
        Reason: r.reason, Status: r.status, "Requested By": r.requestedBy, "Linked Incident": r.incidentId ?? "", Notes: r.notes,
      })))
    }
  }

  const addLabel = activeTab === "incidents" ? "Add Incident" : activeTab === "repair" ? "Add Repair Record" : "Add Replacement"
  const onAdd = () => {
    if (activeTab === "incidents") setModal({ kind: "addIncident" })
    else if (activeTab === "repair") setModal({ kind: "addRepair" })
    else setModal({ kind: "addReplacement" })
  }
  const deleteCopy = modal.kind === "deleteRecord" ? deleteRecordCopy(modal.recordKind, modal.id) : null

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Incidents, Repairs & Replacements</h1>
          <p className="text-muted-foreground">Manage broken, defective, and lost equipment workflows.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={shownCount === 0}>
            <Download className="mr-2 h-4 w-4" />Export CSV
          </Button>
          {activeTab !== "done" && <Button onClick={onAdd}><Plus className="mr-2 h-4 w-4" />{addLabel}</Button>}
        </div>
      </div>

      {modal.kind === "none" && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Total Incidents</p>
            <p className="text-3xl font-bold">{incidents.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Total Repairs</p>
            <p className="text-3xl font-bold">{repairs.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Total Replacements</p>
            <p className="text-3xl font-bold">{replacements.length}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex space-x-1 border-b">
        {[["incidents", "Incidents"], ["repair", "Repairs"], ["replacement", "Replacements"], ["done", "Done"]].map(([v, l]) => (
          <button key={v} onClick={() => switchTab(v)}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${activeTab === v ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by ID, equipment, property number, technician, reporter..." />
        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== "done" && (
            <select aria-label="Filter by status" className={filterSelectCls} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {activeTab === "incidents" && <><option>Repairable</option><option>For Replacement</option><option>Under Repair</option></>}
              {activeTab === "repair" && <><option>Pending Pickup</option><option>In Progress</option><option>Completed</option></>}
              {activeTab === "replacement" && <><option>Waiting for Replacement</option><option>Completed</option></>}
            </select>
          )}
          <Button variant="outline" size="sm" onClick={clearFilters} disabled={!filtersActive} title="Clear search and filters">
            <Filter className="mr-1.5 h-4 w-4" />Clear
          </Button>
        </div>
      </Card>

      <Card>
        {(activeTab === "incidents" || activeTab === "done") && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Incident ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Equipment</TableHead>
                <TableHead>Property No.</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Condition</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shownIncidents.length === 0 && (
                <EmptyRow
                  colSpan={10}
                  filtered={tabIncidents.length > 0}
                  empty={activeTab === "done"
                    ? "No incidents are marked as done. Resolved incidents appear here."
                    : incidents.length > 0
                      ? "No open incidents. Resolved incidents appear in the Done tab."
                      : "No incidents have been reported. Click “Add Incident” to log one."}
                />
              )}
              {shownIncidents.map(inc => (
                <TableRow key={inc.id}>
                  <TableCell className="font-mono text-xs font-medium text-blue-600">{inc.id}</TableCell>
                  <TableCell className="text-muted-foreground">{inc.date}</TableCell>
                  <TableCell className="font-medium">{inc.desc}</TableCell>
                  <TableCell className="font-mono text-xs">{inc.prop}</TableCell>
                  <TableCell>{inc.cat}</TableCell>
                  <TableCell className="text-right">{inc.qty}</TableCell>
                  <TableCell><Badge variant={inc.cond === "Broken" ? "destructive" : "warning"}>{inc.cond}</Badge></TableCell>
                  <TableCell className="text-muted-foreground text-sm">{inc.type}</TableCell>
                  <TableCell><IncidentStatusBadge status={inc.status} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewIncident", item: inc })}>
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => setModal({ kind: "editIncident", item: inc })}>
                        <Edit className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Delete" onClick={() => deleteRecord("incident", inc.id)}>
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                      {inc.status !== "Resolved" && (
                        <ThreeDots items={[
                          { label: "Mark Resolved", icon: <CheckCircle className="h-4 w-4" />, onClick: () => setModal({ kind: "resolveIncident", id: inc.id }), className: "text-emerald-700" },
                          { label: "Log Repair", icon: <Wrench className="h-4 w-4" />, onClick: () => setModal({ kind: "addRepair", from: inc }), className: "text-blue-700" },
                          { label: "Request Replacement", icon: <RefreshCw className="h-4 w-4" />, onClick: () => setModal({ kind: "addReplacement", from: inc }), className: "text-red-700" },
                        ]} />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {activeTab === "repair" && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Repair ID</TableHead>
                <TableHead>Date Filed</TableHead>
                <TableHead>Equipment</TableHead>
                <TableHead>Property No.</TableHead>
                <TableHead>Technician / Shop</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Est. Return</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shownRepairs.length === 0 && (
                <EmptyRow colSpan={9} filtered={repairs.length > 0} empty="No repairs yet. Use “Add Repair Record”, or “Log Repair” on an incident." />
              )}
              {shownRepairs.map(r => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs font-medium text-blue-600">{r.id}</TableCell>
                  <TableCell className="text-muted-foreground">{r.date}</TableCell>
                  <TableCell className="font-medium">{r.desc}</TableCell>
                  <TableCell className="font-mono text-xs">{r.prop}</TableCell>
                  <TableCell className="text-muted-foreground">{r.technician}</TableCell>
                  <TableCell>
                    <Badge variant={r.priority === "Urgent" ? "destructive" : r.priority === "Normal" ? "warning" : "outline"}>{r.priority}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{r.estimatedReturn}</TableCell>
                  <TableCell><RepairStatusBadge status={r.status} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewRepair", item: r })}>
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => setModal({ kind: "editRepair", item: r })}>
                        <Edit className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Delete" onClick={() => deleteRecord("repair", r.id)}>
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {activeTab === "replacement" && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Replacement ID</TableHead>
                <TableHead>Date Filed</TableHead>
                <TableHead>Equipment</TableHead>
                <TableHead>Property No.</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Requested By</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shownReplacements.length === 0 && (
                <EmptyRow colSpan={9} filtered={replacements.length > 0} empty="No replacement requests yet. Use “Add Replacement”, or “Request Replacement” on an incident." />
              )}
              {shownReplacements.map(r => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs font-medium text-blue-600">{r.id}</TableCell>
                  <TableCell className="text-muted-foreground">{r.date}</TableCell>
                  <TableCell className="font-medium">{r.desc}</TableCell>
                  <TableCell className="font-mono text-xs">{r.prop}</TableCell>
                  <TableCell className="text-right">{r.qty}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{r.reason}</TableCell>
                  <TableCell>{r.requestedBy}</TableCell>
                  <TableCell><ReplacementStatusBadge status={r.status} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewReplacement", item: r })}>
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => setModal({ kind: "editReplacement", item: r })}>
                        <Edit className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Delete" onClick={() => deleteRecord("replacement", r.id)}>
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                      {r.status !== "Completed" && (
                        <Button variant="ghost" size="icon" title="Complete Replacement" onClick={() => completeReplacement(r)}>
                          <CheckCircle className="h-4 w-4 text-emerald-600" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Modals */}
      {modal.kind === "addIncident" && <IncidentFormModal initial={newIncident()} title="Add Incident" onSave={saveIncident} onClose={close} error={error} />}
      {modal.kind === "viewIncident" && <ViewIncidentModal item={modal.item} onClose={close} />}
      {modal.kind === "editIncident" && <IncidentFormModal initial={modal.item} title="Edit Incident" onSave={saveIncident} onClose={close} error={error} />}
      {modal.kind === "resolveIncident" && <MarkResolvedModal id={modal.id} onClose={close} onConfirm={(data) => handleResolve(modal.id, data)} error={error} />}
      {modal.kind === "addRepair" && <RepairFormModal initial={newRepair(modal.from)} title={modal.from ? `Log Repair for ${modal.from.id}` : "Add Repair Record"} onSave={saveRepair} onClose={close} error={error} />}
      {modal.kind === "viewRepair" && <ViewRepairModal item={modal.item} onClose={close} />}
      {modal.kind === "editRepair" && <RepairFormModal initial={modal.item} title="Edit Repair Record" onSave={saveRepair} onClose={close} error={error} />}
      {modal.kind === "addReplacement" && <ReplacementFormModal initial={newReplacement(modal.from)} title={modal.from ? `Request Replacement for ${modal.from.id}` : "Add Replacement Request"} onSave={saveReplacement} onClose={close} error={error} />}
      {modal.kind === "viewReplacement" && <ViewReplacementModal item={modal.item} onClose={close} />}
      {modal.kind === "editReplacement" && <ReplacementFormModal initial={modal.item} title="Edit Replacement Request" onSave={saveReplacement} onClose={close} error={error} />}
      {modal.kind === "deleteRecord" && deleteCopy && (
        <ConfirmDialog
          title={deleteCopy.title}
          message={deleteCopy.message}
          confirmLabel="Delete"
          busyLabel="Deleting..."
          onClose={close}
          onConfirm={() => confirmDeleteRecord(modal.recordKind, modal.id)}
        />
      )}
      {modal.kind === "completeReplacement" && (
        <ConfirmDialog
          title={`Complete replacement ${modal.item.id}?`}
          message={`${modal.item.qty} unit(s) of ${modal.item.desc} return to serviceable stock.`}
          confirmLabel="Complete Replacement"
          busyLabel="Completing..."
          tone="success"
          onClose={close}
          onConfirm={async () => {
            await api.post(`/replacements/${modal.item.id}/complete`, {})
            loadData()
          }}
        />
      )}
    </div>
  )
}
