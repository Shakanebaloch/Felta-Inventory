import { useState, useEffect } from "react"
import { Link } from "react-router"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card"
import { Badge } from "@/components/ui/Badge"
import { Package2, Boxes, ArrowUpRight, PackageCheck, TriangleAlert, Activity } from "lucide-react"
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from "recharts"
import { api } from "@/lib/api"
import { errorMessage, formatRecent } from "@/lib/utils"
import ErrorBanner from "@/components/ui/ErrorBanner"

interface TrendDay {
  name: string
  incidents: number
  repairs: number
}

export default function Dashboard() {
  const [summary, setSummary] = useState({
    sets: 0,
    coresets: 0,
    parts: 0,
    borrowed: 0,
    returned: 0,
    openIncidents: 0,
    totalIncidents: "...",
    totalIncidentsChange: "",
    brokenItems: "...",
    brokenItemsDesc: "Requires immediate action",
    defectiveItems: "...",
    defectiveItemsDesc: "Needs assessment",
    surrenderedItems: "...",
    surrenderedItemsDesc: "Pending replacement"
  })

  const [queues, setQueues] = useState({
    repairRequired: 0,
    replacementRequired: 0,
    criticalPriority: 0
  })

  const [chartData, setChartData] = useState<TrendDay[]>([])
  const [recentLogs, setRecentLogs] = useState<any[]>([])
  const [activityLoaded, setActivityLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // One banner for any failure, instead of silent blank cards
    const fail = (err: unknown) => setError(errorMessage(err))
    api.get('/dashboard/summary').then(setSummary).catch(fail)
    api.get('/dashboard/queues').then(setQueues).catch(fail)
    api.get<TrendDay[]>('/dashboard/trends').then(setChartData).catch(fail)
    api.get('/dashboard/recent-activity').then(setRecentLogs).then(() => setActivityLoaded(true)).catch(fail)
  }, [])

  const chartIsEmpty = chartData.every(d => d.incidents === 0 && d.repairs === 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Overview of sets, coresets, borrowing and incident reports.</p>
      </div>

      <ErrorBanner message={error} />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard title="Sets Uploaded" value={String(summary.sets)} desc={`${summary.parts} parts defined across all PDFs`} icon={<Package2 size={20} className="text-blue-500" />} to="/inventory" />
        <SummaryCard title="Coresets" value={String(summary.coresets)} desc="Physical kits in your inventory" icon={<Boxes size={20} className="text-indigo-500" />} to="/inventory" />
        <SummaryCard title="Borrowed" value={String(summary.borrowed)} desc="Currently on loan" icon={<ArrowUpRight size={20} className="text-amber-500" />} to="/borrowing" />
        <SummaryCard title="Returned" value={String(summary.returned)} desc="Completed loans" icon={<PackageCheck size={20} className="text-green-600" />} to="/borrowing?tab=returns" />
        <SummaryCard title="Open Incidents" value={String(summary.openIncidents)} desc={summary.totalIncidentsChange} icon={<TriangleAlert size={20} className="text-red-500" />} to="/incidents" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Repair & Replacement */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Repair & Replacement Notifications</CardTitle>
            <CardDescription>Items pending service actions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between items-center p-3 bg-muted rounded-md border">
              <div>
                <p className="font-medium text-sm">Repair Required</p>
                <p className="text-xs text-muted-foreground">Currently in queue</p>
              </div>
              <Badge variant="warning" className="text-base">{queues.repairRequired}</Badge>
            </div>
            <div className="flex justify-between items-center p-3 bg-muted rounded-md border">
              <div>
                <p className="font-medium text-sm">Replacement Required</p>
                <p className="text-xs text-muted-foreground">Open replacement requests</p>
              </div>
              <Badge variant="secondary" className="text-base">{queues.replacementRequired}</Badge>
            </div>
            <div className="flex justify-between items-center p-3 bg-red-50 text-red-900 rounded-md border border-red-200">
              <div>
                <p className="font-medium text-sm">Critical Priority</p>
                <p className="text-xs opacity-80">Immediate attention needed</p>
              </div>
              <Badge variant="destructive" className="text-base">{queues.criticalPriority}</Badge>
            </div>
            <Link to="/incidents" className="mt-2 inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-md border border-border bg-transparent px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">View All Incidents & Repairs</Link>
          </CardContent>
        </Card>

        {/* Charts */}
        <Card className="col-span-1 lg:col-span-1">
          <CardHeader>
            <CardTitle>Activity Trends</CardTitle>
            <CardDescription>Incidents vs Repairs (Last 7 Days)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {chartIsEmpty ? (
              <div className="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
                No incidents or repairs in the last 7 days.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{fill: 'transparent'}} />
                  <Bar dataKey="incidents" name="Incidents" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="repairs" name="Repairs" fill="var(--color-muted-foreground)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Audit Log Summary */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Recent Audit Activity</CardTitle>
            <CardDescription>Latest changes made in the system</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              {recentLogs.length > 0 ? (
                recentLogs.map((log, idx) => (
                  <AuditItem key={log.id || idx} action={log.action} item={log.item} time={formatRecent(log.time)} user={log.user} />
                ))
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  {activityLoaded ? "No activity yet. Changes you make will appear here." : "Loading..."}
                </p>
              )}
            </div>
            <Link to="/audit" className="mt-2 inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-md border border-border bg-transparent px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">View Audit Logs</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function SummaryCard({ title, value, desc, icon, to }: { title: string, value: string, desc: string, icon: React.ReactNode, to?: string }) {
  const card = (
    <Card className={to ? "transition-shadow hover:shadow-md" : ""}>
      <CardContent className="p-6">
        <div className="flex justify-between items-start">
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="text-3xl font-bold">{value}</p>
          </div>
          <div className="p-2 bg-muted rounded-md">{icon}</div>
        </div>
        <p className="text-xs text-muted-foreground mt-4">{desc}</p>
      </CardContent>
    </Card>
  )
  return to ? <Link to={to} className="block">{card}</Link> : card
}

function AuditItem({ action, item, time, user }: { action: string, item: string, time: string, user: string }) {
  return (
    <div className="flex items-start space-x-3">
      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0 mt-0.5">
        <Activity size={14} className="text-secondary-foreground" />
      </div>
      <div>
        <p className="text-sm font-medium leading-none">{action}</p>
        <p className="text-xs text-muted-foreground mt-1"><span className="font-medium text-foreground">{item}</span> • {user}</p>
      </div>
      <div className="ml-auto text-xs text-muted-foreground whitespace-nowrap">{time}</div>
    </div>
  )
}