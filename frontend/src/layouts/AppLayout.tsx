import { Activity, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import blanketRunLogo from '../assests/blanket_run.png';
import { useAuth } from '../features/auth/AuthContext';
import { NotificationBell } from '../features/notifications/NotificationBell';

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  CENTER_MANAGER: 'Center Manager',
  SHELTER_COORDINATOR: 'Shelter Coordinator',
  VOLUNTEER: 'Volunteer',
};

const ROLE_CHIP_CLASS: Record<string, string> = {
  ADMIN: 'role-dot-amber',
  CENTER_MANAGER: 'role-dot-teal',
  SHELTER_COORDINATOR: 'role-dot-indigo',
  VOLUNTEER: 'role-dot-green',
};

function getInitials(nameOrEmail: string): string {
  const clean = nameOrEmail.split('@')[0]?.trim() ?? 'U';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const menuOpen = openForPath === location.pathname;
  const closeMenu = () => setOpenForPath(null);
  const toggleMenu = () =>
    setOpenForPath((prev) => (prev === location.pathname ? null : location.pathname));

  const displayName = user?.name ?? user?.email ?? user?.userId ?? '';

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="app-header">
        <div className="app-header-inner">
          <div className="header-left">
            <Link to="/" className="brand-link" aria-label="Blanket Run Home">
              <img
                src={blanketRunLogo}
                alt="Blanket Run — Warmth, where it's needed"
                className="brand-logo-img"
              />
            </Link>
            <nav className="header-nav desktop-only" aria-label="Primary navigation">
              {user && (
                <Link
                  to="/dashboard"
                  className={
                    location.pathname.startsWith('/dashboard')
                      ? 'nav-link nav-link-active'
                      : 'nav-link'
                  }
                >
                  <LayoutDashboard size={15} aria-hidden="true" />
                  <span>Workspace</span>
                </Link>
              )}
              <Link
                to="/status"
                className={
                  location.pathname.startsWith('/status')
                    ? 'nav-link nav-link-active'
                    : 'nav-link'
                }
              >
                <Activity size={15} aria-hidden="true" />
                <span>Status</span>
              </Link>
            </nav>
          </div>

          <div className="header-right desktop-only">
            {user ? (
              <>
                <NotificationBell />
                <span className="role-pill" title={`${displayName} (${user.role})`}>
                  <span
                    className={`avatar-chip ${ROLE_CHIP_CLASS[user.role] ?? 'role-dot-teal'}`}
                    aria-hidden="true"
                  >
                    {getInitials(displayName)}
                  </span>
                  <span className="role-pill-text">
                    <span className="role-pill-name">{displayName.split('@')[0]}</span>
                    <span className="role-pill-sep">·</span>
                    <span className="role-pill-role">{ROLE_LABELS[user.role] ?? user.role}</span>
                  </span>
                </span>
                <button type="button" className="refresh-button" onClick={logout}>
                  <LogOut size={15} aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <Link to="/login" className="primary-button">
                Sign In
              </Link>
            )}
          </div>

          <div className="mobile-header-actions">
            {user && <NotificationBell />}
            <button
              type="button"
              className="menu-toggle-btn"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              onClick={toggleMenu}
            >
              {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="mobile-nav-menu" aria-label="Mobile navigation">
            {user && (
              <Link
                to="/dashboard"
                className={
                  location.pathname.startsWith('/dashboard')
                    ? 'nav-link nav-link-active'
                    : 'nav-link'
                }
                onClick={closeMenu}
              >
                <LayoutDashboard size={16} aria-hidden="true" />
                <span>Workspace</span>
              </Link>
            )}
            <Link
              to="/status"
              className={
                location.pathname.startsWith('/status') ? 'nav-link nav-link-active' : 'nav-link'
              }
              onClick={closeMenu}
            >
              <Activity size={16} aria-hidden="true" />
              <span>Service Status</span>
            </Link>
            {user ? (
              <>
                <span className="role-pill mobile-role-pill" title={user.email ?? user.userId}>
                  <span
                    className={`avatar-chip ${ROLE_CHIP_CLASS[user.role] ?? 'role-dot-teal'}`}
                    aria-hidden="true"
                  >
                    {getInitials(displayName)}
                  </span>
                  <span>
                    {displayName} · {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                </span>
                <button
                  type="button"
                  className="refresh-button mobile-signout-btn"
                  onClick={() => {
                    closeMenu();
                    logout();
                  }}
                >
                  <LogOut size={15} aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="primary-button mobile-signin-btn"
                onClick={closeMenu}
              >
                Sign In
              </Link>
            )}
          </nav>
        )}
      </header>

      <main id="main-content" className="app-main">
        {children}
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <div className="footer-brand">
            <strong>Blanket Run</strong>
            <span className="footer-sep">·</span>
            <span>Warmth, where it&apos;s needed most</span>
          </div>
          <div className="footer-meta">
            <span>Built on AWS Serverless (Amplify · API Gateway · Lambda · DynamoDB · S3)</span>
            <Link to="/status" className="footer-link">
              System Status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
