import { formatDateTime } from "@/lib/utils"

/** A title block that appears only on paper, since the normal page header is hidden when printing. */
export default function PrintHeader({ title, note }: { title: string; note?: string }) {
  return (
    <div className="hidden print:block mb-4 border-b pb-2">
      <h1 className="text-xl font-bold">Felta Inventory — {title}</h1>
      <p className="text-xs text-muted-foreground">
        Printed {formatDateTime(new Date().toISOString())}
        {note ? ` · ${note}` : ""}
      </p>
    </div>
  )
}
