import * as React from "react"
import { useNavigate } from "react-router"
import { Plus, FileText, Trash2, Eye, Pencil, ChevronRight, Loader2, AlertCircle, Package2, RefreshCw } from "lucide-react"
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

type ExtractionStatus = "idle" | "extracting" | "ready" | "empty"

/** Inventory starts here: upload a complete-set PDF, review its parts, then open the set. */
export default function Inventory() {
  const navigate = useNavigate()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const [sets, setSets] = React.useState<UploadedSet[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState<UploadedSet | null>(null)
  const [deleteError, setDeleteError] = React.useState<string | null>(null)
  const [viewingSet, setViewingSet] = React.useState<UploadedSet | null>(null)
  const [editingSet, setEditingSet] = React.useState<UploadedSet | null>(null)
  const [addingSet, setAddingSet] = React.useState(false)

  // Upload / extraction dialog state
  const [file, setFile] = React.useState<File | null>(null)
  const [status, setStatus] = React.useState<ExtractionStatus>("idle")
  const [progress, setProgress] = React.useState<ExtractionProgress | null>(null)
  const [parts, setParts] = React.useState<ExtractedPart[]>([])
  const [usedOcr, setUsedOcr] = React.useState(false)
  const [fromCache, setFromCache] = React.useState(false)
  const [suggestOcr, setSuggestOcr] = React.useState(false)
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
    setStatus("idle")
    setBrand("")
    setUsedOcr(false)
    setFromCache(false)
    setSuggestOcr(false)
    setBusy(false)
    if (fileInput.current) fileInput.current.value = ""
  }

  const runExtraction = async (chosen: File, options?: { forceOcr?: boolean; ignoreCache?: boolean }) => {
    abort?.abort()
    const controller = new AbortController()
    setAbort(controller)
    setError(null)
    setProgress({
      phase: "reading", page: 0, pages: 0, percent: 0,
      detail: options?.forceOcr ? "Preparing OCR..." : "Opening PDF...",
    })
    setParts([])
    setUsedOcr(false)
    setFromCache(false)
    setSuggestOcr(false)
    setStatus("extracting")
    try {
      const result = await extractPartsFromPdf(chosen, setProgress, controller.signal, options)
      setParts(result.parts)
      setUsedOcr(Boolean(result.usedOcr))
      setFromCache(Boolean(result.fromCache))
      setSuggestOcr(Boolean(result.suggestOcr))
      // An empty result is a finished extraction, not a spinner: give the user
      // a retry and a manual-editing path instead of waiting forever.
      setStatus(result.parts.length > 0 ? "ready" : "empty")
    } catch (err) {
      // A superseded extraction must not close the dialog for the newer file.
      if (controller.signal.aborted) return
      if ((err as Error)?.name !== "AbortError") setError(errorMessage(err))
      closeUpload()
    } finally {
      setAbort((current) => (current === controller ? null : current))
    }
  }

  const onChooseFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    if (!chosen) return
    event.target.value = ""
    setFile(chosen)
    setBrand(chosen.name.replace(/\.pdf$/i, ""))
    void runExtraction(chosen)
  }

  const rescanWithOcr = () => {
    if (!file) return
    void runExtraction(file, { forceOcr: true, ignoreCache: true })
  }

  const enterManually = () => {
    setParts([])
    setStatus("ready")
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
    setDeleteError(null)
    try {
      await api.deleteSet(confirmDelete.id)
      setConfirmDelete(null)
      load()
    } catch (err) {
      setDeleteError(errorMessage(err))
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

      {!file && !confirmDelete && <ErrorBanner message={error} />}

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
                    onClick={() => { setDeleteError(null); setConfirmDelete(set) }}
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
        title={status === "extracting" ? "Extracting parts" : status === "empty" ? "No parts found" : "Review extracted parts"}
        description={file ? `${file.name}${fromCache ? " · saved extraction" : usedOcr ? " · OCR was used for scanned pages" : ""}` : ""}
        className="max-w-4xl"
      >
        {status === "extracting" ? (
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
        ) : status === "empty" ? (
          <div className="py-10 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-4 font-medium">No parts were found in this PDF.</p>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
              {suggestOcr
                ? "Its text layer could not be read as a parts list. Try OCR on every page, or enter the parts yourself."
                : "The parts may use a different format (for example “Qty 10 Name” instead of “10x Name”), or the pages may be scanned."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={rescanWithOcr}>
                <RefreshCw className="mr-2 h-4 w-4" />Try OCR on all pages
              </Button>
              <Button variant="outline" onClick={enterManually}>Enter parts manually</Button>
              <Button variant="ghost" onClick={closeUpload}>Cancel</Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              OCR is offline and English-only, and can take a minute for long documents.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <ErrorBanner message={error} />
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
      <Modal isOpen={Boolean(confirmDelete)} onClose={() => { setConfirmDelete(null); setDeleteError(null) }}
        title="Delete set" description={confirmDelete?.name}>
        <ErrorBanner message={deleteError} />
        <p className="text-sm text-muted-foreground">
          This permanently removes the set, its parts list and the uploaded PDF. Sets that still have coresets cannot be deleted.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setConfirmDelete(null); setDeleteError(null) }}>Cancel</Button>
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
