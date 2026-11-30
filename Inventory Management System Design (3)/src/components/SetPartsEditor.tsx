import * as React from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/Button"
import type { ExtractedPart } from "@/lib/api"

export const PART_CATEGORIES = [
  "Robotics Kit", "Controller Hub", "Sensor", "Motor", "Battery", "Controller", "Accessory",
]

type SetPartsEditorProps = {
  parts: ExtractedPart[]
  onChange: (parts: ExtractedPart[]) => void
  testId?: string
}

/** Editable list of the pieces extracted from a set PDF. Used by both the upload review
 * dialog and the Edit parts dialog on an already-uploaded set. */
export default function SetPartsEditor({ parts, onChange, testId }: SetPartsEditorProps) {
  const updatePart = (index: number, patch: Partial<ExtractedPart>) => {
    onChange(parts.map((part, i) => (i === index ? { ...part, ...patch } : part)))
  }

  const removePart = (index: number) => onChange(parts.filter((_, i) => i !== index))

  const addPart = () => onChange([
    ...parts,
    { name: "", category: "Accessory", quantity: 1, sortOrder: parts.length, included: true, serialNumber: "" },
  ])

  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="max-h-[50vh] overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2">Use</th>
              <th className="px-3 py-2">Part name</th>
              <th className="w-36 px-3 py-2">Category</th>
              <th className="w-20 px-3 py-2">Qty</th>
              <th className="w-32 px-3 py-2">Serial no.</th>
              <th className="w-12 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {parts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No parts yet. Add a row to describe a piece of this set.
                </td>
              </tr>
            )}
            {parts.map((part, i) => (
              <tr key={i} className="border-t">
                <td className="px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={part.included}
                    onChange={(e) => updatePart(i, { included: e.target.checked })}
                    aria-label={`Include ${part.name}`}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    value={part.name}
                    onChange={(e) => updatePart(i, { name: e.target.value })}
                    className="w-full rounded border bg-background px-2 py-1"
                    aria-label={`Part ${i + 1} name`}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <select
                    value={part.category}
                    onChange={(e) => updatePart(i, { category: e.target.value })}
                    className="w-full rounded border bg-background px-2 py-1"
                    aria-label={`Part ${i + 1} category`}
                  >
                    {PART_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </td>
                <td className="px-3 py-1.5">
                  <input
                    type="number"
                    min={1}
                    value={part.quantity}
                    onChange={(e) => updatePart(i, { quantity: Number(e.target.value) })}
                    className="w-full rounded border bg-background px-2 py-1"
                    aria-label={`Part ${i + 1} quantity`}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    value={part.serialNumber || ""}
                    onChange={(e) => updatePart(i, { serialNumber: e.target.value })}
                    className="w-full rounded border bg-background px-2 py-1"
                    aria-label={`Part ${i + 1} serial number`}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <button type="button" className="text-red-600 text-xs" onClick={() => removePart(i)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-start">
        <Button variant="outline" size="sm" onClick={addPart}>
          <Plus className="mr-1 h-4 w-4" />Add row
        </Button>
      </div>
    </div>
  )
}
