import React, { useState, useRef, useEffect } from "react"
import { Card } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import {
  Search, Plus, Filter, Printer, MoreVertical, Eye, ArrowLeftRight, Edit,
  ChevronDown, ChevronRight, Box, Trash2, AlertTriangle, Wrench, X
} from "lucide-react"
import { api } from "@/lib/api"

// ─── Types ───────────────────────────────────────────────────────────────────

interface InventoryItem {
  id: string
  category: string
  desc: string
  brand: string
  serial: string
  kit: string
  total: number
  serviceable: number
  repair: number
  replace: number
  loc: string
  status: string
  personAccountable: string
  acquisitionDate: string
  notes: string
}

interface Component {
  id: string
  name: string
  category: string
  serial: string
  condition: string
  status: string
  personAccountable: string
  acquisitionDate: string
  notes: string
}

interface CoreSet {
  id: string
  category: string
  desc: string
  brand: string
  loc: string
  status: string
  completionStatus: string
  personAccountable: string
  acquisitionDate: string
  notes: string
  components: Component[]
}

// ─── Data ────────────────────────────────────────────────────────────────────

const INITIAL_INVENTORY: InventoryItem[] = [
  { id: "PROP-1042", category: "Robotics Kit", desc: "Advanced Student Kit V2", brand: "Lego Education", serial: "SN-9421A", kit: "KIT-A1", total: 40, serviceable: 35, repair: 3, replace: 2, loc: "Room 101", status: "In Stock", personAccountable: "Maria Santos", acquisitionDate: "2022-06-15", notes: "Annual inspection due June 2025." },
  { id: "PROP-1043", category: "Controller Hub", desc: "Main Processing Unit", brand: "VEX", serial: "SN-1123X", kit: "-", total: 15, serviceable: 2, repair: 10, replace: 3, loc: "Storage B", status: "Low Stock", personAccountable: "Juan dela Cruz", acquisitionDate: "2021-03-10", notes: "10 units currently with technician for firmware update." },
  { id: "PROP-1044", category: "Sensor", desc: "Ultrasonic Distance Sensor", brand: "Arduino", serial: "SN-4432P", kit: "-", total: 50, serviceable: 0, repair: 0, replace: 50, loc: "Storage A", status: "Out of Stock", personAccountable: "Maria Santos", acquisitionDate: "2020-09-01", notes: "All units defective due to water damage. Replacement batch ordered." },
  { id: "PROP-1045", category: "Motor", desc: "High Torque Servo", brand: "Rev Robotics", serial: "SN-9912", kit: "KIT-M", total: 120, serviceable: 110, repair: 5, replace: 5, loc: "Room 102", status: "In Stock", personAccountable: "Juan dela Cruz", acquisitionDate: "2023-01-20", notes: "5 units sent out for calibration." },
]

const INITIAL_CORE_SETS: CoreSet[] = [
  {
    id: "CS-0005", category: "Robotics Kit", desc: "VEX V5 Classroom Starter Kit", brand: "VEX Robotics", loc: "Room 101", status: "In Stock", completionStatus: "Incomplete",
    personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "Missing 1 battery; ordered replacement.",
    components: [
      { id: "CS-0005-01", name: "V5 Robot Brain", category: "Controller Hub", serial: "SN-9421A", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "" },
      { id: "CS-0005-02", name: "V5 Controller", category: "Controller", serial: "SN-9421B", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "" },
      { id: "CS-0005-03", name: "V5 Smart Motor", category: "Motor", serial: "SN-9421C", condition: "Under Repair", status: "In Repair", personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "Sent to technician on 2024-11-10." },
      { id: "CS-0005-04", name: "V5 Radio", category: "Sensor", serial: "SN-9421D", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "" },
      { id: "CS-0005-05", name: "V5 Robot Battery", category: "Battery", serial: "SN-9421E", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2022-08-01", notes: "" },
    ]
  },
  {
    id: "CS-0006", category: "Robotics Kit", desc: "LEGO Spike Prime Set", brand: "Lego Education", loc: "Storage B", status: "Low Stock", completionStatus: "Incomplete",
    personAccountable: "Juan dela Cruz", acquisitionDate: "2021-06-15", notes: "Large motor is defective.",
    components: [
      { id: "CS-0006-01", name: "Large Hub", category: "Controller Hub", serial: "SN-1123X", condition: "Serviceable", status: "Available", personAccountable: "Juan dela Cruz", acquisitionDate: "2021-06-15", notes: "" },
      { id: "CS-0006-02", name: "Large Motor", category: "Motor", serial: "SN-1123Y", condition: "Defective", status: "In Repair", personAccountable: "Juan dela Cruz", acquisitionDate: "2021-06-15", notes: "Overheated during session on 2024-10-05." },
      { id: "CS-0006-03", name: "Color Sensor", category: "Sensor", serial: "SN-1123Z", condition: "Serviceable", status: "Available", personAccountable: "Juan dela Cruz", acquisitionDate: "2021-06-15", notes: "" },
    ]
  },
  {
    id: "CS-0007", category: "Robotics Kit", desc: "Arduino Advanced Kit", brand: "Arduino", loc: "Storage A", status: "In Stock", completionStatus: "Complete",
    personAccountable: "Maria Santos", acquisitionDate: "2023-02-28", notes: "All components verified complete as of March 2024.",
    components: [
      { id: "CS-0007-01", name: "Arduino Mega 2560", category: "Controller Hub", serial: "SN-8822A", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2023-02-28", notes: "" },
      { id: "CS-0007-02", name: "Ultrasonic Sensor", category: "Sensor", serial: "SN-8822B", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2023-02-28", notes: "" },
      { id: "CS-0007-03", name: "Servo Motor", category: "Motor", serial: "SN-8822C", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2023-02-28", notes: "" },
      { id: "CS-0007-04", name: "Breadboard", category: "Accessory", serial: "-", condition: "Serviceable", status: "Available", personAccountable: "Maria Santos", acquisitionDate: "2023-02-28", notes: "" },
    ]
  },
]

// ─── Small reusable pieces ────────────────────────────────────────────────────

function StatusIndicator({ status }: { status: string }) {
  if (status === "In Stock") return <Badge variant="success">In Stock</Badge>
  if (status === "Low Stock") return <Badge variant="warning">Low Stock</Badge>
  return <Badge variant="destructive">Out of Stock</Badge>
}

function ConditionBadge({ condition }: { condition: string }) {
  const color =
    condition === "Serviceable" ? "text-emerald-700 bg-emerald-50 border-emerald-200"
    : condition === "Under Repair" ? "text-amber-700 bg-amber-50 border-amber-200"
    : "text-red-700 bg-red-50 border-red-200"
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${color}`}>
      {condition}
    </span>
  )
}

function LabeledField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{label}</div>
      <div className="text-sm font-medium">{value || <span className="text-muted-foreground italic">—</span>}</div>
    </div>
  )
}

// ─── Three-dots dropdown ──────────────────────────────────────────────────────

function ActionsMenu({ onLogIncident, onRepair }: { onLogIncident: () => void; onRepair: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  return (
    <div ref={ref} className="relative">
      <Button variant="ghost" size="icon" onClick={() => setOpen(v => !v)}>
        <MoreVertical className="h-4 w-4 text-muted-foreground" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-44 bg-card border rounded-lg shadow-lg z-20 overflow-hidden">
          <button
            className="flex items-center gap-2 w-full px-3 py-2 text-sm hover:bg-muted transition-colors text-amber-700"
            onClick={() => { setOpen(false); onLogIncident() }}
          >
            <AlertTriangle className="h-4 w-4" /> Log Incident
          </button>
          <button
            className="flex items-center gap-2 w-full px-3 py-2 text-sm hover:bg-muted transition-colors text-blue-700"
            onClick={() => { setOpen(false); onRepair() }}
          >
            <Wrench className="h-4 w-4" /> Log for Repair
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Shared form field ────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}

const inputCls = "w-full bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
const selectCls = "w-full bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"

// ─── View Details Modal ───────────────────────────────────────────────────────

function ViewItemModal({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Item Details" description={`Full record for ${item.id}`}>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Property No." value={<span className="font-mono">{item.id}</span>} />
          <LabeledField label="Category" value={item.category} />
          <LabeledField label="Description" value={item.desc} />
          <LabeledField label="Brand / Model" value={item.brand} />
          <LabeledField label="Serial No." value={<span className="font-mono">{item.serial}</span>} />
          <LabeledField label="Kit Ref." value={item.kit} />
          <LabeledField label="Location" value={item.loc} />
          <LabeledField label="Status" value={<StatusIndicator status={item.status} />} />
        </div>

        <div className="grid grid-cols-4 gap-3 bg-muted/60 rounded-lg p-4">
          <div className="text-center">
            <p className="text-2xl font-bold">{item.total}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Total</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-emerald-600">{item.serviceable}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Serviceable</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-amber-600">{item.repair}</p>
            <p className="text-xs text-muted-foreground mt-0.5">For Repair</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-red-600">{item.replace}</p>
            <p className="text-xs text-muted-foreground mt-0.5">For Replace</p>
          </div>
        </div>

        <div className="border-t pt-4 grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Person Accountable" value={item.personAccountable} />
          <LabeledField label="Acquisition Date" value={item.acquisitionDate} />
          <div className="col-span-2">
            <LabeledField label="Notes" value={item.notes} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ─── View Core Set / Component Detail Modal ───────────────────────────────────

function ViewCoreSetModal({ item, onClose }: { item: CoreSet; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Core Set Details" description={`Full record for ${item.id}`} className="max-w-3xl">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Core Set ID" value={<span className="font-mono">{item.id}</span>} />
          <LabeledField label="Category" value={item.category} />
          <LabeledField label="Description" value={item.desc} />
          <LabeledField label="Brand / Model" value={item.brand} />
          <LabeledField label="Location" value={item.loc} />
          <LabeledField label="Status" value={<StatusIndicator status={item.status} />} />
          <LabeledField label="Completion" value={
            <Badge variant={item.completionStatus === "Complete" ? "success" : "warning"}>{item.completionStatus}</Badge>
          } />
        </div>

        <div className="border-t pt-4 grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Person Accountable" value={item.personAccountable} />
          <LabeledField label="Acquisition Date" value={item.acquisitionDate} />
          <div className="col-span-2">
            <LabeledField label="Notes" value={item.notes} />
          </div>
        </div>

        <div className="border-t pt-4">
          <h3 className="text-sm font-semibold mb-3">Components ({item.components.length})</h3>
          <div className="space-y-2">
            {item.components.map(c => (
              <div key={c.id} className="flex items-center justify-between bg-muted/50 rounded-lg px-3 py-2">
                <div>
                  <p className="text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground font-mono">{c.id} · {c.serial}</p>
                </div>
                <div className="flex items-center gap-2">
                  <ConditionBadge condition={c.condition} />
                  <Badge variant={c.status === "Available" ? "success" : "warning"} className="text-[10px]">{c.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

function ViewComponentModal({ comp, onClose }: { comp: Component; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Component Details" description={`Full record for ${comp.id}`}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Property No." value={<span className="font-mono">{comp.id}</span>} />
          <LabeledField label="Component Name" value={comp.name} />
          <LabeledField label="Category" value={comp.category} />
          <LabeledField label="Serial No." value={<span className="font-mono">{comp.serial}</span>} />
          <LabeledField label="Condition" value={<ConditionBadge condition={comp.condition} />} />
          <LabeledField label="Status" value={
            <Badge variant={comp.status === "Available" ? "success" : "warning"} className="text-xs">{comp.status}</Badge>
          } />
        </div>
        <div className="border-t pt-4 grid grid-cols-2 gap-x-6 gap-y-4">
          <LabeledField label="Person Accountable" value={comp.personAccountable} />
          <LabeledField label="Acquisition Date" value={comp.acquisitionDate} />
          <div className="col-span-2">
            <LabeledField label="Notes" value={comp.notes} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ─── Add / Edit Inventory Item Modal ─────────────────────────────────────────

const emptyItem = (): InventoryItem => ({
  id: "", category: "", desc: "", brand: "", serial: "", kit: "-",
  total: 0, serviceable: 0, repair: 0, replace: 0,
  loc: "", status: "In Stock",
  personAccountable: "", acquisitionDate: "", notes: ""
})

function ItemFormModal({
  initial, title, description, onSave, onClose
}: {
  initial: InventoryItem
  title: string
  description: string
  onSave: (item: InventoryItem) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<InventoryItem>(initial)
  const set = (k: keyof InventoryItem) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  return (
    <Modal isOpen onClose={onClose} title={title} description={description} className="max-w-3xl">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Property No."><input className={inputCls + " font-mono"} value={form.id} onChange={set("id")} placeholder="PROP-XXXX" /></Field>
          <Field label="Category">
            <select className={selectCls} value={form.category} onChange={set("category")}>
              <option value="">Select category</option>
              <option>Robotics Kit</option>
              <option>Controller Hub</option>
              <option>Sensor</option>
              <option>Motor</option>
              <option>Battery</option>
              <option>Accessory</option>
            </select>
          </Field>
          <Field label="Description"><input className={inputCls} value={form.desc} onChange={set("desc")} placeholder="Item description" /></Field>
          <Field label="Brand / Model"><input className={inputCls} value={form.brand} onChange={set("brand")} placeholder="e.g. VEX Robotics" /></Field>
          <Field label="Serial No."><input className={inputCls + " font-mono"} value={form.serial} onChange={set("serial")} placeholder="SN-XXXXX" /></Field>
          <Field label="Kit Ref."><input className={inputCls + " font-mono"} value={form.kit} onChange={set("kit")} placeholder="KIT-A1 or —" /></Field>
          <Field label="Location"><input className={inputCls} value={form.loc} onChange={set("loc")} placeholder="e.g. Room 101" /></Field>
          <Field label="Status">
            <select className={selectCls} value={form.status} onChange={set("status")}>
              <option>In Stock</option>
              <option>Low Stock</option>
              <option>Out of Stock</option>
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-4 gap-4 bg-muted/50 rounded-lg p-4">
          <Field label="Total"><input type="number" className={inputCls} value={form.total} onChange={set("total")} /></Field>
          <Field label="Serviceable"><input type="number" className={inputCls} value={form.serviceable} onChange={set("serviceable")} /></Field>
          <Field label="For Repair"><input type="number" className={inputCls} value={form.repair} onChange={set("repair")} /></Field>
          <Field label="For Replace"><input type="number" className={inputCls} value={form.replace} onChange={set("replace")} /></Field>
        </div>

        <div className="border-t pt-4 grid grid-cols-2 gap-4">
          <Field label="Person Accountable"><input className={inputCls} value={form.personAccountable} onChange={set("personAccountable")} placeholder="Full name" /></Field>
          <Field label="Acquisition Date"><input type="date" className={inputCls} value={form.acquisitionDate} onChange={set("acquisitionDate")} /></Field>
          <div className="col-span-2">
            <Field label="Notes">
              <textarea className={inputCls + " resize-none"} rows={3} value={form.notes} onChange={set("notes")} placeholder="Additional notes..." />
            </Field>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)}>Save Item</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Add / Edit Core Set Modal ────────────────────────────────────────────────

const emptySet = (): CoreSet => ({
  id: "", category: "Robotics Kit", desc: "", brand: "", loc: "", status: "In Stock",
  completionStatus: "Incomplete", personAccountable: "", acquisitionDate: "", notes: "",
  components: [{ id: "", name: "", category: "", serial: "", condition: "Serviceable", status: "Available", personAccountable: "", acquisitionDate: "", notes: "" }]
})

function CoreSetFormModal({
  initial, title, description, onSave, onClose
}: {
  initial: CoreSet
  title: string
  description: string
  onSave: (item: CoreSet) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<CoreSet>(initial)
  const setF = (k: keyof CoreSet) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  const addComp = () => setForm(f => ({
    ...f,
    components: [...f.components, { id: "", name: "", category: "", serial: "", condition: "Serviceable", status: "Available", personAccountable: "", acquisitionDate: "", notes: "" }]
  }))
  const removeComp = (i: number) => setForm(f => ({ ...f, components: f.components.filter((_, idx) => idx !== i) }))
  const setComp = (i: number, k: keyof Component) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => {
      const comps = [...f.components]
      comps[i] = { ...comps[i], [k]: e.target.value }
      return { ...f, components: comps }
    })

  return (
    <Modal isOpen onClose={onClose} title={title} description={description} className="max-w-3xl">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Core Set ID"><input className={inputCls + " font-mono"} value={form.id} onChange={setF("id")} placeholder="CS-XXXX" /></Field>
          <Field label="Description"><input className={inputCls} value={form.desc} onChange={setF("desc")} placeholder="e.g. VEX Classroom Kit" /></Field>
          <Field label="Category"><input className={inputCls} value={form.category} onChange={setF("category")} /></Field>
          <Field label="Brand / Model"><input className={inputCls} value={form.brand} onChange={setF("brand")} placeholder="e.g. VEX Robotics" /></Field>
          <Field label="Location"><input className={inputCls} value={form.loc} onChange={setF("loc")} placeholder="e.g. Room 101" /></Field>
          <Field label="Status">
            <select className={selectCls} value={form.status} onChange={setF("status")}>
              <option>In Stock</option>
              <option>Low Stock</option>
              <option>Out of Stock</option>
            </select>
          </Field>
        </div>

        <div className="border-t pt-4 grid grid-cols-2 gap-4">
          <Field label="Person Accountable"><input className={inputCls} value={form.personAccountable} onChange={setF("personAccountable")} placeholder="Full name" /></Field>
          <Field label="Acquisition Date"><input type="date" className={inputCls} value={form.acquisitionDate} onChange={setF("acquisitionDate")} /></Field>
          <div className="col-span-2">
            <Field label="Notes">
              <textarea className={inputCls + " resize-none"} rows={2} value={form.notes} onChange={setF("notes")} placeholder="Additional notes..." />
            </Field>
          </div>
        </div>

        <div className="border-t pt-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">Electronic Components</h3>
              <p className="text-xs text-muted-foreground">List all parts that belong inside this set.</p>
            </div>
            <Button variant="outline" size="sm" onClick={addComp}><Plus className="mr-1.5 h-3.5 w-3.5" />Add Component</Button>
          </div>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {form.components.map((comp, i) => (
              <div key={i} className="bg-muted/40 border rounded-lg p-3 space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input className="bg-background border rounded-md px-2.5 py-1.5 text-sm col-span-2" placeholder="Component name (e.g. V5 Brain)" value={comp.name} onChange={setComp(i, "name")} />
                  <input className="bg-background border rounded-md px-2.5 py-1.5 text-sm font-mono" placeholder="Serial No." value={comp.serial} onChange={setComp(i, "serial")} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select className="bg-background border rounded-md px-2.5 py-1.5 text-sm" value={comp.category} onChange={setComp(i, "category")}>
                    <option value="">Category</option>
                    <option>Controller Hub</option>
                    <option>Controller</option>
                    <option>Motor</option>
                    <option>Sensor</option>
                    <option>Battery</option>
                    <option>Accessory</option>
                  </select>
                  <select className="bg-background border rounded-md px-2.5 py-1.5 text-sm" value={comp.condition} onChange={setComp(i, "condition")}>
                    <option>Serviceable</option>
                    <option>Under Repair</option>
                    <option>Defective</option>
                  </select>
                  <div className="flex gap-1">
                    <select className="bg-background border rounded-md px-2.5 py-1.5 text-sm flex-1" value={comp.status} onChange={setComp(i, "status")}>
                      <option>Available</option>
                      <option>In Repair</option>
                      <option>Borrowed</option>
                    </select>
                    <button className="text-destructive hover:bg-destructive/10 rounded-md px-1.5 transition-colors" onClick={() => removeComp(i)}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)}>Save Core Set</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Borrow Modal ─────────────────────────────────────────────────────────────

function BorrowModal({
  itemName, itemId, onClose, onBorrow
}: {
  itemName: string; itemId: string; onClose: () => void; onBorrow: (data: any) => void
}) {
  const [borrower, setBorrower] = useState("")
  const [qty, setQty] = useState(1)
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [due, setDue] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [purpose, setPurpose] = useState("")

  return (
    <Modal isOpen onClose={onClose} title="Borrow Item" description={`Log a borrowing transaction for ${itemId}`}>
      <div className="space-y-4">
        <div className="bg-muted/60 rounded-lg px-4 py-3">
          <p className="text-xs text-muted-foreground">Item</p>
          <p className="font-medium">{itemName}</p>
          <p className="font-mono text-xs text-muted-foreground">{itemId}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Borrower Name"><input className={inputCls} placeholder="Full name" value={borrower} onChange={e => setBorrower(e.target.value)} /></Field>
          <Field label="Quantity / Units"><input type="number" className={inputCls} value={qty} min={1} onChange={e => setQty(Number(e.target.value))} /></Field>
          <Field label="Borrow Date"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="Expected Return Date"><input type="date" className={inputCls} value={due} onChange={e => setDue(e.target.value)} /></Field>
          <div className="col-span-2">
            <Field label="Purpose / Notes"><textarea className={inputCls + " resize-none"} rows={3} placeholder="Purpose of borrowing..." value={purpose} onChange={e => setPurpose(e.target.value)} /></Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onBorrow({ borrower, qty, date, due, purpose })}><ArrowLeftRight className="mr-2 h-4 w-4" />Confirm Borrow</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Incident / Repair Modal ──────────────────────────────────────────────────

function IncidentModal({
  itemName, itemId, type, onClose, onSubmit
}: {
  itemName: string; itemId: string; type: "incident" | "repair"; onClose: () => void; onSubmit: (data: any) => void
}) {
  const isIncident = type === "incident"
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [incidentType, setIncidentType] = useState("Physical Damage")
  const [priority, setPriority] = useState("Normal")
  const [desc, setDesc] = useState("")

  return (
    <Modal
      isOpen onClose={onClose}
      title={isIncident ? "Log Incident" : "Log for Repair"}
      description={`Record a ${isIncident ? "damage/loss incident" : "repair request"} for ${itemId}`}
    >
      <div className="space-y-4">
        <div className="bg-muted/60 rounded-lg px-4 py-3">
          <p className="text-xs text-muted-foreground">Item</p>
          <p className="font-medium">{itemName}</p>
          <p className="font-mono text-xs text-muted-foreground">{itemId}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Date Reported"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
          {isIncident ? (
            <Field label="Incident Type">
              <select className={selectCls} value={incidentType} onChange={e => setIncidentType(e.target.value)}>
                <option>Physical Damage</option>
                <option>Loss / Missing</option>
                <option>Malfunction</option>
                <option>Other</option>
              </select>
            </Field>
          ) : (
            <Field label="Repair Priority">
              <select className={selectCls} value={priority} onChange={e => setPriority(e.target.value)}>
                <option>Normal</option>
                <option>Urgent</option>
                <option>Low</option>
              </select>
            </Field>
          )}
          <div className="col-span-2">
            <Field label="Description">
              <textarea className={inputCls + " resize-none"} rows={4} placeholder={isIncident ? "Describe what happened..." : "Describe what needs to be repaired..."} value={desc} onChange={e => setDesc(e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSubmit({ date, incidentType, priority, desc })} className={isIncident ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}>
            {isIncident ? <><AlertTriangle className="mr-2 h-4 w-4" />Submit Incident</> : <><Wrench className="mr-2 h-4 w-4" />Submit Repair Request</>}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

type ModalState =
  | { kind: "none" }
  | { kind: "addItem" }
  | { kind: "viewItem"; item: InventoryItem }
  | { kind: "editItem"; item: InventoryItem }
  | { kind: "borrowItem"; id: string; name: string }
  | { kind: "incidentItem"; id: string; name: string; type: "incident" | "repair" }
  | { kind: "addSet" }
  | { kind: "viewSet"; item: CoreSet }
  | { kind: "editSet"; item: CoreSet }
  | { kind: "borrowSet"; id: string; name: string }
  | { kind: "incidentSet"; id: string; name: string; type: "incident" | "repair" }
  | { kind: "viewComp"; comp: Component }
  | { kind: "editComp"; comp: Component; setId: string }
  | { kind: "borrowComp"; id: string; name: string }
  | { kind: "incidentComp"; id: string; name: string; type: "incident" | "repair" }

export default function Inventory() {
  const [activeTab, setActiveTab] = useState("inventory")
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [inventory, setInventory] = useState<InventoryItem[]>([])
  const [coreSets, setCoreSets] = useState<CoreSet[]>([])
  const [modal, setModal] = useState<ModalState>({ kind: "none" })

  const loadData = () => {
    api.get<InventoryItem[]>('/inventory').then(setInventory).catch(console.error)
    api.get<CoreSet[]>('/core-sets').then(setCoreSets).catch(console.error)
  }

  useEffect(() => {
    loadData()
  }, [])

  const closeModal = () => setModal({ kind: "none" })

  const toggleRow = (id: string) => {
    const next = new Set(expandedRows)
    next.has(id) ? next.delete(id) : next.add(id)
    setExpandedRows(next)
  }

  const saveItem = async (item: InventoryItem) => {
    try {
      const exists = inventory.some(x => x.id === item.id)
      if (exists) {
        await api.put(`/inventory/${item.id}`, item)
      } else {
        await api.post('/inventory', item)
      }
      loadData()
    } catch (err) {
      console.error('Error saving item:', err)
    }
    closeModal()
  }

  const saveSet = async (set: CoreSet) => {
    try {
      const exists = coreSets.some(x => x.id === set.id)
      if (exists) {
        await api.put(`/core-sets/${set.id}`, set)
      } else {
        await api.post('/core-sets', set)
      }
      loadData()
    } catch (err) {
      console.error('Error saving Core Set:', err)
    }
    closeModal()
  }

  const handleBorrow = async (borrowData: any) => {
    if (modal.kind !== "borrowItem" && modal.kind !== "borrowSet" && modal.kind !== "borrowComp") return
    try {
      const itemType = modal.kind === "borrowItem" ? "inventory_item" : modal.kind === "borrowSet" ? "core_set" : "component"
      await api.post('/loans', {
        prop: modal.id,
        item: modal.name,
        itemType,
        borrower: borrowData.borrower || "Anonymous",
        qty: borrowData.qty || 1,
        date: borrowData.date,
        due: borrowData.due,
        purpose: borrowData.purpose
      })
      loadData()
    } catch (err) {
      console.error('Error creating loan:', err)
    }
    closeModal()
  }

  const handleIncident = async (incidentData: any) => {
    if (modal.kind !== "incidentItem" && modal.kind !== "incidentSet" && modal.kind !== "incidentComp") return
    try {
      if (modal.type === "incident") {
        await api.post('/incidents', {
          prop: modal.id,
          desc: modal.name,
          date: incidentData.date,
          type: incidentData.incidentType,
          notes: incidentData.desc,
          cond: "Defective",
          status: "Repairable"
        })
      } else {
        await api.post('/repairs', {
          prop: modal.id,
          desc: modal.name,
          date: incidentData.date,
          priority: incidentData.priority,
          notes: incidentData.desc,
          technician: "TechPro Services"
        })
      }
      loadData()
    } catch (err) {
      console.error('Error filing incident/repair:', err)
    }
    closeModal()
  }

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
          <p className="text-muted-foreground">Manage, monitor, and track all equipment and inventory assets.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline"><Printer className="mr-2 h-4 w-4" />Print Sheet</Button>
          {activeTab === "core_sets"
            ? <Button onClick={() => setModal({ kind: "addSet" })}><Plus className="mr-2 h-4 w-4" />Add Core Set</Button>
            : <Button onClick={() => setModal({ kind: "addItem" })}><Plus className="mr-2 h-4 w-4" />Add Item</Button>
          }
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 border-b">
        {[["inventory", "General Inventory"], ["core_sets", "Core Sets"]].map(([val, label]) => (
          <button key={val} onClick={() => setActiveTab(val)}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${activeTab === val ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Search + Filter */}
      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search property number, description, serial number..." className="w-full bg-muted border-transparent rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <div className="flex items-center gap-2">
          {activeTab === "core_sets" ? (
            <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
              <option>All Completion</option>
              <option>Complete</option>
              <option>Incomplete</option>
            </select>
          ) : (
            <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
              <option>All Categories</option>
              <option>Robotics Kit</option>
              <option>Controller Hub</option>
              <option>Sensor</option>
              <option>Motor</option>
            </select>
          )}
          <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
            <option>All Statuses</option>
            <option>In Stock</option>
            <option>Low Stock</option>
            <option>Out of Stock</option>
          </select>
          <Button variant="outline" size="icon"><Filter className="h-4 w-4" /></Button>
        </div>
      </Card>

      {/* Table */}
      <Card>
        {activeTab === "inventory" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">Property No.</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Brand / Model</TableHead>
                <TableHead>Serial No.</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Serviceable</TableHead>
                <TableHead className="text-right">Repair</TableHead>
                <TableHead className="text-right">Replace</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inventory.map(item => (
                <TableRow key={item.id}>
                  <TableCell className="font-mono text-xs font-medium">{item.id}</TableCell>
                  <TableCell>{item.category}</TableCell>
                  <TableCell className="font-medium">{item.desc}</TableCell>
                  <TableCell className="text-muted-foreground">{item.brand}</TableCell>
                  <TableCell className="font-mono text-xs">{item.serial}</TableCell>
                  <TableCell className="text-right font-medium">{item.total}</TableCell>
                  <TableCell className="text-right text-emerald-600 font-medium">{item.serviceable}</TableCell>
                  <TableCell className="text-right text-amber-600 font-medium">{item.repair}</TableCell>
                  <TableCell className="text-right text-red-600 font-medium">{item.replace}</TableCell>
                  <TableCell className="text-muted-foreground">{item.loc}</TableCell>
                  <TableCell><StatusIndicator status={item.status} /></TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewItem", item })}>
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Borrow" onClick={() => setModal({ kind: "borrowItem", id: item.id, name: item.desc })}>
                        <ArrowLeftRight className="h-4 w-4 text-blue-600" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Edit Item" onClick={() => setModal({ kind: "editItem", item })}>
                        <Edit className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <ActionsMenu
                        onLogIncident={() => setModal({ kind: "incidentItem", id: item.id, name: item.desc, type: "incident" })}
                        onRepair={() => setModal({ kind: "incidentItem", id: item.id, name: item.desc, type: "repair" })}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead className="whitespace-nowrap">Core Set ID</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Brand / Model</TableHead>
                <TableHead>Completion</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {coreSets.map(item => (
                <React.Fragment key={item.id}>
                  <TableRow
                    className={`${expandedRows.has(item.id) ? "bg-muted/30" : "hover:bg-muted/30"} cursor-pointer`}
                    onClick={() => toggleRow(item.id)}
                  >
                    <TableCell>
                      {expandedRows.has(item.id)
                        ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    </TableCell>
                    <TableCell className="font-mono text-sm font-semibold text-primary">
                      <div className="flex items-center gap-2"><Box className="h-4 w-4 text-primary/70" />{item.id}</div>
                    </TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell className="font-medium">{item.desc}</TableCell>
                    <TableCell className="text-muted-foreground">{item.brand}</TableCell>
                    <TableCell><Badge variant={item.completionStatus === "Complete" ? "success" : "warning"}>{item.completionStatus}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{item.loc}</TableCell>
                    <TableCell><StatusIndicator status={item.status} /></TableCell>
                    <TableCell className="text-right" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-0.5">
                        <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewSet", item })}>
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Borrow Core Set" onClick={() => setModal({ kind: "borrowSet", id: item.id, name: item.desc })}>
                          <ArrowLeftRight className="h-4 w-4 text-blue-600" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Edit Core Set" onClick={() => setModal({ kind: "editSet", item })}>
                          <Edit className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        <ActionsMenu
                          onLogIncident={() => setModal({ kind: "incidentSet", id: item.id, name: item.desc, type: "incident" })}
                          onRepair={() => setModal({ kind: "incidentSet", id: item.id, name: item.desc, type: "repair" })}
                        />
                      </div>
                    </TableCell>
                  </TableRow>

                  {expandedRows.has(item.id) && (
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableCell colSpan={9} className="p-0 border-b">
                        <div className="p-4 pl-[4.5rem] pr-8">
                          <div className="max-w-5xl">
                            <div className="flex justify-between items-center mb-3">
                              <h4 className="text-sm font-semibold">Set Components</h4>
                              <Button variant="outline" size="sm" className="h-7 text-xs"
                                onClick={() => setModal({ kind: "editSet", item })}>
                                <Plus className="mr-1 h-3 w-3" />Add Component
                              </Button>
                            </div>
                            <Table className="bg-card rounded-md border shadow-sm">
                              <TableHeader>
                                <TableRow className="bg-muted/50">
                                  <TableHead className="py-2 h-8 w-[15%]">Property No.</TableHead>
                                  <TableHead className="py-2 h-8 w-[22%]">Item / Component</TableHead>
                                  <TableHead className="py-2 h-8 w-[15%]">Category</TableHead>
                                  <TableHead className="py-2 h-8 w-[13%]">Serial No.</TableHead>
                                  <TableHead className="py-2 h-8 w-[10%]">Status</TableHead>
                                  <TableHead className="py-2 h-8 w-[12%]">Condition</TableHead>
                                  <TableHead className="py-2 h-8 text-right w-[13%]">Actions</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {item.components.map(comp => (
                                  <TableRow key={comp.id}>
                                    <TableCell className="font-mono text-xs py-2 font-medium">{comp.id}</TableCell>
                                    <TableCell className="py-2 font-medium text-sm">{comp.name}</TableCell>
                                    <TableCell className="py-2 text-xs text-muted-foreground">{comp.category}</TableCell>
                                    <TableCell className="font-mono text-xs text-muted-foreground py-2">{comp.serial}</TableCell>
                                    <TableCell className="py-2">
                                      <Badge variant={comp.status === "Available" ? "success" : comp.status === "Borrowed" ? "secondary" : "warning"} className="text-[10px] font-medium">
                                        {comp.status}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="py-2"><ConditionBadge condition={comp.condition} /></TableCell>
                                    <TableCell className="py-2 text-right">
                                      <div className="flex items-center justify-end gap-0.5">
                                        <Button variant="ghost" size="icon" className="h-7 w-7" title="View Details"
                                          onClick={() => setModal({ kind: "viewComp", comp })}>
                                          <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Borrow"
                                          onClick={() => setModal({ kind: "borrowComp", id: comp.id, name: comp.name })}>
                                          <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit"
                                          onClick={() => setModal({ kind: "editComp", comp, setId: item.id })}>
                                          <Edit className="h-3.5 w-3.5 text-muted-foreground" />
                                        </Button>
                                        <ActionsMenu
                                          onLogIncident={() => setModal({ kind: "incidentComp", id: comp.id, name: comp.name, type: "incident" })}
                                          onRepair={() => setModal({ kind: "incidentComp", id: comp.id, name: comp.name, type: "repair" })}
                                        />
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* ── Modals ── */}

      {modal.kind === "addItem" && (
        <ItemFormModal
          initial={emptyItem()}
          title="Add Item"
          description="Register a new item in the general inventory."
          onSave={saveItem}
          onClose={closeModal}
        />
      )}
      {modal.kind === "editItem" && (
        <ItemFormModal
          initial={modal.item}
          title="Edit Item"
          description={`Editing record for ${modal.item.id}`}
          onSave={saveItem}
          onClose={closeModal}
        />
      )}
      {modal.kind === "viewItem" && (
        <ViewItemModal item={modal.item} onClose={closeModal} />
      )}
      {(modal.kind === "borrowItem" || modal.kind === "borrowSet" || modal.kind === "borrowComp") && (
        <BorrowModal itemName={modal.name} itemId={modal.id} onClose={closeModal} onBorrow={handleBorrow} />
      )}
      {(modal.kind === "incidentItem" || modal.kind === "incidentSet" || modal.kind === "incidentComp") && (
        <IncidentModal itemName={modal.name} itemId={modal.id} type={modal.type} onClose={closeModal} onSubmit={handleIncident} />
      )}

      {modal.kind === "addSet" && (
        <CoreSetFormModal
          initial={emptySet()}
          title="Add Core Set"
          description="Register a new core set and its electronic components."
          onSave={saveSet}
          onClose={closeModal}
        />
      )}
      {modal.kind === "editSet" && (
        <CoreSetFormModal
          initial={modal.item}
          title="Edit Core Set"
          description={`Editing record for ${modal.item.id}`}
          onSave={saveSet}
          onClose={closeModal}
        />
      )}
      {modal.kind === "viewSet" && (
        <ViewCoreSetModal item={modal.item} onClose={closeModal} />
      )}
      {modal.kind === "viewComp" && (
        <ViewComponentModal comp={modal.comp} onClose={closeModal} />
      )}
    </div>
  )
}
