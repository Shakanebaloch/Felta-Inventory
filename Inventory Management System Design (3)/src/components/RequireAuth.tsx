import type { ReactNode } from "react"
import { Navigate, useLocation } from "react-router"
import { isAuthenticated } from "@/lib/api"

/**
 * Route guard: renders its children only when a session token exists,
 * otherwise redirects to /login (remembering where the user was heading).
 * Token validity itself is enforced by the server; an expired token is caught
 * by the central 401 handler in src/lib/api.ts.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation()
  if (!isAuthenticated()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}
