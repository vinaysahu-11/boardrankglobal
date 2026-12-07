import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  footerMarkup,
  headerMarkup,
  mainMarkup,
  modalMarkup,
  topChromeMarkup,
} from './components/LegacyMarkup'
import TaxonomyBook from './components/TaxonomyBook'
import BRGIntro from './components/intro/BRGIntro'
import { AdminRoute, ProtectedRoute } from './components/platform/RouteGuards'
import { LoadingBlock } from './components/platform/UiPrimitives'
import { AuthProvider } from './context/AuthContext'
import './styles/platform.css'

const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'))

const DashboardOverviewPage = lazy(() => import('./pages/dashboard/DashboardOverviewPage'))
const BusinessesListPage = lazy(() => import('./pages/dashboard/BusinessesListPage'))
const BusinessFormPage = lazy(() => import('./pages/dashboard/BusinessFormPage'))
const BusinessDetailPage = lazy(() => import('./pages/dashboard/BusinessDetailPage'))
const MyRankingsPage = lazy(() => import('./pages/dashboard/MyRankingsPage'))
const AuctionMarketplacePage = lazy(() => import('./pages/dashboard/AuctionMarketplacePage'))
const AuctionDetailPage = lazy(() => import('./pages/dashboard/AuctionDetailPage'))
const MyBidsPage = lazy(() => import('./pages/dashboard/MyBidsPage'))
const CampaignsPage = lazy(() => import('./pages/dashboard/CampaignsPage'))
const SponsorshipsPage = lazy(() => import('./pages/dashboard/SponsorshipsPage'))
const PaymentsPage = lazy(() => import('./pages/dashboard/PaymentsPage'))
const InvoicesPage = lazy(() => import('./pages/dashboard/InvoicesPage'))
const BusinessAnalyticsPage = lazy(() => import('./pages/dashboard/BusinessAnalyticsPage'))
const TeamManagementPage = lazy(() => import('./pages/dashboard/TeamManagementPage'))
const NotificationsPage = lazy(() => import('./pages/dashboard/NotificationsPage'))
const UserSettingsPage = lazy(() => import('./pages/dashboard/UserSettingsPage'))

const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'))
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage'))
const AdminBusinessesPage = lazy(() => import('./pages/admin/AdminBusinessesPage'))
const AdminVerificationsPage = lazy(() => import('./pages/admin/AdminVerificationsPage'))
const AdminTaxonomyPage = lazy(() => import('./pages/admin/AdminTaxonomyPage'))
const AdminAuctionsPage = lazy(() => import('./pages/admin/AdminAuctionsPage'))
const AdminCreateAuctionPage = lazy(() => import('./pages/admin/AdminCreateAuctionPage'))
const AdminBidsPage = lazy(() => import('./pages/admin/AdminBidsPage'))
const AdminRankingsPage = lazy(() => import('./pages/admin/AdminRankingsPage'))
const AdminSponsorshipsPage = lazy(() => import('./pages/admin/AdminSponsorshipsPage'))
const AdminFinancePage = lazy(() => import('./pages/admin/AdminFinancePage'))
const AdminRefundsPage = lazy(() => import('./pages/admin/AdminRefundsPage'))
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'))
const AdminReportsPage = lazy(() => import('./pages/admin/AdminReportsPage'))
const AdminContentPage = lazy(() => import('./pages/admin/AdminContentPage'))
const AdminRolesPage = lazy(() => import('./pages/admin/AdminRolesPage'))
const AdminAuditLogsPage = lazy(() => import('./pages/admin/AdminAuditLogsPage'))
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminSettingsPage'))

function loadLegacyScript(src: string, reload = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      if (!reload) {
        resolve()
        return
      }
      existing.remove()
    }

    const script = document.createElement('script')
    script.src = src
    script.async = false
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.body.appendChild(script)
  })
}

function HomePage() {
  const navigate = useNavigate()
  const [taxonomyTarget, setTaxonomyTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    let cancelled = false

    const target = document.getElementById('taxonomy-book-root')
    if (target) setTaxonomyTarget(target)

    const onNavClick = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null
      const loginLink = el?.closest('.btn-nav-login') as HTMLAnchorElement | null
      if (loginLink) {
        event.preventDefault()
        navigate('/login')
      }
    }
    document.addEventListener('click', onNavClick)

    const initializeLegacyInteractions = async () => {
      await loadLegacyScript('/js/geospatial-globe.js', false)
      if (cancelled) return
      const alreadyLoadedMain = Boolean(document.querySelector('script[src="/js/main.js"]'))
      await loadLegacyScript('/js/main.js', alreadyLoadedMain)
      if (cancelled) return
    }

    void initializeLegacyInteractions()
    return () => {
      cancelled = true
      document.removeEventListener('click', onNavClick)
      document.body.classList.remove('modal-open', 'drawer-open')
    }
  }, [navigate])

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: topChromeMarkup }} />
      <div dangerouslySetInnerHTML={{ __html: headerMarkup }} />
      <div dangerouslySetInnerHTML={{ __html: mainMarkup }} />
      <div dangerouslySetInnerHTML={{ __html: footerMarkup }} />
      <div dangerouslySetInnerHTML={{ __html: modalMarkup }} />
      {taxonomyTarget && createPortal(<TaxonomyBook />, taxonomyTarget)}
    </>
  )
}

function RouteFallback() {
  return (
    <div className="brg-platform" style={{ padding: '3rem 1.5rem' }}>
      <LoadingBlock label="Loading BOARDRANK module..." />
    </div>
  )
}

function AppShell() {
  const location = useLocation()
  const [showIntro, setShowIntro] = useState(() => location.pathname === '/')
  const [introBlocking, setIntroBlocking] = useState(() => location.pathname === '/')
  const [homepageReady, setHomepageReady] = useState(() => location.pathname !== '/')
  const homepage = useRef<HTMLDivElement>(null)
  const handoffTimer = useRef<number | null>(null)
  const focusAfterRelease = useRef(false)

  const isHomeRoute = location.pathname === '/'
  const effectiveBlocking = isHomeRoute && introBlocking

  useLayoutEffect(() => {
    if (homepage.current) homepage.current.inert = effectiveBlocking
    if (isHomeRoute && !introBlocking && focusAfterRelease.current) {
      const heading = document.querySelector<HTMLElement>('.hero-headline')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
      focusAfterRelease.current = false
    }
  }, [effectiveBlocking, introBlocking, showIntro, isHomeRoute])

  useEffect(() => () => {
    if (handoffTimer.current !== null) window.clearTimeout(handoffTimer.current)
  }, [])

  const completeIntro = () => {
    setHomepageReady(true)
    setIntroBlocking(false)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      focusAfterRelease.current = true
      setShowIntro(false)
      return
    }

    if (handoffTimer.current !== null) window.clearTimeout(handoffTimer.current)
    handoffTimer.current = window.setTimeout(() => {
      focusAfterRelease.current = true
      setShowIntro(false)
    }, 800)
  }

  useEffect(() => {
    if (!isHomeRoute) return
    let previousScrollY = window.scrollY

    const handleScroll = () => {
      const header = document.querySelector<HTMLElement>('.brg-header')
      if (!header) return

      const currentScrollY = window.scrollY
      header.style.transition = 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)'

      if (
        currentScrollY <= 30
        || document.body.classList.contains('drawer-open')
        || document.body.classList.contains('modal-open')
      ) {
        header.style.transform = 'translateY(0)'
      } else if (currentScrollY - previousScrollY > 2) {
        header.style.transform = 'translateY(-100%)'
      } else if (previousScrollY - currentScrollY > 2) {
        header.style.transform = 'translateY(0)'
      }

      previousScrollY = currentScrollY
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [isHomeRoute])

  return (
    <>
      <div ref={homepage} aria-hidden={effectiveBlocking}>
        {(homepageReady || !isHomeRoute) && (
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* PUBLIC */}
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              {/* BUSINESS USER DASHBOARD */}
              <Route path="/dashboard" element={<ProtectedRoute><DashboardOverviewPage /></ProtectedRoute>} />
              <Route path="/dashboard/businesses" element={<ProtectedRoute><BusinessesListPage /></ProtectedRoute>} />
              <Route path="/dashboard/businesses/new" element={<ProtectedRoute><BusinessFormPage /></ProtectedRoute>} />
              <Route path="/dashboard/businesses/:id" element={<ProtectedRoute><BusinessDetailPage /></ProtectedRoute>} />
              <Route path="/dashboard/rankings" element={<ProtectedRoute><MyRankingsPage /></ProtectedRoute>} />
              <Route path="/dashboard/auctions" element={<ProtectedRoute><AuctionMarketplacePage /></ProtectedRoute>} />
              <Route path="/dashboard/auctions/:id" element={<ProtectedRoute><AuctionDetailPage /></ProtectedRoute>} />
              <Route path="/dashboard/bids" element={<ProtectedRoute><MyBidsPage /></ProtectedRoute>} />
              <Route path="/dashboard/campaigns" element={<ProtectedRoute><CampaignsPage /></ProtectedRoute>} />
              <Route path="/dashboard/sponsorships" element={<ProtectedRoute><SponsorshipsPage /></ProtectedRoute>} />
              <Route path="/dashboard/payments" element={<ProtectedRoute><PaymentsPage /></ProtectedRoute>} />
              <Route path="/dashboard/invoices" element={<ProtectedRoute><InvoicesPage /></ProtectedRoute>} />
              <Route path="/dashboard/analytics" element={<ProtectedRoute><BusinessAnalyticsPage /></ProtectedRoute>} />
              <Route path="/dashboard/team" element={<ProtectedRoute><TeamManagementPage /></ProtectedRoute>} />
              <Route path="/dashboard/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
              <Route path="/dashboard/settings" element={<ProtectedRoute><UserSettingsPage /></ProtectedRoute>} />

              {/* SUPER ADMIN PANEL */}
              <Route path="/admin" element={<AdminRoute><AdminOverviewPage /></AdminRoute>} />
              <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
              <Route path="/admin/businesses" element={<AdminRoute><AdminBusinessesPage /></AdminRoute>} />
              <Route path="/admin/verifications" element={<AdminRoute><AdminVerificationsPage /></AdminRoute>} />
              <Route path="/admin/industries" element={<AdminRoute><AdminTaxonomyPage defaultLevel="industries" /></AdminRoute>} />
              <Route path="/admin/categories" element={<AdminRoute><AdminTaxonomyPage defaultLevel="categories" /></AdminRoute>} />
              <Route path="/admin/auctions" element={<AdminRoute><AdminAuctionsPage /></AdminRoute>} />
              <Route path="/admin/auctions/create" element={<AdminRoute><AdminCreateAuctionPage /></AdminRoute>} />
              <Route path="/admin/bids" element={<AdminRoute><AdminBidsPage /></AdminRoute>} />
              <Route path="/admin/rankings" element={<AdminRoute><AdminRankingsPage /></AdminRoute>} />
              <Route path="/admin/sponsorships" element={<AdminRoute><AdminSponsorshipsPage /></AdminRoute>} />
              <Route path="/admin/payments" element={<AdminRoute><AdminFinancePage /></AdminRoute>} />
              <Route path="/admin/refunds" element={<AdminRoute><AdminRefundsPage /></AdminRoute>} />
              <Route path="/admin/analytics" element={<AdminRoute><AdminAnalyticsPage /></AdminRoute>} />
              <Route path="/admin/reports" element={<AdminRoute><AdminReportsPage /></AdminRoute>} />
              <Route path="/admin/content" element={<AdminRoute><AdminContentPage /></AdminRoute>} />
              <Route path="/admin/roles" element={<AdminRoute><AdminRolesPage /></AdminRoute>} />
              <Route path="/admin/audit-logs" element={<AdminRoute><AdminAuditLogsPage /></AdminRoute>} />
              <Route path="/admin/settings" element={<AdminRoute><AdminSettingsPage /></AdminRoute>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        )}
      </div>
      {isHomeRoute && showIntro && (
        <div className={`brg-intro-overlay${introBlocking ? '' : ' is-departing'}`} aria-hidden={!introBlocking}>
          <BRGIntro onComplete={completeIntro} />
        </div>
      )}
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  )
}
