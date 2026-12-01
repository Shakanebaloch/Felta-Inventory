import * as React from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import ErrorBanner from "@/components/ui/ErrorBanner"
import { Modal } from "@/components/ui/Modal"
import SetPartsEditor from "@/components/SetPartsEditor"
import { api, type ExtractedPart, type UploadedSet } from "@/lib/api"
import { errorMessage } from "@/lib/utils"

const fieldCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const labelCls = "block text-sm font-medium mb-1"

type EditSetPartsModalProps = {
  set: UploadedSet
  onClose: () => void
  onSaved: () => void
}

/** Edit an already-uploaded set's name and pieces. The PDF itself is never re-uploaded;
 *  the name goes through PUT /sets/:id and the reviewed parts list through
 *  PUT /sets/:id/parts. */
export default function EditSetPartsModal({ set, onClose, onSaved }: EditSetPartsModalProps) {
  const [name, setName] = React.useState(set.name)
  const [parts, setParts] = React.useState<ExtractedPart[]>([])
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    api.getSet(set.id)
      .then((data) => { if (!cancelled) setParts(data.parts || []) })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)) })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [set.id])

  const save = async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError("A set name is required.")
      return
    }

    const cleaned = parts.map((part, i) => ({
      ...part,
      name: part.name.trim(),
      serialNumber: (part.serialNumber || "").trim(),
      quantity: Math.max(1, Math.trunc(Number(part.quantity)) || 1),
      sortOrder: i,
    }))

    if (cleaned.some((part) => !part.name)) {
      setError("Every part needs a name.")
      return
    }

    setBusy(true)
    setError(null)
    try {
      if (trimmedName !== set.name) await api.renameSet(set.id, trimmedName)
      await api.saveSetParts(set.id, cleaned)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Edit set parts"
      description={set.sourceFileName} className="max-w-4xl">
      <ErrorBanner message={error} />
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />Loading parts...
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label htmlFor="edit-set-name" className={labelCls}>Set name</label>
            <input id="edit-set-name" value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} />
          </div>
          <p className="text-sm text-muted-foreground">
            Edit the pieces of this set. Uncheck a part to leave it out of new coresets.
          </p>
          <SetPartsEditor parts={parts} onChange={setParts} testId="edit-set-parts-editor" />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-md text-xs text-amber-700 dark:text-amber-300">
              Changing the parts list also updates completion checks for coresets already created from this set.
            </p>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={save} disabled={busy}>
                {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</> : "Save parts"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
