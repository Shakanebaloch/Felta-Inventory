import { useState, useEffect } from "react"
import { Link } from "react-router"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card"
import { Badge } from "@/components/ui/Badge"
import { Button } from "@/components/ui/Button"
import { AlertCircle, FileWarning, ArrowRightLeft, PackageMinus, Activity } from "lucide-react"
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from "recharts"
import { api } from "@/lib/api"

export default function Dashboard() {
  const [summary, setSummary] = useState({
    totalIncidents: "...",
    totalIncidentsChange: "+0% from last month",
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

  const [chartData, setChartData] = useState([
    { name: 'Mon', incidents: 4, repairs: 2 },
    { name: 'Tue', incidents: 3, repairs: 1 },
    { name: 'Wed', incidents: 2, repairs: 5 },
    { name: 'Thu', incidents: 7, repairs: 3 },
    { name: 'Fri', incidents: 1, repairs: 4 },
    { name: 'Sat', incidents: 0, repairs: 0 },
    { name: 'Sun', incidents: 0, repairs: 0 },
  ])

  const [recentLogs, setRecentLogs] = useState<any[]>([])

  useEffect(() => {
    // Fetch live dashboard metrics from SQLite backend
    api.get('/dashboard/summary').then(setSummary).catch(console.error)
    api.get('/dashboard/queues').then(setQueues).catch(console.error)
    api.get('/dashboard/trends').then(setChartData).catch(console.error)
    api.get('/dashboard/recent-activity').then(setRecentLogs).catch(console.error)
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Overview of the organization's inventory and incident reports.</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard title="Total Incidents Recorded" value={summary.totalIncidents} desc={summary.totalIncidentsChange} icon={<FileWarning size={20} className="text-amber-500" />} />
        <SummaryCard title="Broken Items" value={summary.brokenItems} desc={summary.brokenItemsDesc} icon={<PackageMinus size={20} className="text-red-500" />} />
        <SummaryCard title="Defective Items" value={summary.defectiveItems} desc={summary.defectiveItemsDesc} icon={<AlertCircle size={20} className="text-amber-500" />} />
        <SummaryCard title="Items Surrendered" value={summary.surrenderedItems} desc={summary.surrenderedItemsDesc} icon={<ArrowRightLeft size={20} className="text-blue-500" />} />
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
                <p className="text-xs text-muted-foreground">Approved for replacement</p>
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
            <Link to="/incidents" className="block w-full">
              <Button className="w-full mt-2" variant="outline">View All Incidents & Repairs</Button>
            </Link>
          </CardContent>
        </Card>

        {/* Charts */}
        <Card className="col-span-1 lg:col-span-1">
          <CardHeader>
            <CardTitle>Activity Trends</CardTitle>
            <CardDescription>Incidents vs Repairs (Last 7 Days)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip cursor={{fill: 'transparent'}} />
                <Bar dataKey="incidents" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="repairs" fill="var(--color-muted-foreground)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Audit Log Summary */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Recent Audit Activity</CardTitle>
            <CardDescription>Latest system changes from SQLite</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              {recentLogs.length > 0 ? (
                recentLogs.map((log, idx) => (
                  <AuditItem key={log.id || idx} action={log.action} item={log.item} time={log.time?.slice(11, 16) || "Recent"} user={log.user} />
                ))
              ) : (
                <p className="text-xs text-muted-foreground italic">Loading audit activities...</p>
              )}
            </div>
            <Link to="/audit" className="block w-full">
              <Button className="w-full mt-2" variant="outline">View Audit Logs</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function SummaryCard({ title, value, desc, icon }: { title: string, value: string, desc: string, icon: React.ReactNode }) {
  return (
    <Card>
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