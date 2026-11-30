import { TableCell, TableRow } from "@/components/ui/Table"

/**
 * A full-width "nothing here" row for a table. Tells a brand-new user what to do first,
 * and tells someone who is filtering that their filters matched nothing.
 */
export default function EmptyRow({
  colSpan,
  filtered,
  empty,
}: {
  colSpan: number
  /** true when records exist but the current search/filters hide them all */
  filtered: boolean
  /** shown when there are no records at all, e.g. "No items yet. Click Add Item to create the first one." */
  empty: string
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="py-12 text-center text-sm text-muted-foreground">
        {filtered ? "Nothing matches your search or filters." : empty}
      </TableCell>
    </TableRow>
  )
}
