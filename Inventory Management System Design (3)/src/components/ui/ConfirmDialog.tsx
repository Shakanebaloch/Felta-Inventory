import { useState } from "react"
import { AlertTriangle, CheckCircle } from "lucide-react"
import { Modal } from "@/components/ui/Modal"
import { Button } from "@/components/ui/Button"
import ErrorBanner from "@/components/ui/ErrorBanner"
import { errorMessage } from "@/lib/utils"

/**
 * A small confirmation dialog built on the app's modal. It owns the busy/error
 * state for the confirmed action and only closes after that action succeeds.
 */
export default function ConfirmDialog({
  title,
  description,
  message,
  confirmLabel = "Confirm",
  busyLabel = "Working...",
  tone = "danger",
  onClose,
  onConfirm,
}: {
  title: string
  description?: string
  message: React.ReactNode
  confirmLabel?: string
  busyLabel?: string
  tone?: "danger" | "success"
  onClose: () => void
  onConfirm: () => Promise<unknown>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const danger = tone === "danger"

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => { if (!busy) onClose() }}
      title={title}
      description={description}
      className="max-w-md"
    >
      <div className="space-y-4">
        <ErrorBanner message={error} />
        <div className={`rounded-lg border px-4 py-3 flex items-start gap-3 ${danger ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
          {danger
            ? <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            : <CheckCircle className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />}
          <p className={`text-sm ${danger ? "text-red-800" : "text-emerald-800"}`}>{message}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            onClick={confirm}
            disabled={busy}
            variant={danger ? "destructive" : "default"}
            className={danger ? "" : "bg-emerald-600 hover:bg-emerald-700 text-white"}
          >
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
