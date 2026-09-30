import { useState, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Modal } from "@/components/ui/Modal"
import { Plus, Search, ArrowLeftRight, CheckCircle, Eye, Edit, AlertCircle } from "lucide-react"
import { api } from "@/lib/api"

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

// ─── Data ─────────────────────────────────────────────────────────────────────

const INITIAL_LOANS: Loan[] = [
  { id: "L-0901", item: "Advanced Student Kit V2", prop: "PROP-1042", borrower: "Dr. H. Wells", contact: "09171234567", qty: 2, purpose: "Classroom demonstration for STEM week", date: "2024-10-10", due: "2024-10-17", status: "Active", returnDate: "", condition: "Good", notes: "" },
  { id: "L-0902", item: "High Torque Servo", prop: "PROP-1045", borrower: "Lab 2 Team", contact: "09189876543", qty: 5, purpose: "Robotics competition practice", date: "2024-09-28", due: "2024-10-05", status: "Overdue", returnDate: "", condition: "Good", notes: "Team has not returned despite two follow-up messages." },
  { id: "L-0900", item: "VEX V5 Classroom Starter Kit", prop: "CS-0005", borrower: "Engineering Dept.", contact: "09201122334", qty: 1, purpose: "Faculty training session", date: "2024-09-15", due: "2024-09-22", status: "Returned", returnDate: "2024-09-21", condition: "Good", notes: "Returned on time. All components accounted for." },
  { id: "L-0899", item: "Arduino Advanced Kit", prop: "CS-0007", borrower: "Maria Santos", contact: "09175551234", qty: 1, purpose: "Research project", date: "2024-09-01", due: "2024-09-10", status: "Returned", returnDate: "2024-09-10", condition: "Good", notes: "" },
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
  initial, title, onSave, onClose
}: { initial: Loan; title: string; onSave: (l: Loan) => void; onClose: () => void }) {
  const [f, setF] = useState<Loan>(initial)
  const set = (k: keyof Loan) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <Modal isOpen onClose={onClose} title={title} description="Fill in borrowing transaction details.">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Loan ID"><input className={inputCls + " font-mono"} value={f.id} onChange={set("id")} placeholder="L-XXXX" /></Field>
          <Field label="Property No."><input className={inputCls + " font-mono"} value={f.prop} onChange={set("prop")} placeholder="PROP-XXXX or CS-XXXX" /></Field>
          <Field label="Item / Equipment"><input className={inputCls} value={f.item} onChange={set("item")} placeholder="Equipment name" /></Field>
          <Field label="Quantity"><input type="number" className={inputCls} value={f.qty} onChange={set("qty")} min={1} /></Field>
          <Field label="Borrower Name"><input className={inputCls} value={f.borrower} onChange={set("borrower")} placeholder="Full name" /></Field>
          <Field label="Contact No."><input className={inputCls} value={f.contact} onChange={set("contact")} placeholder="09XXXXXXXXX" /></Field>
          <Field label="Date Borrowed"><input type="date" className={inputCls} value={f.date} onChange={set("date")} /></Field>
          <Field label="Due Date"><input type="date" className={inputCls} value={f.due} onChange={set("due")} /></Field>
          <Field label="Status">
            <select className={selectCls} value={f.status} onChange={set("status") as any}>
              <option>Active</option>
              <option>Overdue</option>
              <option>Returned</option>
            </select>
          </Field>
          <Field label="Condition"><input className={inputCls} value={f.condition} onChange={set("condition")} placeholder="Good / With damage" /></Field>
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

function ProcessReturnModal({ loan, onClose, onConfirm }: { loan: Loan; onClose: () => void; onConfirm: (l: Loan) => void }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [condition, setCondition] = useState("Good")
  const [notes, setNotes] = useState("")
  return (
    <Modal isOpen onClose={onClose} title="Process Return" description={`Log return for ${loan.id}`}>
      <div className="space-y-4">
        <div className="bg-muted/60 rounded-lg px-4 py-3">
          <div className="text-xs text-muted-foreground">Item</div>
          <div className="font-medium">{loan.item}</div>
          <div className="text-xs text-muted-foreground font-mono mt-0.5">{loan.prop} · Borrower: {loan.borrower}</div>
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

function FollowUpModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Follow Up — Overdue Loan" description={`Send a follow-up notice for ${loan.id}`}>
      <div className="space-y-4">
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-medium text-red-800">Overdue by {Math.max(0, Math.ceil((new Date().getTime() - new Date(loan.due).getTime()) / 86400000))} days</div>
            <div className="text-xs text-red-700 mt-0.5">Due: {loan.due} · Borrower: {loan.borrower} · Contact: {loan.contact}</div>
          </div>
        </div>
        <Field label="Follow-up Message">
          <textarea className={inputCls + " resize-none"} rows={4}
            defaultValue={`Dear ${loan.borrower},\n\nThis is a follow-up regarding the ${loan.item} (${loan.prop}) borrowed on ${loan.date}, which was due on ${loan.due}. Please return it at your earliest convenience.\n\nThank you.`} />
        </Field>
        <Field label="Follow-up Method">
          <select className={selectCls}>
            <option>Personal Notice</option>
            <option>Email</option>
            <option>SMS / Text</option>
            <option>Phone Call</option>
          </select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={onClose} className="bg-amber-600 hover:bg-amber-700 text-white">
            <AlertCircle className="mr-2 h-4 w-4" />Log Follow-Up
          </Button>
        </div>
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

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Loans() {
  const [activeTab, setActiveTab] = useState("loans")
  const [loans, setLoans] = useState<Loan[]>([])
  const [modal, setModal] = useState<ModalState>({ kind: "none" })
  const close = () => setModal({ kind: "none" })

  const loadLoans = () => {
    api.get<Loan[]>('/loans').then(setLoans).catch(console.error)
  }

  useEffect(() => {
    loadLoans()
  }, [])

  const saveLoan = async (loan: Loan) => {
    try {
      const exists = loans.some(x => x.id === loan.id)
      if (exists) {
        await api.put(`/loans/${loan.id}`, loan)
      } else {
        await api.post('/loans', loan)
      }
      loadLoans()
    } catch (err) {
      console.error('Error saving loan:', err)
    }
    close()
  }

  const handleReturn = async (loan: Loan) => {
    try {
      await api.post(`/loans/${loan.id}/return`, {
        returnDate: loan.returnDate,
        condition: loan.condition,
        notes: loan.notes
      })
      loadLoans()
    } catch (err) {
      console.error('Error processing return:', err)
    }
    close()
  }

  const activeLoans = loans.filter(l => l.status !== "Returned")
  const returns = loans.filter(l => l.status === "Returned")
  const overdue = loans.filter(l => l.status === "Overdue")
  const dueToday = loans.filter(l => l.status === "Active" && l.due === new Date().toISOString().slice(0, 10))

  const displayLoans = activeTab === "loans" ? activeLoans : returns

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Borrowing & Returns</h1>
          <p className="text-muted-foreground">Manage borrowing workflows and track equipment returns.</p>
        </div>
        <Button onClick={() => setModal({ kind: "addLoan" })}><Plus className="mr-2 h-4 w-4" />Log Borrow</Button>
      </div>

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
          <button key={v} onClick={() => setActiveTab(v)}
            className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${activeTab === v ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
            {v === "loans" && overdue.length > 0 && (
              <span className="ml-2 inline-flex items-center justify-center h-5 min-w-5 rounded-full bg-red-100 text-red-700 text-xs font-bold px-1">{overdue.length}</span>
            )}
          </button>
        ))}
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search loan ID, item, borrower, property number..."
            className="w-full bg-muted border-transparent rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <select className="bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
          <option>All Statuses</option>
          <option>Active</option>
          <option>Overdue</option>
          <option>Returned</option>
        </select>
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
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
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
                <TableCell><LoanStatusBadge status={loan.status} /></TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    <Button variant="ghost" size="icon" title="View Details" onClick={() => setModal({ kind: "viewLoan", loan })}>
                      <Eye className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" onClick={() => setModal({ kind: "editLoan", loan })}>
                      <Edit className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    {loan.status === "Active" && (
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
          initial={{ id: "", item: "", prop: "", borrower: "", contact: "", qty: 1, purpose: "", date: new Date().toISOString().slice(0, 10), due: "", status: "Active", returnDate: "", condition: "Good", notes: "" }}
          title="Log Borrow" onSave={saveLoan} onClose={close}
        />
      )}
      {modal.kind === "viewLoan" && <ViewLoanModal loan={modal.loan} onClose={close} />}
      {modal.kind === "editLoan" && <LoanFormModal initial={modal.loan} title="Edit Loan Record" onSave={saveLoan} onClose={close} />}
      {modal.kind === "processReturn" && <ProcessReturnModal loan={modal.loan} onClose={close} onConfirm={handleReturn} />}
      {modal.kind === "followUp" && <FollowUpModal loan={modal.loan} onClose={close} />}
    </div>
  )
}
