import { Activity, Boxes, LogOut, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { NotificationBell } from '../features/notifications/NotificationBell';

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="header-left">
            <Link to="/" className="brand-link">
              <Boxes size={22} aria-hidden="true" />
              <span>Blanket Run</span>
            </Link>
            <nav className="header-nav" aria-label="Primary navigation">
              {user && (
                <Link
                  to="/dashboard"
                  className={
                    location.pathname.startsWith('/dashboard')
                      ? 'nav-link nav-link-active'
                      : 'nav-link'
                  }
                >
                  Dashboard
                </Link>
              )}
              <Link
                to="/status"
                className={
                  location.pathname === '/status'
                    ? 'nav-link nav-link-active'
                    : 'nav-link'
                }
              >
                <Activity size={14} aria-hidden="true" />
                <span>System Health</span>
              </Link>
            </nav>
          </div>

          <div className="header-right">
            {user ? (
              <>
                <NotificationBell />
                <span className="role-pill">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    {user.userId} ({user.role})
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
        </div>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}
