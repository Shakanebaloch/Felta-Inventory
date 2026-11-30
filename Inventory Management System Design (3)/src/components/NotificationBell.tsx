import { useEffect, useRef, useState } from "react"
import { Link, useLocation } from "react-router"
import { Bell, CheckCircle2 } from "lucide-react"
import { api } from "@/lib/api"

interface Alert {
  id: string
  severity: "high" | "medium"
  title: string
  message: string
  link: string
}

const REFRESH_MS = 60_000

/**
 * Bell in the header. Lists what needs attention right now — overdue loans, urgent repairs,
 * out-of-stock and low-stock items. The list is worked out live by the server, so it can
 * never be stale or "forgotten": fix the problem and the alert disappears.
 */
export default function NotificationBell() {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()

  const load = () => {
    // Passive widget: a failed refresh just keeps the last list. (An expired session is
    // still handled centrally by the API client.)
    api.get<{ count: number; alerts: Alert[] }>("/alerts").then((r) => setAlerts(r.alerts)).catch(() => {})
  }

  // Refresh on every page change (the data probably just changed) and once a minute
  useEffect(() => {
    load()
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const timer = setInterval(load, REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={alerts.length ? `${alerts.length} items need attention` : "No alerts"}
        aria-expanded={open}
        className="p-2 text-muted-foreground hover:bg-muted rounded-full relative"
      >
        <Bell size={20} />
        {alerts.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center">
            {alerts.length > 9 ? "9+" : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-card border rounded-lg shadow-lg z-30 overflow-hidden">
          <div className="px-4 py-2.5 border-b text-sm font-semibold">Needs attention</div>
          {alerts.length === 0 ? (
            <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              You're all caught up.
            </div>
          ) : (
            <ul className="max-h-96 overflow-y-auto divide-y">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link to={a.link} onClick={() => setOpen(false)} className="flex gap-3 px-4 py-3 hover:bg-muted">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.severity === "high" ? "bg-red-500" : "bg-amber-500"}`}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-snug">{a.title}</span>
                      <span className="block text-xs text-muted-foreground break-words">{a.message}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
