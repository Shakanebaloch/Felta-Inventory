import * as React from "react"
import { useNavigate, useParams } from "react-router"
import { ArrowLeft, Plus, Eye, Pencil, HandCoins, TriangleAlert, Trash2, Loader2, Filter } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Card, CardContent } from "@/components/ui/Card"
import { Modal } from "@/components/ui/Modal"
import ErrorBanner from "@/components/ui/ErrorBanner"
import SetPdfModal from "@/components/SetPdfModal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Badge } from "@/components/ui/Badge"
import SearchInput, { filterSelectCls } from "@/components/ui/SearchInput"
import { api, type SetDetail as SetDetailData } from "@/lib/api"
import { localDate } from "@/lib/utils"

type ModalKind = "add" | "view" | "edit" | "borrow" | "incident" | "delete" | null

const fieldCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const labelCls = "block text-sm font-medium mb-1"

// One spacing scale keeps headings, headers, cells and groups evenly spaced in Full Details.
const componentSpacing = "px-3 py-2"
const componentSectionCls = "space-y-4 rounded-md border p-3"
const componentHeadingCls = `sticky top-0 z-10 flex items-center justify-between bg-muted ${componentSpacing} text-xs font-semibold uppercase tracking-wide`
const componentRowCls = "h-10 border-t"
// Shared widths keep every category table in Full Details aligned column-for-column.
const componentHeadCls = {
  id: `w-32 ${componentSpacing} text-left whitespace-nowrap`,
  name: `min-w-0 ${componentSpacing} text-left`,
  quantity: `w-20 ${componentSpacing} text-right whitespace-nowrap tabular-nums`,
  status: `w-28 ${componentSpacing} text-left whitespace-nowrap`,
}
const componentCellCls = {
  id: `w-32 ${componentSpacing} align-middle font-mono text-xs whitespace-nowrap`,
  name: `min-w-0 ${componentSpacing} align-middle`,
  quantity: `w-20 ${componentSpacing} align-middle text-right whitespace-nowrap tabular-nums`,
  status: `w-28 ${componentSpacing} align-middle whitespace-nowrap`,
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : typeof err === "string" ? err : "Something went wrong."

const today = () => new Date().toISOString().slice(0, 10)

const completionLabel = (value?: string) => value === "Complete" ? "Completed" : "Incomplete"

// Display order shared by the Add Coreset list and Full Details; anything else goes last.
const CATEGORY_ORDER = ["Motor", "Sensor", "Robotics Kit", "Controller Hub", "Battery", "Controller", "Accessory"]

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true })

const categoryOf = (item: any) => String(item?.category || "").trim() || "Uncategorized"

/** Component quantities are stored as a trailing "×N" in the name (e.g. "Beta motor ×3"). */
function componentQuantity(name: string) {
  const match = String(name || "").trim().match(/^(.*?)\s+×\s*(\d+)\s*$/u)
  if (!match) return { name: String(name || ""), quantity: 1 }
  return { name: match[1].trim(), quantity: Math.max(1, Number(match[2]) || 1) }
}

const compareCategories = ([a]: [string, unknown], [b]: [string, unknown]) => {
  const rank = (category: string) => {
    const index = CATEGORY_ORDER.indexOf(category)
    return index === -1 ? CATEGORY_ORDER.length : index
  }
  return rank(a) - rank(b) || collator.compare(a, b)
}

function groupComponentsByCategory(components: any[]) {
  const groups = new Map<string, any[]>()
  for (const component of components || []) {
    const category = categoryOf(component)
    groups.set(category, [...(groups.get(category) || []), component])
  }

  return [...groups.entries()]
    .sort(compareCategories)
    .map(([category, items]) => ({
      category,
      items: [...items].sort(
        (a, b) => collator.compare(String(a.name || ""), String(b.name || "")) || collator.compare(String(a.id || ""), String(b.id || ""))
      ),
    }))
}

function groupPartsByCategory(parts: any[]) {
  const groups = new Map<string, { part: any; index: number }[]>()
  for (const [index, part] of (parts || []).entries()) {
    const category = categoryOf(part)
    groups.set(category, [...(groups.get(category) || []), { part, index }])
  }

  return [...groups.entries()]
    .sort(compareCategories)
    .map(([category, items]) => ({
      category,
      items: [...items].sort(
        (a, b) => collator.compare(String(a.part.name || ""), String(b.part.name || "")) || a.index - b.index
      ),
    }))
}

export default function SetDetailPage() {
  const { setId = "" } = useParams()
  const navigate = useNavigate()
  const [data, setData] = React.useState<SetDetailData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [modal, setModal] = React.useState<ModalKind>(null)
  const [viewingPdf, setViewingPdf] = React.useState(false)
  const [selected, setSelected] = React.useState<any>(null)
  const [busy, setBusy] = React.useState(false)
  const [addingPart, setAddingPart] = React.useState<number | null>(null)
  const [coresetSearch, setCoresetSearch] = React.useState("")
  const [completionFilter, setCompletionFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")

  // Add-coreset form
  const [label, setLabel] = React.useState("")
  const [location, setLocation] = React.useState("")
  const [person, setPerson] = React.useState("")
  const [acquired, setAcquired] = React.useState(today())
  const [partQty, setPartQty] = React.useState<Record<number, number>>({})

  // Action forms
  const [borrower, setBorrower] = React.useState("")
  const [contact, setContact] = React.useState("")
  const [purpose, setPurpose] = React.useState("")
  const [borrowDate, setBorrowDate] = React.useState(localDate())
  const [dueDate, setDueDate] = React.useState("")
  const [condition, setCondition] = React.useState("Defective")
  const [incidentType, setIncidentType] = React.useState("Physical Damage")
  const [reportedBy, setReportedBy] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [editComponents, setEditComponents] = React.useState<any[]>([])

  const load = React.useCallback(({ silent = false }: { silent?: boolean } = {}) => {
    if (!silent) setLoading(true)
    api.getSet(setId)
      .then(setData)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => { if (!silent) setLoading(false) })
  }, [setId])

  React.useEffect(() => { load() }, [load])

  const openModal = (kind: ModalKind, coreset: any = null) => {
    setSelected(coreset)
    setError(null)
    if (kind === "add") {
      setLabel(`${data?.set.name || "Coreset"} ${(data?.coresets.length || 0) + 1}`)
      setLocation("")
      setPerson("")
      setPartQty(Object.fromEntries((data?.parts || []).map((p, i) => [i, Math.max(1, Number(p.quantity) || 1)])))
    }
    if (kind === "edit" && coreset) {
      setLabel(coreset.desc || "")
      setLocation(coreset.loc || "")
      setPerson(coreset.personAccountable || "")
      setNotes(coreset.notes || "")
      const norm = (name: string) => String(name || "").trim().replace(/\s+×\s*\d+\s*$/u, "").trim().toLowerCase()
      const existing = (coreset.components || []).map((c: any) => {
        const display = componentQuantity(c.name || "")
        return {
          id: c.id,
          name: display.name,
          quantity: display.quantity,
          category: c.category || "Accessory",
          serial: c.serial ?? c.serial_number ?? "",
          condition: c.condition || "Serviceable",
          status: c.status || "Available",
          notes: c.notes || "",
          _key: norm(display.name || c.name || ""),
        }
      })
      const used = new Set<number>()
      const rows: any[] = []
      for (const p of (data?.parts || []).filter((part: any) => part.included !== false)) {
        const key = norm(p.name)
        const idx = existing.findIndex((c: any, i: number) => !used.has(i) && c._key === key)
        if (idx >= 0) {
          used.add(idx)
          const c = existing[idx]
          rows.push({ id: c.id, name: c.name || p.name, quantity: c.quantity, category: c.category || p.category || "Accessory", serial: c.serial || p.serialNumber || p.serial_number || "", condition: c.condition, status: c.status, notes: c.notes, partId: p.id })
        } else {
          rows.push({ id: undefined, name: p.name, quantity: 0, category: p.category || "Accessory", serial: p.serialNumber || p.serial_number || "", condition: "Serviceable", status: "Available", notes: "", partId: p.id })
        }
      }
      existing.forEach((c: any, i: number) => {
        if (!used.has(i)) rows.push({ id: c.id, name: c.name, quantity: c.quantity, category: c.category, serial: c.serial, condition: c.condition, status: c.status, notes: c.notes })
      })
      setEditComponents(rows)
    }
    if (kind === "borrow") {
      setBorrower(""); setContact(""); setPurpose(""); setBorrowDate(localDate()); setDueDate("")
    }
    if (kind === "incident") {
      setCondition("Defective"); setIncidentType("Physical Damage"); setReportedBy(""); setNotes("")
    }
    setModal(kind)
  }

  const submit = async () => {
    if (!modal) return
    if (modal === "borrow") {
      if (!borrowDate) { setError("Date borrowed is required."); return }
      if (borrowDate > localDate()) { setError("Date borrowed cannot be a future date."); return }
      if (dueDate && dueDate < borrowDate) { setError("Due date cannot be earlier than Date borrowed."); return }
    }
    setBusy(true)
    setError(null)
    try {
      if (modal === "add") {
        const components = (data?.parts || [])
          .flatMap((p, i) => {
            const max = Math.max(1, Number(p.quantity) || 1)
            const qty = Math.min(max, Math.max(0, Math.floor(Number(partQty[i] ?? max))))
            return qty > 0 ? [{ name: `${p.name}${qty > 1 ? ` ×${qty}` : ""}`, category: p.category, serialNumber: p.serialNumber }] : []
          })
        await api.addSetCoreset(setId, {
          description: label.trim(), location: location.trim(),
          personAccountable: person.trim(), acquisitionDate: acquired,
          notes: "", components,
        })
      } else if (modal === "edit" && selected) {
        const components = editComponents
          .map((c) => {
            const qty = Math.max(0, Math.floor(Number(c.quantity) || 0))
            const baseName = String(c.name || "").trim()
            return {
              id: c.id,
              name: qty > 1 ? `${baseName} ×${qty}` : baseName,
              category: c.category || "Accessory",
              serial: String(c.serial || "").trim(),
              condition: c.condition || "Serviceable",
              status: c.status || "Available",
              notes: String(c.notes || "").trim(),
              _qty: qty,
            }
          })
          .filter((c) => c.name && c._qty > 0)
          .map(({ _qty, ...c }) => c)
        await api.put(`/sets/${encodeURIComponent(setId)}/coresets/${encodeURIComponent(selected.id)}`,
          { description: label.trim(), location: location.trim(), status: selected.status, personAccountable: person.trim(), notes, components })
      } else if (modal === "borrow" && selected) {
        if (!/^\d{11}$/.test(contact.trim())) { setError("Contact number must be exactly 11 digits"); return }
        await api.post("/loans", {
          property_number: selected.id,
          item_type: "core_set",
          item_name: selected.desc || selected.id,
          borrower_name: borrower.trim(),
          borrower_contact: contact.trim(),
          quantity: 1,
          purpose: purpose.trim(),
          borrow_date: borrowDate,
          due_date: dueDate || undefined,
        })
      } else if (modal === "incident" && selected) {
        await api.post("/incidents", {
          property_number: selected.id,
          equipment_description: selected.desc || selected.id,
          category: "Robotics Kit",
          quantity: 1,
          condition,
          incident_type: incidentType,
          location: selected.loc || "",
          reported_by_name: reportedBy.trim(),
          notes,
        })
      } else if (modal === "delete" && selected) {
        await api.delete(`/sets/${encodeURIComponent(setId)}/coresets/${encodeURIComponent(selected.id)}`)
      }
      setModal(null)
      load({ silent: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const addMissingPart = async (partId: number) => {
    if (!selected) return
    setAddingPart(partId)
    setError(null)
    try {
      const result = await api.addCoresetComponent(setId, selected.id, partId)
      setSelected(result.coreset)
      load({ silent: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setAddingPart(null)
    }
  }

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
  if (!data) return <ErrorBanner message={error || "Set not found"} />

  const { set, parts, coresets } = data
  const totalKits = coresets.length
  const completedKits = coresets.filter((cs) => cs.completionStatus === "Complete").length
  const incompleteKits = totalKits - completedKits
  const q = coresetSearch.trim().toLowerCase()
  const displayCoresets = coresets.filter((cs) => {
    const matchesSearch = !q || [cs.id, cs.desc, cs.loc, cs.status, completionLabel(cs.completionStatus)].some((v) => String(v || "").toLowerCase().includes(q))
    const matchesCompletion = completionFilter === "all" || (completionFilter === "complete" ? cs.completionStatus === "Complete" : cs.completionStatus !== "Complete")
    const matchesStatus = statusFilter === "all" || cs.status === statusFilter
    return matchesSearch && matchesCompletion && matchesStatus
  })
  const filtersActive = Boolean(q || completionFilter !== "all" || statusFilter !== "all")
  const clearFilters = () => { setCoresetSearch(""); setCompletionFilter("all"); setStatusFilter("all") }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Button variant="ghost" size="sm" className="mb-2 -ml-2" onClick={() => navigate("/inventory")}>
            <ArrowLeft className="mr-1 h-4 w-4" />All sets
          </Button>
          <h1 className="text-2xl font-bold tracking-tight">{set.name}</h1>
          <p className="text-muted-foreground">
            {set.brand}{set.sourceFileName ? ` · ${set.sourceFileName}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {set.sourceFileName && (
            <Button variant="outline" onClick={() => setViewingPdf(true)}>
              <Eye className="mr-2 h-4 w-4" />View PDF
            </Button>
          )}
          <Button onClick={() => openModal("add")}><Plus className="mr-2 h-4 w-4" />Add Coreset</Button>
        </div>
      </div>

      {!modal && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Total Kits</p>
            <p className="text-3xl font-bold">{totalKits}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Completed Kits</p>
            <p className="text-3xl font-bold text-emerald-600">{completedKits}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Incomplete Kits</p>
            <p className="text-3xl font-bold text-amber-600">{incompleteKits}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <SearchInput value={coresetSearch} onChange={setCoresetSearch} placeholder="Search by property no., label, location..." />
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter by completion" className={filterSelectCls} value={completionFilter} onChange={(e) => setCompletionFilter(e.target.value)}>
            <option value="all">All Completion</option>
            <option value="complete">Completed</option>
            <option value="incomplete">Incomplete</option>
          </select>
          <select aria-label="Filter by status" className={filterSelectCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="Available">Available</option>
            <option value="Borrowed">Borrowed</option>
          </select>
          <Button variant="outline" size="sm" onClick={clearFilters} disabled={!filtersActive} title="Clear search and filters">
            <Filter className="mr-1.5 h-4 w-4" />Clear
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Coresets for this set</h2>
          <span className="text-sm text-muted-foreground">{displayCoresets.length} of {coresets.length} shown</span>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Property No.</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Completion</TableHead>
                <TableHead>Components</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayCoresets.length === 0 && (
                <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {coresets.length === 0
                    ? <>No coresets yet. Click <strong>Add Coreset</strong> to create one from the parts list.</>
                    : "No coresets match your search or filters."}
                </TableCell></TableRow>
              )}
              {displayCoresets.map((cs) => (
                <TableRow key={cs.id}>
                  <TableCell className="font-mono text-xs">{cs.id}</TableCell>
                  <TableCell className="font-medium">{cs.desc}</TableCell>
                  <TableCell>{cs.loc || "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Badge variant={cs.status === "Borrowed" ? "destructive" : "secondary"}>{cs.status}</Badge>
                      {cs.hasUnresolvedIncident && <Badge variant="warning">Incident</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={cs.completionStatus === "Complete" ? "success" : "warning"}>
                      {completionLabel(cs.completionStatus)}
                    </Badge>
                  </TableCell>
                  <TableCell>{cs.components.length}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openModal("view", cs)} title="View Full Details">
                        <Eye className="h-4 w-4" /><span className="ml-1 hidden xl:inline">View Full Details</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openModal("edit", cs)} title="Edit"><Pencil className="h-4 w-4" /></Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openModal("borrow", cs)}
                        title={cs.status === "Borrowed" ? "Already borrowed" : cs.hasUnresolvedIncident ? "Has unresolved incident" : "Borrow"}
                        disabled={cs.status === "Borrowed" || Boolean(cs.hasUnresolvedIncident)}
                      >
                        <HandCoins className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openModal("incident", cs)} title="Report Incident"><TriangleAlert className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" className="text-red-600" onClick={() => openModal("delete", cs)} title="Delete"><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Add coreset */}
      <Modal isOpen={modal === "add"} onClose={() => setModal(null)} title="Add Coreset"
        description="Fields are taken from the uploaded PDF parts list." className="max-w-3xl">
        <div className="space-y-4">
          <ErrorBanner message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls}>Coreset label</label><input className={fieldCls} value={label} onChange={(e) => setLabel(e.target.value)} /></div>
            <div><label className={labelCls}>Location</label><input className={fieldCls} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. STEM Room cabinet 2" /></div>
            <div><label className={labelCls}>Accountable person</label><input className={fieldCls} value={person} onChange={(e) => setPerson(e.target.value)} /></div>
            <div><label className={labelCls}>Acquisition date</label><input type="date" className={fieldCls} value={acquired} onChange={(e) => setAcquired(e.target.value)} /></div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Include components</p>
            <div className="max-h-64 space-y-2 overflow-auto rounded-md border p-3">
              {groupPartsByCategory(parts).map(({ category, items }) => (
                <div key={category} data-testid="add-coreset-component-group" data-category={category}>
                  <div data-testid="add-coreset-category-heading"
                    className="sticky top-0 z-10 flex items-center justify-between bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide">
                    <span>{category}</span>
                    <span className="text-muted-foreground">{items.length}</span>
                  </div>
                  <div className="space-y-1 px-2 py-1">
                    {items.map(({ part, index }) => {
                      const max = Math.max(1, Number(part.quantity) || 1)
                      const qty = Math.min(max, Math.max(0, Math.floor(Number(partQty[index] ?? max))))
                      return (
                        <div key={part.id} data-testid="add-coreset-part" className="flex items-center gap-2 text-sm">
                          <span className="flex-1">{part.name}</span>
                          <input
                            type="number"
                            min={0}
                            max={max}
                            value={qty}
                            aria-label={`Quantity for ${part.name}`}
                            className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            onChange={(e) => {
                              const next = e.target.value === "" ? 0 : Math.floor(Number(e.target.value))
                              setPartQty((s) => ({ ...s, [index]: Math.min(max, Math.max(0, Number.isFinite(next) ? next : 0)) }))
                            }}
                          />
                          <span className="w-16 text-muted-foreground">of ×{max}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={submit} disabled={busy}>{busy ? "Saving..." : "Add Coreset"}</Button>
          </div>
        </div>
      </Modal>

      {/* View details */}
      <Modal isOpen={modal === "view"} onClose={() => setModal(null)} title="Coreset Full Details"
        description={selected?.id} className="h-[90vh] max-w-6xl">
        {selected && (
          <div data-testid="coreset-details-content" className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <Detail label="Label" value={selected.desc} />
              <Detail label="Location" value={selected.loc} />
              <Detail label="Status" value={selected.status} />
              <Detail label="Completion" value={completionLabel(selected.completionStatus)} />
              <Detail label="Accountable" value={selected.personAccountable} />
              <Detail label="Acquired" value={selected.acquisitionDate} />
            </div>
            <h3 className="font-medium">Components</h3>
            {Boolean(selected.missingParts?.length) && (
              <div data-testid="coreset-missing-parts"
                className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                <div className="flex items-center gap-2 font-medium">
                  <TriangleAlert className="h-4 w-4" />
                  Missing pieces from this set
                </div>
                <ul className="space-y-2">
                  {selected.missingParts.map((part: any) => (
                    <li key={part.partId} data-testid="missing-part"
                      className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-medium">{part.name}</span>
                        <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs dark:bg-amber-900/60">{part.missing} missing</span>
                        <span className="ml-2 text-xs opacity-75">{part.category}</span>
                      </span>
                      <Button size="sm" variant="outline"
                        className="border-amber-400 text-amber-900 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900"
                        disabled={addingPart !== null}
                        onClick={() => addMissingPart(part.partId)}>
                        {addingPart === part.partId ? "Adding..." : "Done"}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {selected.components?.length ? (
              <div data-testid="coreset-components" className={componentSectionCls}>
                {groupComponentsByCategory(selected.components).map(({ category, items }) => (
                  <div key={category} data-testid="component-group" data-category={category}>
                    <div data-testid="component-category-heading" className={componentHeadingCls}>
                      <span>{category}</span>
                      <span className="text-muted-foreground">{items.length}</span>
                    </div>
                    <table className="w-full table-fixed text-sm">
                      <colgroup>
                        <col className={componentHeadCls.id} />
                        <col className={componentHeadCls.name} />
                        <col className={componentHeadCls.quantity} />
                        <col className={componentHeadCls.status} />
                      </colgroup>
                      <thead className="text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className={componentHeadCls.id}>ID</th>
                          <th className={componentHeadCls.name}>Name</th>
                          <th className={componentHeadCls.quantity}>Quantity</th>
                          <th className={componentHeadCls.status}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((c: any) => {
                          const display = componentQuantity(c.name)
                          return (
                            <tr key={c.id} className={componentRowCls}>
                              <td className={componentCellCls.id}>{c.id}</td>
                              <td className={componentCellCls.name} title={c.name}>
                                <span className="block truncate">{display.name}</span>
                              </td>
                              <td className={componentCellCls.quantity}>{display.quantity}</td>
                              <td className={componentCellCls.status}>{c.status}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No components recorded for this coreset.</p>
            )}
          </div>
        )}
      </Modal>

      {/* Edit */}
      <Modal isOpen={modal === "edit"} onClose={() => setModal(null)} title="Edit Coreset" description={selected?.id} className="max-w-5xl">
        <div className="space-y-4">
          <ErrorBanner message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls}>Label</label><input className={fieldCls} value={label} onChange={(e) => setLabel(e.target.value)} /></div>
            <div><label className={labelCls}>Location</label><input className={fieldCls} value={location} onChange={(e) => setLocation(e.target.value)} /></div>
            <div><label className={labelCls}>Accountable person</label><input className={fieldCls} value={person} onChange={(e) => setPerson(e.target.value)} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>Notes</label><textarea className={fieldCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className={labelCls}>Components</label>
              <Button variant="outline" size="sm" onClick={() => setEditComponents((prev) => [...prev, { id: undefined, name: "", quantity: 1, category: "Accessory", serial: "", condition: "Serviceable", status: "Available", notes: "" }])}>
                <Plus className="mr-1 h-4 w-4" />Add component
              </Button>
            </div>
            <div className="max-h-[45vh] overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 text-left">Name</th>
                    <th className="px-2 py-2 text-left">Category</th>
                    <th className="px-2 py-2 text-left">Qty</th>
                    <th className="px-2 py-2 text-left">Serial</th>
                    <th className="px-2 py-2 text-left">Condition</th>
                    <th className="px-2 py-2 text-left">Status</th>
                    <th className="px-2 py-2 text-left">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {editComponents.map((c, i) => (
                    <tr key={c.id || `new-${i}`} className={`border-t align-top ${Number(c.quantity) === 0 ? "opacity-60" : ""}`}>
                      <td className="px-2 py-2"><input className={fieldCls} value={c.name} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))} /></td>
                      <td className="px-2 py-2">
                        <select className={fieldCls} value={c.category} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, category: e.target.value } : x))}>
                          {CATEGORY_ORDER.concat([c.category, "Uncategorized"]).filter((v, idx, arr) => v && arr.indexOf(v) === idx).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-2 w-24"><input type="number" min={0} className={fieldCls} value={c.quantity} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : x))} /></td>
                      <td className="px-2 py-2"><input className={fieldCls} value={c.serial} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, serial: e.target.value } : x))} /></td>
                      <td className="px-2 py-2">
                        <select className={fieldCls} value={c.condition} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, condition: e.target.value } : x))}>
                          <option>Serviceable</option><option>Under Repair</option><option>Defective</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <select className={fieldCls} value={c.status} onChange={(e) => setEditComponents((prev) => prev.map((x, idx) => idx === i ? { ...x, status: e.target.value } : x))}>
                          <option>Available</option><option>In Repair</option><option>Borrowed</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600"
                          onClick={() => setEditComponents((prev) => prev.map((x, idx) => {
                            if (idx !== i) return x
                            if (x.partId) return { ...x, quantity: 0 }
                            return null
                          }).filter(Boolean) as any[])}
                        >
                          {c.partId ? "Missing" : "Remove"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {editComponents.length === 0 && (
                    <tr><td colSpan={7} className="px-2 py-6 text-center text-muted-foreground">No components. Add one to include it in this coreset.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={submit} disabled={busy}>Save changes</Button>
          </div>
        </div>
      </Modal>

      {/* Borrow */}
      <Modal isOpen={modal === "borrow"} onClose={() => setModal(null)} title="Borrow Coreset" description={selected?.desc}>
        <div className="space-y-3">
          <ErrorBanner message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls}>Borrower name</label><input className={fieldCls} value={borrower} onChange={(e) => setBorrower(e.target.value)} /></div>
            <div><label className={labelCls}>Contact number</label><input className={fieldCls} value={contact} onChange={(e) => setContact(e.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" maxLength={11} placeholder="09XXXXXXXXX" /></div>
          </div>
          <div><label className={labelCls}>Purpose</label><input className={fieldCls} value={purpose} onChange={(e) => setPurpose(e.target.value)} /></div>
          <div><label className={labelCls}>Date borrowed</label><input type="date" className={fieldCls} value={borrowDate} onChange={(e) => setBorrowDate(e.target.value)} /></div>
          <div><label className={labelCls}>Due date</label><input type="date" className={fieldCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={submit} disabled={busy}>Borrow coreset</Button>
          </div>
        </div>
      </Modal>

      {/* Incident */}
      <Modal isOpen={modal === "incident"} onClose={() => setModal(null)} title="Report Incident" description={selected?.desc}>
        <div className="space-y-3">
          <ErrorBanner message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls}>Condition</label>
              <select className={fieldCls} value={condition} onChange={(e) => setCondition(e.target.value)}>
                <option>Broken</option><option>Defective</option><option>Under Repair</option><option>Lost</option>
              </select>
            </div>
            <div><label className={labelCls}>Incident type</label>
              <select className={fieldCls} value={incidentType} onChange={(e) => setIncidentType(e.target.value)}>
                <option>Physical Damage</option><option>Water Damage</option><option>Power Failure</option>
                <option>Mechanical Failure</option><option>Loss / Missing</option><option>Other</option>
              </select>
            </div>
          </div>
          <div><label className={labelCls}>Reported by</label><input className={fieldCls} value={reportedBy} onChange={(e) => setReportedBy(e.target.value)} /></div>
          <div><label className={labelCls}>Notes</label><textarea className={fieldCls} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={submit} disabled={busy}>Report incident</Button>
          </div>
        </div>
      </Modal>

      {/* Delete */}
      <Modal isOpen={modal === "delete"} onClose={() => setModal(null)} title="Delete Coreset" description={selected?.id}>
        <div className="space-y-3">
          <ErrorBanner message={error} />
          <p className="text-sm text-muted-foreground">
            This removes the coreset and its components. Coresets with active loans or unresolved incidents cannot be deleted.
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-6">
          <Button variant="outline" onClick={() => setModal(null)}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>Delete coreset</Button>
        </div>
      </Modal>

      {viewingPdf && (
        <SetPdfModal setId={set.id} fileName={set.sourceFileName} onClose={() => setViewingPdf(false)} />
      )}
    </div>
  )
}

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{value || "—"}</p>
    </div>
  )
}
