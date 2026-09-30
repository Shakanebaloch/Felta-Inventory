import { createBrowserRouter } from "react-router"
import MainLayout from "@/layouts/MainLayout"
import Dashboard from "@/features/Dashboard"
import Inventory from "@/features/Inventory"
import Incidents from "@/features/Incidents"
import Loans from "@/features/Loans"
import AuditLogs from "@/features/AuditLogs"
import Logout from "@/features/Logout"

export const router = createBrowserRouter([
  {
    path: "/",
    element: <MainLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "inventory", element: <Inventory /> },
      { path: "incidents", element: <Incidents /> },
      { path: "loans", element: <Loans /> },
      { path: "audit", element: <AuditLogs /> },
      { path: "logout", element: <Logout /> },
    ],
  },
], {
  basename: import.meta.env.BASE_URL || "/"
})