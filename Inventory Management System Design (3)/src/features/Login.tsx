import { useState, type FormEvent } from "react"
import { Navigate, useLocation, useNavigate } from "react-router"
import { Button } from "@/components/ui/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card"
import ErrorBanner from "@/components/ui/ErrorBanner"
import { api, isAuthenticated } from "@/lib/api"
import { errorMessage } from "@/lib/utils"
import feltaLogo from "@/imports/image-removebg-preview__2_.png"

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // A message handed over by whatever sent us here (for example, "your data was restored")
  const notice = (location.state as { notice?: string } | null)?.notice

  // Where to go after signing in (set by the route guard), never back to /login or /logout
  const requested = (location.state as { from?: string } | null)?.from
  const destination = requested && requested !== "/login" && requested !== "/logout" ? requested : "/"

  if (isAuthenticated()) {
    return <Navigate to={destination} replace />
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await api.login(email.trim(), password)
      navigate(destination, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-700 to-blue-950 flex items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-3">
          <img src={feltaLogo} alt="Felta Logo" className="h-16 w-auto mx-auto" />
          <CardTitle>Felta Inventory</CardTitle>
          <CardDescription>Sign in to manage equipment, loans, and incidents.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            {notice && (
              <div role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</div>
            )}
            <ErrorBanner message={error} />
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Email</label>
              <input
                type="email"
                aria-label="Email"
                autoComplete="username"
                autoFocus
                className="w-full bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Password</label>
              <input
                type="password"
                aria-label="Password"
                autoComplete="current-password"
                className="w-full bg-muted border-transparent rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
