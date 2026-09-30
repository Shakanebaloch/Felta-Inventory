import { useState, useRef, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import { Plus, Search, AlertTriangle, Wrench, RefreshCw, Eye, Edit, MoreVertical, CheckCircle } from "lucide-react"
import { api } from "@/lib/api"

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
}

// ─── Data ─────────────────────────────────────────────────────────────────────

const INITIAL_INCIDENTS: Incident[] = [
  { id: "INC-2024", date: "2024-10-14", desc: "Main Processing Unit", prop: "PROP-1043", cat: "Controller Hub", qty: 2, cond: "Defective", type: "Power Failure", loc: "Room 101", status: "Repairable", notes: "Unit failed to power on after session. Suspected blown fuse.", reportedBy: "Maria Santos" },
  { id: "INC-2023", date: "2024-10-12", desc: "Ultrasonic Distance Sensor", prop: "PROP-1044", cat: "Sensor", qty: 50, cond: "Broken", type: "Water Damage", loc: "Storage A", status: "For Replacement", notes: "Entire batch exposed to flooding during typhoon.", reportedBy: "Juan dela Cruz" },
  { id: "INC-2022", date: "2024-09-30", desc: "V5 Smart Motor (CS-0005-03)", prop: "CS-0005-03", cat: "Motor", qty: 1, cond: "Under Repair", type: "Mechanical Failure", loc: "Room 101", status: "Under Repair", notes: "Grinding noise detected during operation. Sent to technician.", reportedBy: "Maria Santos" },
]

const INITIAL_REPAIRS: RepairRecord[] = [
  { id: "REP-0041", date: "2024-10-14", desc: "Main Processing Unit", prop: "PROP-1043", cat: "Controller Hub", qty: 2, technician: "TechPro Services", priority: "Urgent", status: "In Progress", estimatedReturn: "2024-10-28", notes: "Suspected blown fuse. Diagnostic in progress." },
  { id: "REP-0040", date: "2024-10-01", desc: "V5 Smart Motor", prop: "CS-0005-03", cat: "Motor", qty: 1, technician: "VEX Authorized Center", priority: "Normal", status: "Pending Pickup", estimatedReturn: "2024-11-05", notes: "Awaiting courier to pick up unit." },
  { id: "REP-0039", date: "2024-08-15", desc: "Large Motor (LEGO)", prop: "CS-0006-02", cat: "Motor", qty: 1, technician: "TechPro Services", priority: "Low", status: "Completed", estimatedReturn: "2024-09-01", notes: "Motor replaced. Unit returned and verified." },
]

const INITIAL_REPLACEMENTS: ReplacementRecord[] = [
  { id: "RPL-0018", date: "2024-10-12", desc: "Ultrasonic Distance Sensor", prop: "PROP-1044", cat: "Sensor", qty: 50, reason: "Water Damage — Total Loss", status: "Approved", requestedBy: "Maria Santos", notes: "Purchase order submitted. Awaiting delivery." },
  { id: "RPL-0017", date: "2024-07-20", desc: "V5 Robot Battery", prop: "CS-0005-05", cat: "Battery", qty: 1, reason: "End of Life — Capacity < 50%", status: "Completed", requestedBy: "Juan dela Cruz", notes: "Replacement unit received and installed." },
]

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
  const v = status === "Completed" ? "success" : status === "Approved" ? "warning" : "secondary"
  return <Badge variant={v as any}>{status}</Badge>
}

// ─── Three-dots menu ──────────────────────────────────────────────────────────

function ThreeDots({ items }: { items: { label: string; icon: React.ReactNode; onClick: () => void; className?: string }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", h)
    return () => document.removeEventListener("mousedown", h)
  }, [])
  return (
    <div ref={ref} className="relative inline-block">
      <Button variant="ghost" size="icon" onClick={() => setOpen(v => !v)}>
        <MoreVertical className="h-4 w-4 text-muted-foreground" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-44 bg-card border rounded-lg shadow-lg z-20 overflow-hidden">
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
  initial, title, onSave, onClose
}: { initial: Incident; title: string; onSave: (i: Incident) => void; onClose: () => void }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof Incident) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in all incident details.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Incident ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="INC-XXXX" /></Field>
          <Field label="Date Reported"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} placeholder="Item name" /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} placeholder="PROP-XXXX" /></Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Select</option>
              <option>Controller Hub</option>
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
          <Button onClick={() => onSave(f)}><AlertTriangle className="mr-2 h-4 w-4" />Save Incident</Button>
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
  initial, title, onSave, onClose
}: { initial: RepairRecord; title: string; onSave: (r: RepairRecord) => void; onClose: () => void }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof RepairRecord) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in repair request details.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Repair ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="REP-XXXX" /></Field>
          <Field label="Date Filed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} /></Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Select</option>
              <option>Controller Hub</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
            </select>
          </Field>
          <Field label="Quantity"><input type="number" className={inputCls} value={f.qty} onChange={set("qty")} /></Field>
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
  initial, title, onSave, onClose
}: { initial: ReplacementRecord; title: string; onSave: (r: ReplacementRecord) => void; onClose: () => void }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof ReplacementRecord) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in replacement request details.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Replacement ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="RPL-XXXX" /></Field>
          <Field label="Date Filed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Equipment Description"><input className={inputCls} value={f.desc} onChange={set("desc")} /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} /></Field>
          <Field label="Category">
            <select className={selectCls} value={f.cat} onChange={set("cat")}>
              <option value="">Select</option>
              <option>Controller Hub</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
            </select>
          </Field>
          <Field label="Quantity"><input type="number" className={inputCls} value={f.qty} onChange={set("qty")} /></Field>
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
              <option>Pending Approval</option>
              <option>Approved</option>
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
  id, onClose, onConfirm
}: {
  id: string; onClose: () => void; onConfirm: (data: { date: string; notes: string }) => void
}) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState("")

  return (
    <Modal isOpen onClose={onClose} title="Mark as Resolved" description={`Close incident ${id}`}>
      <div className="space-y-4">
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-800">
          This will mark the incident as resolved. Ensure the equipment has been repaired or replaced before proceeding.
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
  id: "", date: new Date().toISOString().slice(0, 10), desc: "", prop: "", cat: "",
  qty: 1, cond: "Defective", type: "Physical Damage", loc: "", status: "Repairable",
  notes: "", reportedBy: ""
})

const newRepair = (): RepairRecord => ({
  id: "", date: new Date().toISOString().slice(0, 10), desc: "", prop: "", cat: "",
  qty: 1, technician: "", priority: "Normal", status: "Pending Pickup",
  estimatedReturn: "", notes: ""
})

const newReplacement = (): ReplacementRecord => ({
  id: "", date: new Date().toISOString().slice(0, 10), desc: "", prop: "", cat: "",
  qty: 1, reason: "Beyond Repair", status: "Pending Approval", requestedBy: "", notes: ""
})

// ─── Main Component ───────────────────────────────────────────────────────────

type ModalState =
  | { kind: "none" }
  | { kind: "addIncident" }
  | { kind: "viewIncident"; item: Incident }
  | { kind: "editIncident"; item: Incident }
  | { kind: "resolveIncident"; id: string }
  | { kind: "addRepair" }
  | { kind: "viewRepair"; item: RepairRecord }
  | { kind: "editRepair"; item: RepairRecord }
  | { kind: "addReplacement" }
  | { kind: "viewReplacement"; item: ReplacementRecord }
  | { kind: "editReplacement"; item: ReplacementRecord }

export default function Incidents() {
  const [activeTab, setActiveTab] = useState("incidents")
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [repairs, setRepairs] = useState<RepairRecord[]>([])
  const [replacements, setReplacements] = useState<ReplacementRecord[]>([])
  const [modal, setModal] = useState<ModalState>({ kind: "none" })
  const close = () => setModal({ kind: "none" })

  const loadData = () => {
    api.get<Incident[]>('/incidents').then(setIncidents).catch(console.error)
    api.get<RepairRecord[]>('/repairs').then(setRepairs).catch(console.error)
    api.get<ReplacementRecord[]>('/replacements').then(setReplacements).catch(console.error)
  }

  useEffect(() => {
    loadData()
  }, [])

  const saveIncident = async (item: Incident) => {
    try {
      const exists = incidents.some(x => x.id === item.id)
      if (exists) {
        await api.put(`/incidents/${item.id}`, item)
      } else {
        await api.post('/incidents', item)
      }
      loadData()
    } catch (err) {
      console.error('Error saving incident:', err)
    }
    close()
  }

  const saveRepair = async (item: RepairRecord) => {
    try {
      const exists = repairs.some(x => x.id === item.id)
      if (exists) {
        await api.put(`/repairs/${item.id}`, item)
      } else {
        await api.post('/repairs', item)
      }
      loadData()
    } catch (err) {
      console.error('Error saving repair:', err)
    }
    close()
  }

  const saveReplacement = async (item: ReplacementRecord) => {
    try {
      const exists = replacements.some(x => x.id === item.id)
      if (exists) {
        await api.put(`/replacements/${item.id}`, item)
      } else {
        await api.post('/replacements', item)
      }
      loadData()
    } catch (err) {
      console.error('Error saving replacement:', err)
    }
    close()
  }

  const handleResolve = async (id: string, data: { date: string; notes: string }) => {
    try {
      await api.post(`/incidents/${id}/resolve`, data)
      loadData()
    } catch (err) {
      console.error('Error resolving incident:', err)
    }
    close()
  }

  const addLabel = activeTab === "incidents" ? "Add Incident" : activeTab === "repair" ? "Add Repair Record" : "Add Replacement"
  const onAdd = () => {
    if (activeTab === "incidents") setModal({ kind: "addIncident" })
    else if (activeTab === "repair") setModal({ kind: "addRepair" })
    else setModal({ kind: "addReplacement" })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Incidents, Repairs & Replacements</h1>
          <p className="text-muted-foreground">Manage broken, defective, and lost equipment workflows.</p>
        </div>
        <Button onClick={onAdd}><Plus className="mr-2 h-4 w-4" />{addLabel}</Button>
      </div>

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
        {[["incidents", "Incidents"], ["repair", "Repairs"], ["replacement", "Replacements"]].map(([v, l]) => (
          <button key={v} onClick={() => setActiveTab(v)}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${activeTab === v ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search by ID, equipment, property number..."
            className="w-full bg-muted border-transparent rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <div className="flex items-center gap-2">
          <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
            <option>All Statuses</option>
            {activeTab === "incidents" && <><option>Repairable</option><option>For Replacement</option><option>Under Repair</option><option>Resolved</option></>}
            {activeTab === "repair" && <><option>Pending Pickup</option><option>In Progress</option><option>Completed</option></>}
            {activeTab === "replacement" && <><option>Pending Approval</option><option>Approved</option><option>Completed</option></>}
          </select>
        </div>
      </Card>

      <Card>
        {activeTab === "incidents" && (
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
              {incidents.map(inc => (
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
                      <ThreeDots items={[
                        { label: "Mark Resolved", icon: <CheckCircle className="h-4 w-4" />, onClick: () => setModal({ kind: "resolveIncident", id: inc.id }), className: "text-emerald-700" },
                        { label: "Log Repair", icon: <Wrench className="h-4 w-4" />, onClick: () => setModal({ kind: "addRepair" }), className: "text-blue-700" },
                      ]} />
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
              {repairs.map(r => (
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
              {replacements.map(r => (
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
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Modals */}
      {modal.kind === "addIncident" && <IncidentFormModal initial={newIncident()} title="Add Incident" onSave={saveIncident} onClose={close} />}
      {modal.kind === "viewIncident" && <ViewIncidentModal item={modal.item} onClose={close} />}
      {modal.kind === "editIncident" && <IncidentFormModal initial={modal.item} title="Edit Incident" onSave={saveIncident} onClose={close} />}
      {modal.kind === "resolveIncident" && <MarkResolvedModal id={modal.id} onClose={close} onConfirm={(data) => handleResolve(modal.id, data)} />}
      {modal.kind === "addRepair" && <RepairFormModal initial={newRepair()} title="Add Repair Record" onSave={saveRepair} onClose={close} />}
      {modal.kind === "viewRepair" && <ViewRepairModal item={modal.item} onClose={close} />}
      {modal.kind === "editRepair" && <RepairFormModal initial={modal.item} title="Edit Repair Record" onSave={saveRepair} onClose={close} />}
      {modal.kind === "addReplacement" && <ReplacementFormModal initial={newReplacement()} title="Add Replacement Request" onSave={saveReplacement} onClose={close} />}
      {modal.kind === "viewReplacement" && <ViewReplacementModal item={modal.item} onClose={close} />}
      {modal.kind === "editReplacement" && <ReplacementFormModal initial={modal.item} title="Edit Replacement Request" onSave={saveReplacement} onClose={close} />}
    </div>
  )
}
