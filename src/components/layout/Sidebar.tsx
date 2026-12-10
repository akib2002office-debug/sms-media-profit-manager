import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Calculator,
  History,
  FileText,
  CalendarDays,
  Users,
  Layers,
  ChartNoAxesCombined,
  ClipboardList,
} from 'lucide-react'

const navigation = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  { label: 'New Calculation', path: '/calculations/new', icon: Calculator },
  { label: 'History', path: '/history', icon: History },
  { label: 'Drafts', path: '/drafts', icon: FileText },
  { label: 'Monthly Settings', path: '/monthly-settings', icon: CalendarDays },
  { label: 'Operators', path: '/operators', icon: Users },
  { label: 'Templates', path: '/templates', icon: Layers },
  { label: 'Reports', path: '/reports', icon: ChartNoAxesCombined },
  { label: 'Activity Logs', path: '/activity-logs', icon: ClipboardList },
]

function Sidebar() {
  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 bg-white p-4">
      <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Workspace
      </p>
      <nav className="space-y-1">
        {navigation.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon size={18} />
              {item.label}
            </NavLink>
          )
        })}
      </nav>
    </aside>
  )
}

export default Sidebar
