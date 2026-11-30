import * as React from "react"
import { Outlet, NavLink, Link, useLocation } from "react-router"
import { LayoutDashboard, Package2, Wrench, ArrowLeftRight, PackageCheck, ScrollText, LogOut, Menu, X, Settings as SettingsIcon, ShieldAlert, DatabaseBackup } from "lucide-react"
import feltaLogo from "@/imports/image-removebg-preview__2_.png"
import NotificationBell from "@/components/NotificationBell"
import { api, getCurrentUser, USER_UPDATED_EVENT, type AuthUser } from "@/lib/api"
import { warmUpExtractors } from "@/lib/pdfExtract"

export default function MainLayout() {
  const [user, setUser] = React.useState<AuthUser | null>(() => getCurrentUser())
  const [menuOpen, setMenuOpen] = React.useState(false)
  const location = useLocation()

  // Keep the account block / default-password banner in sync with the stored user
  React.useEffect(() => {
    const sync = () => setUser(getCurrentUser())
    window.addEventListener(USER_UPDATED_EVENT, sync)
    return () => window.removeEventListener(USER_UPDATED_EVENT, sync)
  }, [])

  // Validate the session on load (an expired token redirects to /login) and refresh the user
  React.useEffect(() => {
    api.me().catch(() => {})
    // Load the OCR worker/WASM/language data in the background so the first PDF upload is fast.
    warmUpExtractors()
  }, [])

  // The mobile menu closes when you go somewhere, and with Escape
  React.useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  React.useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [menuOpen])

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Sidebar (desktop) */}
      <aside className="w-64 bg-gradient-to-b from-blue-700 to-blue-950 text-white flex-col justify-between hidden md:flex shrink-0 print:hidden">
        <SidebarContent user={user} />
      </aside>

      {/* Sidebar (mobile drawer) */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} />
          <aside className="relative w-64 h-full bg-gradient-to-b from-blue-700 to-blue-950 text-white flex flex-col justify-between shadow-xl">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
              className="absolute right-3 top-3 rounded-md p-1.5 text-blue-100 hover:bg-white/10"
            >
              <X size={20} />
            </button>
            <SidebarContent user={user} onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden print:block print:overflow-visible">
        {/* Top Header */}
        <header className="h-16 border-b bg-card flex items-center justify-between px-4 sm:px-6 shrink-0 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
              className="md:hidden rounded-md p-2 text-muted-foreground hover:bg-muted"
            >
              <Menu size={20} />
            </button>
            <span className="md:hidden font-semibold">Felta Inventory</span>
          </div>
          <NotificationBell />
        </header>

        {user?.using_default_password && (
          <div role="alert" className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 sm:px-6 py-2 text-sm text-amber-900 shrink-0 print:hidden">
            <ShieldAlert size={16} className="shrink-0" />
            <span>
              You are still using the default password.{" "}
              <Link to="/settings" className="font-semibold underline">Change it now</Link>.
            </span>
          </div>
        )}

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

/** Logo, navigation and account links. Shared by the desktop sidebar and the mobile drawer. */
function SidebarContent({ user, onNavigate }: { user: AuthUser | null; onNavigate?: () => void }) {
  return (
    <>
      <div>
        <div className="h-24 flex items-center justify-center border-b border-white/10 px-4">
          <img src={feltaLogo} alt="Felta Logo" className="h-30 w-auto" />
        </div>
        <nav className="p-4 space-y-1">
          <NavItem to="/" end icon={<LayoutDashboard size={18} />} label="Dashboard" onNavigate={onNavigate} />
          <NavItem to="/inventory" icon={<Package2 size={18} />} label="Sets" onNavigate={onNavigate} />
          <NavItem to="/borrowing" icon={<ArrowLeftRight size={18} />} label="Borrowing" onNavigate={onNavigate} />
          <NavItem to="/returns" icon={<PackageCheck size={18} />} label="Return" onNavigate={onNavigate} />
          <NavItem to="/incidents" icon={<Wrench size={18} />} label="Incidents" onNavigate={onNavigate} />
          <NavItem to="/audit" icon={<ScrollText size={18} />} label="Audit Logs" onNavigate={onNavigate} />
        </nav>
      </div>
      <div className="p-4 border-t border-white/10 space-y-1">
        {user && (
          <div className="px-3 pb-2 min-w-0">
            <p className="text-sm font-medium truncate">{user.full_name}</p>
            <p className="text-xs text-blue-200 truncate">{user.email}</p>
          </div>
        )}
        <NavItem to="/backups" icon={<DatabaseBackup size={18} />} label="Backup & Restore" onNavigate={onNavigate} />
        <NavItem to="/settings" icon={<SettingsIcon size={18} />} label="Settings" onNavigate={onNavigate} />
        <NavItem to="/logout" icon={<LogOut size={18} />} label="Sign out" onNavigate={onNavigate} />
      </div>
    </>
  )
}

function NavItem({ to, icon, label, end, onNavigate }: { to: string, icon: React.ReactNode, label: string, end?: boolean, onNavigate?: () => void }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
          isActive 
            ? "bg-white/20 text-white shadow-sm" 
            : "text-blue-100 hover:bg-white/10 hover:text-white"
        }`
      }
    >
      {icon}
      <span>{label}</span>
    </NavLink>
  )
}
