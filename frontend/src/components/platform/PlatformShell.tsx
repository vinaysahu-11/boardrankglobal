import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export interface NavGroup {
  label: string
  items: Array<{ to: string; label: string; end?: boolean }>
}

const USER_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Overview', end: true },
      { to: '/dashboard/businesses', label: 'My Businesses' },
      { to: '/dashboard/rankings', label: 'My Rankings' },
    ],
  },
  {
    label: 'Marketplace & Growth',
    items: [
      { to: '/dashboard/auctions', label: 'Auction Marketplace' },
      { to: '/dashboard/bids', label: 'My Bids' },
      { to: '/dashboard/sponsorships', label: 'Sponsorship Inventory' },
      { to: '/dashboard/campaigns', label: 'My Campaigns' },
    ],
  },
  {
    label: 'Finance & Telemetry',
    items: [
      { to: '/dashboard/payments', label: 'Payments & Methods' },
      { to: '/dashboard/invoices', label: 'Invoices' },
      { to: '/dashboard/analytics', label: 'Analytics' },
    ],
  },
  {
    label: 'Organization',
    items: [
      { to: '/dashboard/team', label: 'Team & Permissions' },
      { to: '/dashboard/notifications', label: 'Notifications' },
      { to: '/dashboard/settings', label: 'Account Settings' },
    ],
  },
]

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Command',
    items: [
      { to: '/admin', label: 'Executive Overview', end: true },
      { to: '/admin/analytics', label: 'Platform Analytics' },
      { to: '/admin/reports', label: 'Reports & Export' },
    ],
  },
  {
    label: 'Registry & Taxonomy',
    items: [
      { to: '/admin/users', label: 'Users' },
      { to: '/admin/businesses', label: 'Businesses' },
      { to: '/admin/verifications', label: 'Verification Queue' },
      { to: '/admin/industries', label: 'Industries (22)' },
      { to: '/admin/categories', label: 'Categories & 5-Level Tree' },
    ],
  },
  {
    label: 'Auctions & Rankings',
    items: [
      { to: '/admin/auctions', label: 'Auctions' },
      { to: '/admin/auctions/create', label: 'Create Auction' },
      { to: '/admin/bids', label: 'Bid Audit' },
      { to: '/admin/rankings', label: 'Rankings & Placements' },
      { to: '/admin/sponsorships', label: 'Sponsorships' },
    ],
  },
  {
    label: 'Finance & Governance',
    items: [
      { to: '/admin/payments', label: 'Finance & Settlements' },
      { to: '/admin/refunds', label: 'Refunds Queue' },
      { to: '/admin/content', label: 'Content Blocks' },
      { to: '/admin/roles', label: 'Admin Roles (RBAC)' },
      { to: '/admin/audit-logs', label: 'Audit Logs' },
      { to: '/admin/settings', label: 'Platform Settings' },
    ],
  },
]

export function PlatformShell({
  mode,
  title,
  children,
}: {
  mode: 'user' | 'admin'
  title: string
  children: ReactNode
}) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const groups = mode === 'admin' ? ADMIN_NAV_GROUPS : USER_NAV_GROUPS

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="brg-platform">
      <div className="brg-shell">
        <div
          className={`brg-drawer-overlay${drawerOpen ? ' is-open' : ''}`}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />

        <aside className={`brg-sidebar${mode === 'admin' ? ' is-admin' : ''}${drawerOpen ? ' is-open' : ''}`} aria-label={mode === 'admin' ? 'Admin Navigation' : 'Business Navigation'}>
          <div className="brg-sidebar-header">
            <Link to="/" className="brg-auth-brand" onClick={() => setDrawerOpen(false)}>
              <span style={{ fontFamily: 'var(--p-font-display)', fontSize: '1.05rem', letterSpacing: '0.08em', fontWeight: 700 }}>
                BOARDRANK
              </span>
            </Link>
            <span className="brg-sidebar-badge">{mode === 'admin' ? 'SUPER ADMIN' : 'BUSINESS'}</span>
          </div>

          <div style={{ flex: 1, paddingBottom: '1.5rem' }}>
            {groups.map((group) => (
              <div key={group.label} className="brg-nav-section">
                <div className="brg-nav-section-label">{group.label}</div>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) => `brg-nav-item${isActive ? ' is-active' : ''}`}
                  >
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </div>

          <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: 12 }}>
            <div style={{ fontWeight: 600, color: '#fff', marginBottom: 2 }}>{user?.fullName}</div>
            <div className="brg-mono" style={{ fontSize: 11, color: 'rgba(239,236,228,0.65)', marginBottom: '0.75rem', wordBreak: 'break-all' }}>
              {user?.email}
            </div>
            {user?.isAdmin && (
              <Link
                to={mode === 'admin' ? '/dashboard' : '/admin'}
                onClick={() => setDrawerOpen(false)}
                className="brg-btn brg-btn-secondary brg-btn-sm"
                style={{ width: '100%', marginBottom: '0.5rem' }}
              >
                {mode === 'admin' ? 'Switch to Business Panel' : 'Open Admin Console'}
              </Link>
            )}
            <button type="button" onClick={handleLogout} className="brg-btn brg-btn-accent brg-btn-sm" style={{ width: '100%' }}>
              Sign Out
            </button>
          </div>
        </aside>

        <div className="brg-shell-main">
          <header className="brg-topbar">
            <div className="brg-topbar-left">
              <button
                type="button"
                className="brg-btn brg-btn-secondary brg-btn-sm brg-mobile-menu-btn"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label="Toggle navigation menu"
              >
                Menu
              </button>
              <span className="brg-topbar-title">{title}</span>
            </div>

            <div className="brg-topbar-actions">
              <Link to="/dashboard/notifications" className="brg-btn brg-btn-secondary brg-btn-sm">
                Alerts ({user?.unreadNotifications || 0})
              </Link>
              <Link to="/" className="brg-btn brg-btn-secondary brg-btn-sm">
                Public Site ↗
              </Link>
            </div>
          </header>

          <main className="brg-content">{children}</main>
        </div>
      </div>
    </div>
  )
}
