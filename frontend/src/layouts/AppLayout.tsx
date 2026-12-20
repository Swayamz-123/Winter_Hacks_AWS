import { LogOut, Menu, Snowflake, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CloudNavbarEdge } from '../components/CloudNavbarEdge';
import { SnowLayer, SnowProvider, useSnow } from '../components/HolidayCheer';
import { useToast } from '../components/ToastContext';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../features/auth/AuthContext';
import { NotificationBell } from '../features/notifications/NotificationBell';
import { useHealthCheck } from '../hooks/useHealthCheck';
import {
  getDefaultTabForRole,
  ROLE_LABELS,
  WORKSPACE_NAV_BY_ROLE,
} from './navigation';

function BrandMark({
  inverse = false,
  onClick,
}: {
  inverse?: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      to="/"
      className={`brand-wordmark ${inverse ? 'brand-wordmark-inverse' : ''}`}
      aria-label="Blanket Run Home"
      onClick={onClick}
    >
      <img
        src="/blanket-run-logo.png"
        alt=""
        width={38}
        height={38}
        className="brand-logo-mark"
      />
      <span>
        Blanket{' '}
        <span className={inverse ? 'brand-wordmark-accent' : 'brand-wordmark-accent-dark'}>
          Run
        </span>
      </span>
    </Link>
  );
}

function useLogoBlizzard() {
  const { triggerBlizzard } = useSnow();
  const { pushToast } = useToast();
  const tapsRef = useRef<number[]>([]);

  return function handleBrandClick() {
    const now = Date.now();
    const recent = [...tapsRef.current.filter((t) => now - t < 1800), now];
    tapsRef.current = recent;
    if (recent.length >= 3) {
      tapsRef.current = [];
      triggerBlizzard(5500);
      pushToast({
        tone: 'success',
        title: 'Winter flurry unlocked',
        message: 'Hover over cards and buttons to pop winter caps and gifts.',
      });
    }
  };
}

function PublicLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { snowEnabled, toggleSnow } = useSnow();
  const handleBrandClick = useLogoBlizzard();
  const location = useLocation();
  const isHome = location.pathname === '/';
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    if (!isHome) return;
    function onScroll() {
      setPastHero(window.scrollY > 420);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHome]);

  const useDarkNav = isHome && !pastHero;

  return (
    <div className="public-shell">
      <SnowLayer variant="light" positioning="fixed" count={38} />

      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header
        className={`public-header public-header-cloud ${useDarkNav ? '' : 'public-header-light'}`}
      >
        <CloudNavbarEdge variant={useDarkNav ? 'dark' : 'light'} animated={snowEnabled} />
        <div className="public-header-inner">
          <BrandMark inverse={useDarkNav} onClick={handleBrandClick} />

          <div className="nav-pill-group" role="navigation" aria-label="Primary navigation">
            <Link
              to="/"
              className={`nav-link ${location.pathname === '/' ? 'nav-link-active' : ''}`}
            >
              Overview
            </Link>
            <Link
              to="/status"
              className={`nav-link ${location.pathname === '/status' ? 'nav-link-active' : ''}`}
            >
              Status
            </Link>
          </div>

          <div className="public-nav-actions">
            <button
              type="button"
              className={`snow-toggle-btn ${useDarkNav ? '' : 'snow-toggle-btn-light'}`}
              onClick={toggleSnow}
              aria-pressed={snowEnabled}
              title={snowEnabled ? 'Pause snowfall' : 'Enable snowfall'}
            >
              <Snowflake size={13} aria-hidden="true" />
              <span className="snow-toggle-label">{snowEnabled ? 'Snow on' : 'Snow off'}</span>
            </button>
            <Link
              to={user ? '/dashboard' : '/login'}
              className={useDarkNav ? 'warm-button' : 'primary-button'}
              style={{ height: '34px' }}
            >
              {user ? 'Open Workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className={`public-main ${isHome ? 'public-main-home' : ''}`}>
        {children}
      </main>

      <footer className="public-footer">
        <div className="public-footer-inner">
          <div className="footer-brand">
            <img
              src="/blanket-run-logo.png"
              alt=""
              width={22}
              height={22}
              className="footer-logo-mark"
            />
            <strong>Blanket Run</strong>
            <span className="footer-sep" aria-hidden="true">
              ·
            </span>
            <span>Warmth, where it&apos;s needed.</span>
          </div>
          <div className="footer-links">
            <button
              type="button"
              className="snow-toggle-btn snow-toggle-btn-light"
              onClick={toggleSnow}
            >
              <Snowflake size={13} aria-hidden="true" />
              <span>{snowEnabled ? 'Pause snow' : 'Let it snow'}</span>
            </button>
            <Link to="/status" className="footer-link">
              Service status
            </Link>
            <Link to={user ? '/dashboard' : '/login'} className="footer-link">
              {user ? 'Workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { snowEnabled, toggleSnow } = useSnow();
  const handleBrandClick = useLogoBlizzard();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { data: health, isError: healthError } = useHealthCheck();

  if (!user) {
    return <PublicLayout>{children}</PublicLayout>;
  }

  const navItems = WORKSPACE_NAV_BY_ROLE[user.role];
  const defaultTab = getDefaultTabForRole(user.role);
  const rawTab = searchParams.get('tab');
  const activeTab = navItems.some((i) => i.id === rawTab) ? rawTab! : defaultTab;
  const activeItem = navItems.find((i) => i.id === activeTab) ?? navItems[0];
  const displayName = user.name ?? user.email ?? user.userId;

  function selectTab(tabId: string) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', tabId);
        return next;
      },
      { replace: false },
    );
    setSidebarOpen(false);
  }

  const sections: Array<{ name: string; items: typeof navItems }> = [];
  for (const item of navItems) {
    const sectionName = item.section ?? 'Workspace';
    const existing = sections.find((s) => s.name === sectionName);
    if (existing) {
      existing.items.push(item);
    } else {
      sections.push({ name: sectionName, items: [item] });
    }
  }

  return (
    <div className="workspace-shell">
      <SnowLayer variant="light" positioning="fixed" count={32} />

      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`app-sidebar ${sidebarOpen ? 'app-sidebar-open' : ''}`}
        aria-label="Workspace navigation"
      >
        <SnowLayer variant="dark" positioning="absolute" count={26} />

        <div className="sidebar-top">
          <BrandMark inverse onClick={handleBrandClick} />
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section, sIdx) => (
            <div key={section.name}>
              {sIdx > 0 && <div className="sidebar-divider" />}
              <div className="sidebar-section-label">{section.name}</div>
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectTab(item.id)}
                  >
                    <span className="sidebar-link-inner">
                      <Icon size={16} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}

          <div className="sidebar-divider" />
          <div className="sidebar-section-label">System</div>
          <Link to="/" className="sidebar-link" onClick={() => setSidebarOpen(false)}>
            <span className="sidebar-link-inner">
              <span>Home</span>
            </span>
          </Link>
          <Link to="/status" className="sidebar-link" onClick={() => setSidebarOpen(false)}>
            <span className="sidebar-link-inner">
              <span>Service Status</span>
            </span>
          </Link>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" title={`${displayName} (${ROLE_LABELS[user.role]})`}>
            <UserAvatar name={displayName} role={user.role} size={32} shape="squircle" />
            <div className="sidebar-user-meta">
              <span className="sidebar-user-name">{displayName.split('@')[0]}</span>
              <span className="sidebar-user-role">{ROLE_LABELS[user.role]}</span>
            </div>
          </div>
          <div className="sidebar-footer-actions">
            <button
              type="button"
              className="sidebar-signout"
              onClick={toggleSnow}
              aria-pressed={snowEnabled}
            >
              <Snowflake size={13} aria-hidden="true" />
              <span>{snowEnabled ? 'Snow' : 'Off'}</span>
            </button>
            <button type="button" className="sidebar-signout" onClick={logout}>
              <LogOut size={13} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="workspace-body">
        <header className="workspace-header">
          <div className="workspace-header-left">
            <button
              type="button"
              className="menu-toggle-btn"
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <div className="breadcrumb" aria-label="Breadcrumb">
              <span className="breadcrumb-root">{ROLE_LABELS[user.role]}</span>
              <span className="breadcrumb-sep" aria-hidden="true">
                /
              </span>
              <span className="breadcrumb-current">{activeItem?.label ?? 'Overview'}</span>
            </div>
          </div>

          <div className="workspace-header-right">
            <span className="sync-pill" role="status">
              <span
                className={`sync-dot ${healthError ? 'sync-dot-err' : health ? 'sync-dot-ok' : ''}`}
                aria-hidden="true"
              />
              <span>{healthError ? 'Offline' : health ? 'Synced' : 'Checking'}</span>
            </span>
            <NotificationBell />
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="workspace-main">
          {children}
        </main>
      </div>
    </div>
  );
}

function AppLayoutInner({ children }: { children: ReactNode }) {
  const location = useLocation();
  if (location.pathname.startsWith('/dashboard')) {
    return <WorkspaceLayout>{children}</WorkspaceLayout>;
  }
  return <PublicLayout>{children}</PublicLayout>;
}

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SnowProvider>
      <AppLayoutInner>{children}</AppLayoutInner>
    </SnowProvider>
  );
}
