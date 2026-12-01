import * as React from "react"
import { useNavigate } from "react-router"
import { Plus, FileText, Trash2, Eye, Pencil, ChevronRight, Loader2, AlertCircle, Package2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Card } from "@/components/ui/Card"
import { Modal } from "@/components/ui/Modal"
import ErrorBanner from "@/components/ui/ErrorBanner"
import AddSetModal from "@/components/AddSetModal"
import SetPdfModal from "@/components/SetPdfModal"
import EditSetPartsModal from "@/components/EditSetPartsModal"
import SetPartsEditor from "@/components/SetPartsEditor"
import { api, type ExtractedPart, type UploadedSet } from "@/lib/api"
import { extractPartsFromPdf, type ExtractionProgress } from "@/lib/pdfExtract"

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : typeof err === "string" ? err : "Something went wrong."

/** Inventory starts here: upload a complete-set PDF, review its parts, then open the set. */
export default function Inventory() {
  const navigate = useNavigate()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const [sets, setSets] = React.useState<UploadedSet[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState<UploadedSet | null>(null)
  const [viewingSet, setViewingSet] = React.useState<UploadedSet | null>(null)
  const [editingSet, setEditingSet] = React.useState<UploadedSet | null>(null)
  const [addingSet, setAddingSet] = React.useState(false)

  // Upload / extraction dialog state
  const [file, setFile] = React.useState<File | null>(null)
  const [progress, setProgress] = React.useState<ExtractionProgress | null>(null)
  const [parts, setParts] = React.useState<ExtractedPart[]>([])
  const [usedOcr, setUsedOcr] = React.useState(false)
  const [fromCache, setFromCache] = React.useState(false)
  const [brand, setBrand] = React.useState("")
  const [abort, setAbort] = React.useState<AbortController | null>(null)

  const load = React.useCallback(() => {
    setLoading(true)
    api.listSets()
      .then(setSets)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [])

  React.useEffect(() => { load() }, [load])

  const closeUpload = () => {
    abort?.abort()
    setAbort(null)
    setFile(null)
    setParts([])
    setProgress(null)
    setBrand("")
    setFromCache(false)
    setBusy(false)
    if (fileInput.current) fileInput.current.value = ""
  }

  const onChooseFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    if (!chosen) return
    setError(null)
    setFile(chosen)
    setBrand(chosen.name.replace(/\.pdf$/i, ""))
    setProgress({ phase: "reading", page: 0, pages: 0, percent: 0, detail: "Opening PDF..." })
    setParts([])
    setUsedOcr(false)
    setFromCache(false)
    const controller = new AbortController()
    setAbort(controller)
    try {
      const result = await extractPartsFromPdf(chosen, setProgress, controller.signal)
      setParts(result.parts)
      setUsedOcr(result.usedOcr)
      setFromCache(Boolean(result.fromCache))
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setError(errorMessage(err))
      closeUpload()
    } finally {
      setAbort(null)
    }
  }

  const saveSet = async () => {
    if (!file) return
    const cleaned = parts
      .filter((p) => p.included && p.name.trim())
      .map((p, i) => ({ ...p, name: p.name.trim(), sortOrder: i, quantity: Math.max(1, Number(p.quantity) || 1) }))
    setBusy(true)
    setError(null)
    try {
      const uploaded = await api.uploadSet(file, brand.trim())
      await api.saveSetParts(uploaded.set.id, cleaned)
      const id = uploaded.set.id
      closeUpload()
      load()
      navigate(`/inventory/${id}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const deleteSet = async () => {
    if (!confirmDelete) return
    setError(null)
    try {
      await api.deleteSet(confirmDelete.id)
      setConfirmDelete(null)
      load()
    } catch (err) {
      setError(errorMessage(err))
      setConfirmDelete(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
          <p className="text-muted-foreground">Upload a complete-set PDF, then add the coresets in your kit.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => { setError(null); setAddingSet(true) }}>
            <Plus className="mr-2 h-4 w-4" />Add Set Manually
          </Button>
          <Button onClick={() => fileInput.current?.click()}>
            <Plus className="mr-2 h-4 w-4" />Upload Set File
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={onChooseFile}
          aria-label="Upload a complete-set PDF"
        />
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-12 justify-center">
          <Loader2 className="h-5 w-5 animate-spin" />Loading sets...
        </div>
      ) : sets.length === 0 ? (
        <Card className="p-12 text-center">
          <Package2 className="mx-auto h-12 w-12 text-muted-foreground/50" />
          <h2 className="mt-4 text-lg font-semibold">No sets yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Click <strong>Add Set</strong> and choose the PDF parts list for a kit such as SpikePrime or EV3,
            or use <strong>Upload Set File</strong> when there is no PDF.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sets.map((set) => (
            <Card key={set.id} className="group overflow-hidden transition-shadow hover:shadow-md">
              <button
                type="button"
                onClick={() => navigate(`/inventory/${set.id}`)}
                className="w-full p-5 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="rounded-lg bg-blue-50 p-2.5 text-blue-700">
                    <FileText className="h-6 w-6" />
                  </div>
                  <ChevronRight className="h-5 w-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </div>
                <h2 className="mt-4 truncate text-lg font-semibold">{set.name}</h2>
                <p className="truncate text-sm text-muted-foreground">{set.brand}</p>
                <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
                  <span>{set.partCount ?? 0} parts</span>
                  <span>{set.coresetCount ?? 0} coresets</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{set.sourceFileName || "No PDF"}</p>
              </button>
              <div className="flex items-center justify-between border-t px-3 py-2">
                {set.sourceFileName && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setViewingSet(set)}
                  >
                    <Eye className="mr-1.5 h-4 w-4" />View PDF
                  </Button>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    title="Edit parts"
                    aria-label={`Edit parts for ${set.name}`}
                    onClick={() => setEditingSet(set)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:text-red-700"
                    onClick={() => setConfirmDelete(set)}
                    aria-label={`Delete ${set.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Extraction / review dialog */}
      <Modal
        isOpen={Boolean(file)}
        onClose={closeUpload}
        title={progress && parts.length === 0 ? "Extracting parts" : "Review extracted parts"}
        description={file ? `${file.name}${fromCache ? " · saved extraction" : usedOcr ? " · OCR was used for scanned pages" : ""}` : ""}
        className="max-w-4xl"
      >
        {parts.length === 0 ? (
          <div className="py-10 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
            <p className="mt-4 font-medium">{progress?.detail || "Reading PDF..."}</p>
            <div className="mx-auto mt-3 h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress?.percent || 0}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Scanned documents are read with built-in OCR and can take a minute.
            </p>
            {abort && <Button variant="outline" className="mt-4" onClick={closeUpload}>Cancel</Button>}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Check the quantities and names below, then save. Anything OCR misread can be corrected here.
            </p>
            <SetPartsEditor parts={parts} onChange={setParts} testId="review-parts-editor" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="set-brand" className="text-sm font-medium">Brand / kit name</label>
                <input id="set-brand" value={brand} onChange={(e) => setBrand(e.target.value)}
                  className="rounded border bg-background px-2 py-1.5 text-sm" />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={closeUpload}>Cancel</Button>
                <Button onClick={saveSet} disabled={busy || !file}>
                  {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</> : "Save set & parts"}
                </Button>
              </div>
            </div>
            {usedOcr && (
              <p className="flex items-center gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                OCR is not perfect — please double-check quantities and names before saving.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Delete confirmation */}
      <Modal isOpen={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)}
        title="Delete set" description={confirmDelete?.name}>
        <p className="text-sm text-muted-foreground">
          This permanently removes the set, its parts list and the uploaded PDF. Sets that still have coresets cannot be deleted.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button variant="destructive" onClick={deleteSet}>Delete set</Button>
        </div>
      </Modal>

      {viewingSet && (
        <SetPdfModal setId={viewingSet.id} fileName={viewingSet.sourceFileName} onClose={() => setViewingSet(null)} />
      )}

      {addingSet && (
        <AddSetModal
          onClose={() => setAddingSet(false)}
          onSaved={(id) => { setAddingSet(false); load(); navigate(`/inventory/${id}`) }}
        />
      )}

      {editingSet && (
        <EditSetPartsModal
          set={editingSet}
          onClose={() => setEditingSet(null)}
          onSaved={() => { setEditingSet(null); load() }}
        />
      )}
    </div>
  )
}
