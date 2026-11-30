import { createBrowserRouter, Link, Navigate } from "react-router"
import RequireAuth from "@/components/RequireAuth"
import MainLayout from "@/layouts/MainLayout"
import Login from "@/features/Login"
import Dashboard from "@/features/Dashboard"
import Inventory from "@/features/Inventory"
import SetDetail from "@/features/SetDetail"
import Incidents from "@/features/Incidents"
import Loans from "@/features/Loans"
import AuditLogs from "@/features/AuditLogs"
import Settings from "@/features/Settings"
import Backups from "@/features/Backups"
import Logout from "@/features/Logout"

function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground">That page doesn’t exist or has moved.</p>
      <Link to="/" className="text-sm font-medium text-primary underline underline-offset-4">
        Back to dashboard
      </Link>
    </div>
  )
}

export const router = createBrowserRouter([
  { path: "/login", element: <Login /> },
  {
    path: "/",
    element: (
      <RequireAuth>
        <MainLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: "inventory", element: <Inventory /> },
      { path: "inventory/:setId", element: <SetDetail /> },
      // Old links used the combined page; keep them working without a raw 404.
      { path: "loans", element: <Navigate to="/borrowing" replace /> },
      { path: "borrowing", element: <Loans mode="borrowing" /> },
      { path: "returns", element: <Loans mode="returns" /> },
      { path: "incidents", element: <Incidents /> },
      { path: "audit", element: <AuditLogs /> },
      { path: "backups", element: <Backups /> },
      { path: "settings", element: <Settings /> },
      { path: "logout", element: <Logout /> },
      { path: "*", element: <NotFound /> },
    ],
  },
], {
  basename: import.meta.env.BASE_URL || "/"
})
