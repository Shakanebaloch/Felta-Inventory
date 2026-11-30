import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Badge } from "@/components/ui/Badge"
import { Modal } from "@/components/ui/Modal"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import ErrorBanner from "@/components/ui/ErrorBanner"
import EmptyRow from "@/components/ui/EmptyRow"
import { DatabaseBackup, Download, FolderOpen, RotateCcw, ShieldCheck, Upload } from "lucide-react"
import { api } from "@/lib/api"
import { errorMessage, formatBytes, formatDateTime } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────

type Kind = "auto" | "manual" | "pre-restore" | "imported"

interface Backup {
  name: string
  kind: Kind
  created_at: string
  size: number
}

interface Summary {
  items: number
  coreSets: number
  loansActive: number
  loansTotal: number
  incidentsOpen: number
  auditEntries: number
  lastActivity: string | null
}

interface Preview {
  backup: { ok: boolean; reason?: string; summary?: Summary }
  current: Summary
}

interface BackupList {
  directory: string
  databaseFile: string
  hasData: boolean
  backups: Backup[]
}

const KIND_LABEL: Record<Kind, string> = {
  auto: "Automatic",
  manual: "Manual",
  "pre-restore": "Before a restore",
  imported: "Imported",
}

const KIND_VARIANT: Record<Kind, "secondary" | "success" | "warning" | "outline"> = {
  auto: "secondary",
  manual: "success",
  "pre-restore": "warning",
  imported: "outline",
}

// ─── Restore dialog ───────────────────────────────────────────────────────────

function RestoreModal({
  backup, onClose, onRestored,
}: {
  backup: Backup
  onClose: () => void
  onRestored: (safetyBackup: string) => void
}) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<Preview>(`/backups/${backup.name}/preview`).then(setPreview).catch((err) => setError(errorMessage(err)))
  }, [backup.name])

  const restore = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post<{ safetyBackup: string }>(`/backups/${backup.name}/restore`, { confirm: true })
      onRestored(res.safetyBackup)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const theirs = preview?.backup.summary
  const ours = preview?.current
  const rows: Array<[string, (s: Summary) => string | number]> = [
    ["Items", (s) => s.items],
    ["Core sets", (s) => s.coreSets],
    ["Loans out right now", (s) => s.loansActive],
    ["Open incidents", (s) => s.incidentsOpen],
    ["Last change made", (s) => (s.lastActivity ? formatDateTime(s.lastActivity) : "—")],
  ]

  return (
    <Modal isOpen onClose={onClose} title="Restore this backup?" description={`${KIND_LABEL[backup.kind]} backup from ${formatDateTime(backup.created_at)}`}>
      <div className="space-y-4">
        <ErrorBanner message={error} />

        {!preview && !error && <p className="text-sm text-muted-foreground">Checking the backup...</p>}

        {preview && !preview.backup.ok && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            This backup can't be restored. {preview.backup.reason}
          </div>
        )}

        {preview && theirs && ours && (
          <>
            <div className="rounded-lg border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium"></th>
                    <th className="px-3 py-2 font-medium">This backup</th>
                    <th className="px-3 py-2 font-medium">Right now</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, pick]) => (
                    <tr key={label} className="border-t">
                      <td className="px-3 py-2 text-muted-foreground">{label}</td>
                      <td className="px-3 py-2 font-medium">{pick(theirs)}</td>
                      <td className="px-3 py-2">{pick(ours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900 space-y-1.5">
              <p className="font-semibold">Everything in the "Right now" column will be replaced.</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Anything added or changed after {formatDateTime(backup.created_at)} will be gone.</li>
                <li>A copy of your current data is saved first (type: "Before a restore"), so you can undo this.</li>
                <li>You will be signed out. Sign in with the password you had <em>when this backup was made</em>.</li>
              </ul>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={restore} disabled={busy || !preview?.backup.ok}>
            <RotateCcw className="mr-2 h-4 w-4" />{busy ? "Restoring..." : "Replace my data with this backup"}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Backups() {
  const navigate = useNavigate()
  const fileInput = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<BackupList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState<null | "create" | "import" | string>(null)
  const [restoring, setRestoring] = useState<Backup | null>(null)

  const load = () => {
    api.get<BackupList>("/backups").then(setData).catch((err) => setError(errorMessage(err)))
  }

  useEffect(() => {
    load()
  }, [])

  /** Run an action: show a busy state, report any error, refresh the list afterwards. */
  const run = async (what: string, action: () => Promise<string | void>) => {
    setBusy(what)
    setError(null)
    setNotice(null)
    try {
      const message = await action()
      if (message) setNotice(message)
      load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const createBackup = () =>
    run("create", async () => {
      await api.post("/backups")
      return "Backup saved."
    })

  const importFile = (file: File) =>
    run("import", async () => {
      const res = await api.upload<{ backup: Backup; summary: Summary }>("/backups/import", file)
      return `Added ${file.name} to the list (${res.summary.items} items, ${res.summary.loansTotal} loans). Use Restore on it to bring that data back.`
    })

  const download = (b: Backup) => run(`download:${b.name}`, () => api.download(`/backups/${b.name}/download`, b.name))

  const remove = (b: Backup) => {
    if (!window.confirm(`Delete this backup?\n\n${KIND_LABEL[b.kind]} · ${formatDateTime(b.created_at)}\n\nThis cannot be undone.`)) return
    run(`delete:${b.name}`, async () => {
      await api.delete(`/backups/${b.name}`)
      return "Backup deleted."
    })
  }

  const openFolder = () =>
    run("folder", async () => {
      const res = await api.post<{ success: boolean; directory: string }>("/backups/open-folder")
      if (!res.success) throw new Error(`Couldn't open the folder automatically. It is at: ${res.directory}`)
    })

  const afterRestore = (safetyBackup: string) => {
    // The restored data has its own account/password, so the old session no longer applies
    api.logout()
    navigate("/login", {
      replace: true,
      state: {
        notice: `Your data was restored. Sign in with the password you had when that backup was made. (The data from just before was saved as "${safetyBackup}", in case you need to undo this.)`,
      },
    })
  }

  const newest = data?.backups[0]
  const needsBackup = data?.hasData && !newest

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Backup & Restore</h1>
        <p className="text-muted-foreground">Keep a safe copy of your data, and bring it back if something goes wrong.</p>
      </div>

      <ErrorBanner message={error} />
      {notice && (
        <div role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</div>
      )}
      {needsBackup && (
        <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          You have data but no backup yet. Click <strong>Create backup now</strong>.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-600" />How your data is protected</CardTitle>
          <CardDescription>
            Felta saves a backup by itself about every 4 hours while it is running, whenever something has changed.
            It keeps all of them for 2 days, then one per day for 30 days. Backups you make yourself are never deleted automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">
            <strong>Important:</strong> these backups are stored on <em>this computer</em>. They protect you from mistakes, but not from this
            computer breaking or being lost. Every so often, <strong>download a backup</strong> and keep it on a USB drive or another computer.
          </div>
          {data && (
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">Your data file</dt>
              <dd className="font-mono text-xs break-all">{data.databaseFile}</dd>
              <dt className="text-muted-foreground">Backups folder</dt>
              <dd className="font-mono text-xs break-all">{data.directory}</dd>
              <dt className="text-muted-foreground">Latest backup</dt>
              <dd>{newest ? `${formatDateTime(newest.created_at)} (${KIND_LABEL[newest.kind].toLowerCase()})` : "None yet"}</dd>
            </dl>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={createBackup} disabled={busy !== null}>
          <DatabaseBackup className="mr-2 h-4 w-4" />{busy === "create" ? "Saving..." : "Create backup now"}
        </Button>
        <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
          <Upload className="mr-2 h-4 w-4" />{busy === "import" ? "Importing..." : "Import a backup file..."}
        </Button>
        <Button variant="outline" onClick={openFolder} disabled={busy !== null}>
          <FolderOpen className="mr-2 h-4 w-4" />Open backups folder
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".db,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = "" // so choosing the same file again still triggers
            if (file) importFile(file)
          }}
        />
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Saved</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data && data.backups.length === 0 && (
              <EmptyRow colSpan={4} filtered={false} empty="No backups yet. Click “Create backup now” to make the first one." />
            )}
            {data?.backups.map((b) => (
              <TableRow key={b.name}>
                <TableCell className="font-medium whitespace-nowrap">{formatDateTime(b.created_at)}</TableCell>
                <TableCell><Badge variant={KIND_VARIANT[b.kind]}>{KIND_LABEL[b.kind]}</Badge></TableCell>
                <TableCell className="text-right text-muted-foreground">{formatBytes(b.size)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="outline" size="sm" onClick={() => download(b)} disabled={busy !== null} title="Save a copy of this backup to your Downloads folder">
                      <Download className="mr-1.5 h-3.5 w-3.5" />Download
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setRestoring(b)} disabled={busy !== null}>
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />Restore
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => remove(b)} disabled={busy !== null} className="text-red-600 hover:text-red-700">
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {restoring && <RestoreModal backup={restoring} onClose={() => setRestoring(null)} onRestored={afterRestore} />}
    </div>
  )
}
