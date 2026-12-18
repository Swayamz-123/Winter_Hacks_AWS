import { LayoutDashboard, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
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

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const menuOpen = openForPath === location.pathname;
  const closeMenu = () => setOpenForPath(null);
  const toggleMenu = () =>
    setOpenForPath((prev) => (prev === location.pathname ? null : location.pathname));

  return (
    <div className="app-shell">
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
            {user && (
              <nav className="header-nav desktop-only" aria-label="Primary navigation">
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
              </nav>
            )}
          </div>

          <div className="header-right desktop-only">
            {user ? (
              <>
                <NotificationBell />
                <span className="role-pill" title={user.email ?? user.userId}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    {user.name ?? user.email ?? user.userId} ·{' '}
                    {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                </span>
                <button
                  type="button"
                  className="refresh-button"
                  onClick={logout}
                >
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
            {user ? (
              <>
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
                <span className="role-pill mobile-role-pill" title={user.email ?? user.userId}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    {user.name ?? user.email ?? user.userId} ·{' '}
                    {ROLE_LABELS[user.role] ?? user.role}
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
      <main className="app-main">{children}</main>
    </div>
  );
}
