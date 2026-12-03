import { useState, useEffect } from "react"
import { useSearchParams } from "react-router"
import { Card, CardContent } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import ConfirmDialog from "@/components/ui/ConfirmDialog"
import { Plus, Download, Filter, ArrowLeftRight, CheckCircle, Eye, Edit, AlertCircle, Trash2 } from "lucide-react"
import { api } from "@/lib/api"
import { daysBetween, downloadCsv, errorMessage, formatDateTime, localDate, matchesSearch } from "@/lib/utils"
import ErrorBanner from "@/components/ui/ErrorBanner"
import SearchInput, { filterSelectCls } from "@/components/ui/SearchInput"
import EmptyRow from "@/components/ui/EmptyRow"

// ─── Types ────────────────────────────────────────────────────────────────────

interface Loan {
  id: string
  item: string
  prop: string
  borrower: string
  contact: string
  qty: number
  purpose: string
  date: string
  due: string
  status: "Active" | "Overdue" | "Returned"
  returnDate: string
  condition: string
  notes: string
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

function LoanStatusBadge({ status }: { status: string }) {
  if (status === "Active") return <Badge variant="success">Active</Badge>
  if (status === "Overdue") return <Badge variant="destructive">Overdue</Badge>
  return <Badge variant="secondary">Returned</Badge>
}

// ─── Modals ───────────────────────────────────────────────────────────────────

function ViewLoanModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Loan Details" description={`Record for ${loan.id}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <LF label="Loan ID" value={<span className="font-mono">{loan.id}</span>} />
          <LF label="Status" value={<LoanStatusBadge status={loan.status} />} />
          <LF label="Item" value={loan.item} />
          <LF label="Property No." value={<span className="font-mono">{loan.prop}</span>} />
          <LF label="Borrower" value={loan.borrower} />
          <LF label="Contact" value={loan.contact} />
          <LF label="Quantity" value={loan.qty} />
          <LF label="Purpose" value={loan.purpose} />
          <LF label="Date Borrowed" value={loan.date} />
          <LF label="Due Date" value={loan.due} />
          {loan.returnDate && <LF label="Date Returned" value={loan.returnDate} />}
          {loan.returnDate && <LF label="Condition on Return" value={loan.condition} />}
        </div>
        {loan.notes && (
          <div className="border-t pt-4">
            <LF label="Notes" value={loan.notes} />
          </div>
        )}
      </div>
    </Modal>
  )
}

function LoanFormModal({
  initial, title, onSave, onClose, error
}: { initial: Loan; title: string; onSave: (l: Loan) => void; onClose: () => void; error?: string | null }) {
  const [f, setF] = useState<Loan>(initial)
  const set = (k: keyof Loan) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  // The item and quantity of a loan are fixed once it is logged (stock was adjusted when it was)
  const editing = Boolean(initial.id)
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in borrowing transaction details.">
      <div className="space-y-4">
        <ErrorBanner message={error} />
        {editing && (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
            The item and quantity can't be changed after a loan is logged. To correct them, return this loan and log a new one.
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Loan ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="Auto-generated if left blank" disabled={editing} /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} placeholder="PROP-XXXX or CS-XXXX" disabled={editing} /></Field>
          <Field label="Item / Equipment"><input className={inputCls} value={editing ? f.item : ""} placeholder="Filled in from the property number" disabled /></Field>
          <Field label="Quantity"><input type="number" className={inputCls} value={f.qty} onChange={set("qty")} min={1} disabled={editing} /></Field>
          <Field label="Borrower Name"><input className={inputCls} value={f.borrower} onChange={set("borrower")} placeholder="Full name" /></Field>
          <Field label="Contact No."><input className={inputCls} value={f.contact} onChange={(e) => set("contact")({ target: { value: e.target.value.replace(/\D/g, "").slice(0, 11) } })} inputMode="numeric" maxLength={11} placeholder="09XXXXXXXXX" /></Field>
          <Field label="Date Borrowed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Due Date"><input type="date" className={inputCls} value={f.due} onChange={set("due")} /></Field>
          <div className="col-span-2">
            <Field label="Purpose">
              <textarea className={inputCls + " resize-none"} rows={2} value={f.purpose} onChange={set("purpose")} placeholder="Reason for borrowing..." />
            </Field>
          </div>
          <div className="col-span-2">
            <Field label="Notes">
              <textarea className={inputCls + " resize-none"} rows={2} value={f.notes} onChange={set("notes")} placeholder="Additional notes..." />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(f)}><ArrowLeftRight className="mr-2 h-4 w-4" />Save Record</Button>
        </div>
      </div>
    </Modal>
  )
}

function ProcessReturnModal({ loan, onClose, onConfirm, error }: { loan: Loan; onClose: () => void; onConfirm: (l: Loan) => void; error?: string | null }) {
  const [date, setDate] = useState(localDate())
  const [condition, setCondition] = useState("Good")
  const [notes, setNotes] = useState("")
  return (
    <Modal isOpen onClose={onClose} title="Process Return" description={`Log return for ${loan.id}`}>
      <div className="space-y-4">
        <ErrorBanner message={error} />
        <div className="bg-muted/60 rounded-lg px-4 py-3">
          <div className="text-xs text-muted-foreground">Item</div>
          <div className="font-medium">{loan.item}</div>
            <div className="text-xs text-muted-foreground font-mono mt-0.5">{loan.prop} · Borrower: {loan.borrower} · Borrowed: {loan.date || "—"}</div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Return Date"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="Condition on Return">
            <select className={selectCls} value={condition} onChange={e => setCondition(e.target.value)}>
              <option>Good</option>
              <option>Minor Damage</option>
              <option>Damaged</option>
              <option>Incomplete</option>
            </select>
          </Field>
          <div className="col-span-2">
            <Field label="Notes">
              <textarea className={inputCls + " resize-none"} rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Inspection remarks..." />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onConfirm({ ...loan, status: "Returned", returnDate: date, condition, notes })} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            <CheckCircle className="mr-2 h-4 w-4" />Confirm Return
          </Button>
        </div>
      </div>
    </Modal>
  )
}

interface FollowUp {
  id: string
  follow_up_method: string
  message: string
  created_at: string
}

function FollowUpModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const [message, setMessage] = useState(
    `Dear ${loan.borrower},\n\nThis is a follow-up regarding the ${loan.item} (${loan.prop}) borrowed on ${loan.date}, which was due on ${loan.due}. Please return it at your earliest convenience.\n\nThank you.`
  )
  const [method, setMethod] = useState("Personal Notice")
  const [history, setHistory] = useState<FollowUp[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<FollowUp | null>(null)
  const daysLate = Math.max(0, daysBetween(loan.due, localDate()))

  const loadHistory = () =>
    api.get<FollowUp[]>(`/loans/${loan.id}/follow-ups`).then(setHistory).catch(err => setError(errorMessage(err)))

  useEffect(() => {
    loadHistory()
  }, [loan.id])

  const deleteFollowUp = async (followUp: FollowUp) => {
    await api.delete(`/loan-follow-ups/${followUp.id}`)
    await loadHistory()
  }

  const save = async () => {
    if (!message.trim()) {
      setError("Write a message before logging the follow-up.")
      return
    }
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await api.post("/loan-follow-ups", { loan_id: loan.id, follow_up_method: method, message: message.trim() })
      setSaved(true)
      await loadHistory()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Follow Up — Overdue Loan" description={`Record a follow-up for ${loan.id}`}>
      <div className="space-y-4">
        <ErrorBanner message={error} />
        {saved && (
          <div role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            Follow-up logged.
          </div>
        )}
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-medium text-red-800">Overdue by {daysLate} day{daysLate === 1 ? "" : "s"}</div>
            <div className="text-xs text-red-700 mt-0.5">Due: {loan.due} · Borrower: {loan.borrower} · Contact: {loan.contact}</div>
          </div>
        </div>
        <Field label="Follow-up Message">
          <textarea className={inputCls + " resize-none"} rows={4} value={message} onChange={e => { setMessage(e.target.value); setSaved(false) }} />
        </Field>
        <Field label="Follow-up Method">
          <select className={selectCls} value={method} onChange={e => setMethod(e.target.value)}>
            <option>Personal Notice</option>
            <option>Email</option>
            <option>SMS / Text</option>
            <option>Phone Call</option>
          </select>
        </Field>

        {history.length > 0 && (
          <div className="border-t pt-3">
            <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-2">Earlier follow-ups ({history.length})</div>
            <ul className="space-y-2 max-h-40 overflow-y-auto">
              {history.map(h => (
                <li key={h.id} className="rounded-md bg-muted/60 px-3 py-2 text-xs relative">
                  <button className="absolute top-1 right-1 text-red-600 hover:text-red-800" title="Delete follow-up" onClick={() => setConfirmDelete(h)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="font-medium">{h.follow_up_method} · <span className="text-muted-foreground font-normal">{formatDateTime(h.created_at)}</span></div>
                  <div className="text-muted-foreground whitespace-pre-wrap line-clamp-3">{h.message}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>{saved ? "Done" : "Cancel"}</Button>
          <Button onClick={save} disabled={busy} className="bg-amber-600 hover:bg-amber-700 text-white">
            <AlertCircle className="mr-2 h-4 w-4" />{busy ? "Saving..." : "Log Follow-Up"}
          </Button>
        </div>

        {confirmDelete && (
          <ConfirmDialog
            title="Delete this follow-up?"
            description={`${confirmDelete.follow_up_method} · ${formatDateTime(confirmDelete.created_at)}`}
            message="This follow-up will be removed. This cannot be undone."
            confirmLabel="Delete"
            busyLabel="Deleting..."
            onClose={() => setConfirmDelete(null)}
            onConfirm={() => deleteFollowUp(confirmDelete)}
          />
        )}
      </div>
    </Modal>
  )
}

// ─── Modal State ──────────────────────────────────────────────────────────────

type ModalState =
  | { kind: "none" }
  | { kind: "addLoan" }
  | { kind: "viewLoan"; loan: Loan }
  | { kind: "editLoan"; loan: Loan }
  | { kind: "processReturn"; loan: Loan }
  | { kind: "followUp"; loan: Loan }
  | { kind: "deleteLoan"; loan: Loan }

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Loans() {
  const [searchParams, setSearchParams] = useSearchParams()
  // The Returns tab is addressable (?tab=returns) so links and refreshes land on it.
  const activeTab = searchParams.get("tab") === "returns" ? "returns" : "loans"
  const [loans, setLoans] = useState<Loan[]>([])
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [modal, setModal] = useState<ModalState>({ kind: "none" })
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    setModal({ kind: "none" })
    setError(null)
  }

  const loadLoans = () => {
    api.get<Loan[]>('/loans').then(setLoans).catch((err) => setError(errorMessage(err)))
  }

  useEffect(() => {
    loadLoans()
  }, [])

  // Opening a different modal starts with a clean slate (a failed save keeps the same modal, and its error)
  useEffect(() => {
    if (modal.kind !== "none") setError(null)
  }, [modal])

  /** Run a save/return; close the modal only if the server accepted it, otherwise show why it didn't. */
  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action()
      close()
      loadLoans()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const saveLoan = (loan: Loan) => {
    if (!loan.date) return setError("Date Borrowed is required.")
    if (loan.date > localDate()) return setError("Date Borrowed cannot be a future date.")
    if (loan.due && loan.due < loan.date) return setError("Due Date cannot be earlier than Date Borrowed.")
    if (!/^\d{11}$/.test(loan.contact || "")) return setError("Contact number must be exactly 11 digits.")

    // Send only the short field names the form owns; the server prefers the
    // server-side canonical names in edits, so sending those too would shadow the edit.
    const payload = {
      id: loan.id || undefined,
      item: loan.item,
      prop: loan.prop,
      borrower: loan.borrower,
      contact: loan.contact,
      qty: Number(loan.qty),
      purpose: loan.purpose,
      date: loan.date,
      due: loan.due,
      status: loan.status,
      returnDate: loan.returnDate,
      condition: loan.condition,
      notes: loan.notes,
    }
    return attempt(() => loans.some(x => x.id === loan.id) ? api.put(`/loans/${loan.id}`, payload) : api.post('/loans', payload))
  }

  const handleReturn = (loan: Loan) =>
    attempt(() => api.post(`/loans/${loan.id}/return`, {
      returnDate: loan.returnDate,
      condition: loan.condition,
      notes: loan.notes
    }))

  const deleteLoan = (loan: Loan) => {
    setModal({ kind: "deleteLoan", loan })
  }

  const activeLoans = loans.filter(l => l.status !== "Returned")
  const returns = loans.filter(l => l.status === "Returned")
  const overdue = loans.filter(l => l.status === "Overdue")
  const dueToday = loans.filter(l => l.status === "Active" && l.due === localDate())

  const tabLoans = activeTab === "loans" ? activeLoans : returns
  const displayLoans = tabLoans.filter(l =>
    matchesSearch(search, l.id, l.item, l.prop, l.borrower, l.contact, l.purpose) &&
    (!statusFilter || l.status === statusFilter)
  )
  const filtersActive = Boolean(search || statusFilter)
  const clearFilters = () => {
    setSearch("")
    setStatusFilter("")
  }
  const switchTab = (tab: string) => {
    const next = new URLSearchParams(searchParams)
    if (tab === "returns") next.set("tab", "returns")
    else next.delete("tab")
    setSearchParams(next, { replace: true })
    setStatusFilter("") // the status choices differ between the two tabs
  }

  const exportCsv = () =>
    downloadCsv(`${activeTab === "loans" ? "active-loans" : "returns"}-${localDate()}.csv`, displayLoans.map(l => ({
      "Loan ID": l.id, Item: l.item, "Property No.": l.prop, Borrower: l.borrower, Contact: l.contact,
      Quantity: l.qty, Purpose: l.purpose, "Date Borrowed": l.date, "Due Date": l.due, Status: l.status,
      "Date Returned": l.returnDate, "Condition on Return": l.returnDate ? l.condition : "", Notes: l.notes,
    })))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Borrowing & Returns</h1>
          <p className="text-muted-foreground">Manage borrowing workflows and track equipment returns.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={displayLoans.length === 0}>
            <Download className="mr-2 h-4 w-4" />Export CSV
          </Button>
          <Button onClick={() => setModal({ kind: "addLoan" })}><Plus className="mr-2 h-4 w-4" />Log Borrow</Button>
        </div>
      </div>

      {modal.kind === "none" && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Items Borrowed</p>
            <p className="text-3xl font-bold">{activeLoans.length}</p>
          </CardContent>
        </Card>
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-6">
            <p className="text-sm font-medium text-red-800">Overdue</p>
            <p className="text-3xl font-bold text-red-900">{overdue.length}</p>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="p-6">
            <p className="text-sm font-medium text-amber-800">Due Today</p>
            <p className="text-3xl font-bold text-amber-900">{dueToday.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <p className="text-sm font-medium text-muted-foreground">Completed Returns</p>
            <p className="text-3xl font-bold">{returns.length}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex space-x-1 border-b">
          {[["loans", "Active Loans"], ["returns", "Returns"]].map(([v, l]) => (
            <button key={v} onClick={() => switchTab(v)}
              className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${activeTab === v ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
              {v === "loans" && overdue.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center h-5 min-w-5 rounded-full bg-red-100 text-red-700 text-xs font-bold px-1">{overdue.length}</span>
              )}
            </button>
          ))}
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search loan ID, item, borrower, contact, property number..." />
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "loans" && (
            <select aria-label="Filter by status" className={filterSelectCls} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option>Active</option>
              <option>Overdue</option>
            </select>
          )}
          <Button variant="outline" size="sm" onClick={clearFilters} disabled={!filtersActive} title="Clear search and filters">
            <Filter className="mr-1.5 h-4 w-4" />Clear
          </Button>
        </div>
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Loan ID</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Property No.</TableHead>
              <TableHead>Borrower</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Date Borrowed</TableHead>
              <TableHead>{activeTab === "returns" ? "Date Returned" : "Due Date"}</TableHead>
              {activeTab === "returns" && <TableHead>Condition on Return</TableHead>}
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayLoans.length === 0 && (
              <EmptyRow
                colSpan={activeTab === "returns" ? 10 : 9}
                filtered={tabLoans.length > 0}
                empty={activeTab === "loans" ? "Nothing is on loan right now. Click “Log Borrow” to record a borrowing." : "No returns have been recorded yet."}
              />
            )}
            {displayLoans.map(loan => (
              <TableRow key={loan.id} className={loan.status === "Overdue" ? "bg-red-50/50" : ""}>
                <TableCell className="font-mono text-xs font-medium">{loan.id}</TableCell>
                <TableCell className="font-medium">{loan.item}</TableCell>
                <TableCell className="font-mono text-xs">{loan.prop}</TableCell>
                <TableCell>{loan.borrower}</TableCell>
                <TableCell className="text-right">{loan.qty}</TableCell>
                <TableCell className="text-muted-foreground">{loan.date}</TableCell>
                <TableCell className={loan.status === "Overdue" ? "text-red-600 font-medium" : "text-muted-foreground"}>
                  {activeTab === "returns" ? loan.returnDate : loan.due}
                </TableCell>
                {activeTab === "returns" && <TableCell>{loan.condition || "Good"}</TableCell>}
                <TableCell><LoanStatusBadge status={loan.status} /></TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewLoan", loan })}>
                      <Eye className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => setModal({ kind: "editLoan", loan })}>
                      <Edit className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Delete" onClick={() => deleteLoan(loan)}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                    {loan.status !== "Returned" && (
                      <Button variant="outline" size="sm" onClick={() => setModal({ kind: "processReturn", loan })}>
                        <CheckCircle className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />Return
                      </Button>
                    )}
                    {loan.status === "Overdue" && (
                      <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" onClick={() => setModal({ kind: "followUp", loan })}>
                        <AlertCircle className="mr-1.5 h-3.5 w-3.5" />Follow Up
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {/* Modals */}
      {modal.kind === "addLoan" && (
        <LoanFormModal
          initial={{ id: "", item: "", prop: "", borrower: "", contact: "", qty: 1, purpose: "", date: localDate(), due: localDate(7), status: "Active", returnDate: "", condition: "Good", notes: "" }}
          title="Log Borrow" onSave={saveLoan} onClose={close} error={error}
        />
      )}
      {modal.kind === "viewLoan" && <ViewLoanModal loan={modal.loan} onClose={close} />}
      {modal.kind === "editLoan" && <LoanFormModal initial={modal.loan} title="Edit Loan Record" onSave={saveLoan} onClose={close} error={error} />}
      {modal.kind === "processReturn" && <ProcessReturnModal loan={modal.loan} onClose={close} onConfirm={handleReturn} error={error} />}
      {modal.kind === "followUp" && <FollowUpModal loan={modal.loan} onClose={close} />}
      {modal.kind === "deleteLoan" && (
        <ConfirmDialog
          title={`Delete loan ${modal.loan.id}?`}
          message={modal.loan.status === "Returned"
            ? "This returned loan record will be removed. This cannot be undone."
            : "This loan is still out. Deleting it will cancel the loan and restore stock. This cannot be undone."}
          confirmLabel="Delete"
          busyLabel="Deleting..."
          onClose={close}
          onConfirm={async () => {
            await api.delete(`/loans/${modal.loan.id}`)
            loadLoans()
          }}
        />
      )}
    </div>
  )
}
