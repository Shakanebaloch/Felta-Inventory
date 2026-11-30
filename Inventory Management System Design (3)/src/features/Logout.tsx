import { useEffect } from "react"
import { useNavigate } from "react-router"
import { api } from "@/lib/api"

export default function Logout() {
  const navigate = useNavigate()

  useEffect(() => {
    api.logout()
    navigate("/login", { replace: true })
  }, [navigate])

  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="text-center space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Logging out...</h1>
        <p className="text-muted-foreground">Please wait while we securely end your session.</p>
      </div>
    </div>
  )
}
