import * as React from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import ErrorBanner from "@/components/ui/ErrorBanner"
import { Modal } from "@/components/ui/Modal"
import SetPartsEditor from "@/components/SetPartsEditor"
import { api, type ExtractedPart } from "@/lib/api"
import { errorMessage } from "@/lib/utils"

const fieldCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const labelCls = "block text-sm font-medium mb-1"

type AddSetModalProps = {
  onClose: () => void
  onSaved: (id: string) => void
}

/** Create a set by hand for a kit that has no PDF. The fields mirror what the upload
 *  flow produces: the set row is created first, then the parts list goes through the
 *  same PUT /sets/:id/parts route, so both kinds of set end up identical. */
export default function AddSetModal({ onClose, onSaved }: AddSetModalProps) {
  const [name, setName] = React.useState("")
  const [brand, setBrand] = React.useState("")
  const [parts, setParts] = React.useState<ExtractedPart[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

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
      quantity: Number(part.quantity),
      sortOrder: i,
    }))

    if (cleaned.some((part) => !part.name)) {
      setError("Every part needs a name.")
      return
    }
    const badQuantity = cleaned.find(
      (part) => !Number.isInteger(part.quantity) || part.quantity < 1 || part.quantity > 10000
    )
    if (badQuantity) {
      setError(`Part "${badQuantity.name}" has an invalid quantity.`)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const created = await api.createSet({ name: trimmedName, brand: brand.trim() })
      await api.saveSetParts(created.set.id, cleaned)
      onSaved(created.set.id)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Add set manually"
      description="For kits that have no PDF parts list." className="max-w-4xl">
      <ErrorBanner message={error} />
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="add-set-name" className={labelCls}>Set name</label>
            <input id="add-set-name" value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} />
          </div>
          <div>
            <label htmlFor="add-set-brand" className={labelCls}>Brand / kit name</label>
            <input id="add-set-brand" value={brand} onChange={(e) => setBrand(e.target.value)} className={fieldCls} />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Add the pieces of this set below. Uncheck a part to leave it out of new coresets.
        </p>
        <SetPartsEditor parts={parts} onChange={setParts} testId="add-set-parts-editor" />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</> : "Create set"}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
