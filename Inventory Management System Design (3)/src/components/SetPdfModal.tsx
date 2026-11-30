import * as React from "react"
import { Download, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import ErrorBanner from "@/components/ui/ErrorBanner"
import { Modal } from "@/components/ui/Modal"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/utils"

type SetPdfModalProps = {
  setId: string
  fileName: string
  onClose: () => void
}

/** Shows the uploaded set PDF inline. The document route needs the session token,
 *  so we fetch it as a Blob and hand a short-lived object URL to the iframe. */
export default function SetPdfModal({ setId, fileName, onClose }: SetPdfModalProps) {
  const [pdfUrl, setPdfUrl] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null

    setPdfUrl(null)
    setError(null)
    setLoading(true)

    api.fetchBlob(`/sets/${encodeURIComponent(setId)}/document`)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setPdfUrl(objectUrl)
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [setId])

  return (
    <Modal isOpen onClose={onClose} title={fileName || "Uploaded PDF"} description="Uploaded set document" className="max-w-5xl">
      <ErrorBanner message={error} />
      {loading && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />Loading PDF...
        </div>
      )}
      {!loading && !error && pdfUrl && (
        <div className="space-y-3">
          <iframe
            src={pdfUrl}
            title={`PDF: ${fileName}`}
            className="h-[70vh] w-full rounded-md border bg-white"
          />
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => api.downloadSetDocument(setId, fileName).catch((err) => setError(errorMessage(err)))}
            >
              <Download className="mr-2 h-4 w-4" />Download
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
