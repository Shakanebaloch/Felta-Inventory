import * as React from "react"
import { Outlet, NavLink } from "react-router"
import { LayoutDashboard, Package2, Wrench, ArrowLeftRight, ScrollText, LogOut, Search, Bell } from "lucide-react"
import feltaLogo from "@/imports/image-removebg-preview__2_.png"

export default function MainLayout() {
  return (
    <div className="flex h-screen w-full bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-gradient-to-b from-blue-700 to-blue-950 text-white flex flex-col justify-between hidden md:flex shrink-0">
        <div>
          <div className="h-24 flex items-center justify-center border-b border-white/10 px-4">
            <img src={feltaLogo} alt="Felta Logo" className="h-30 w-auto" />
          </div>
          <nav className="p-4 space-y-1">
            <NavItem to="/" icon={<LayoutDashboard size={18} />} label="Dashboard" />
            <NavItem to="/inventory" icon={<Package2 size={18} />} label="Inventory" />
            <NavItem to="/incidents" icon={<Wrench size={18} />} label="Incidents & Repair" />
            <NavItem to="/loans" icon={<ArrowLeftRight size={18} />} label="Borrowing & Returns" />
            <NavItem to="/audit" icon={<ScrollText size={18} />} label="Audit Logs" />
          </nav>
        </div>
        <div className="p-4 border-t border-white/10 space-y-1">
          {/* Settings / Account removed for single-user system */}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="h-16 border-b bg-card flex items-center justify-between px-6 shrink-0">
          <div className="w-1/3 min-w-[200px] relative hidden sm:block">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Search anything..." 
              className="w-full bg-muted border-none rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <div className="flex items-center space-x-4 ml-auto">
            <button className="p-2 text-muted-foreground hover:bg-muted rounded-full relative">
              <Bell size={20} />
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function NavItem({ to, icon, label }: { to: string, icon: React.ReactNode, label: string }) {
  return (
    <NavLink
      to={to}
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