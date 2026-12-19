import { LogOut, Menu, Snowflake, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SnowLayer } from '../components/HolidayCheer';
import { useToast } from '../components/ToastContext';
import { UserAvatar } from '../components/UserAvatar';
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
  const { pushToast } = useToast();
  const location = useLocation();
  const [openForPath, setOpenForPath] = useState<string | null>(null);

  const [snowEnabled, setSnowEnabled] = useState(true);
  const [blizzard, setBlizzard] = useState(false);

  const logoTapTimestampsRef = useRef<number[]>([]);
  const blizzardTimeoutRef = useRef<number | null>(null);

  const menuOpen = openForPath === location.pathname;
  const closeMenu = () => setOpenForPath(null);
  const toggleMenu = () =>
    setOpenForPath((prev) => (prev === location.pathname ? null : location.pathname));

  const triggerBlizzard = useCallback((durationMs = 5500) => {
    setBlizzard(true);
    if (blizzardTimeoutRef.current) {
      window.clearTimeout(blizzardTimeoutRef.current);
    }
    blizzardTimeoutRef.current = window.setTimeout(() => {
      setBlizzard(false);
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (blizzardTimeoutRef.current) window.clearTimeout(blizzardTimeoutRef.current);
    };
  }, []);

  function handleBrandClick() {
    const now = Date.now();
    const recent = [...logoTapTimestampsRef.current.filter((t) => now - t < 1800), now];
    logoTapTimestampsRef.current = recent;

    if (recent.length >= 3) {
      logoTapTimestampsRef.current = [];
      setSnowEnabled(true);
      triggerBlizzard(5500);
      pushToast({
        tone: 'success',
        title: 'Winter flurry unlocked',
        message: 'Hover over cards and buttons to pop hidden Santa caps and gifts.',
      });
    }
  }

  const displayName = user?.name ?? user?.email ?? user?.userId ?? '';

  return (
    <div className="app-shell">
      <SnowLayer enabled={snowEnabled} blizzard={blizzard} />

      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="app-header">
        <div className="app-header-inner">
          <Link
            to="/"
            rel="home"
            className="brand-wordmark"
            aria-label="Blanket Run Home"
            onClick={handleBrandClick}
          >
            <img
              src="/blanket-run-logo.png"
              alt=""
              width={36}
              height={36}
              className="brand-logo-mark"
            />
            <span>
              Blanket <span className="brand-wordmark-accent">Run</span>
            </span>
          </Link>

          <nav className="header-nav desktop-only" aria-label="Primary navigation">
            <Link
              to="/"
              className={location.pathname === '/' ? 'nav-link nav-link-active' : 'nav-link'}
            >
              Overview
            </Link>
            {user && (
              <Link
                to="/dashboard"
                className={
                  location.pathname.startsWith('/dashboard')
                    ? 'nav-link nav-link-active'
                    : 'nav-link'
                }
              >
                Workspace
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
              Status
            </Link>
          </nav>

          <div className="header-right desktop-only">
            {user ? (
              <>
                <NotificationBell />
                <span className="role-pill" title={`${displayName} (${user.role})`}>
                  <UserAvatar name={displayName} role={user.role} size={26} interactive />
                  <span className="role-pill-text">
                    <span className="role-pill-name">{displayName.split('@')[0]}</span>
                    <span className="role-pill-sep" aria-hidden="true">·</span>
                    <span className="role-pill-role">{ROLE_LABELS[user.role] ?? user.role}</span>
                  </span>
                </span>
                <button type="button" className="ghost-button header-signout-btn" onClick={logout}>
                  <LogOut size={15} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <Link to="/login" className="primary-button">
                Sign in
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
              {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="mobile-nav-menu" aria-label="Mobile navigation">
            <Link
              to="/"
              className={location.pathname === '/' ? 'nav-link nav-link-active' : 'nav-link'}
              onClick={closeMenu}
            >
              Overview
            </Link>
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
                Workspace
              </Link>
            )}
            <Link
              to="/status"
              className={
                location.pathname.startsWith('/status') ? 'nav-link nav-link-active' : 'nav-link'
              }
              onClick={closeMenu}
            >
              Service status
            </Link>
            {user ? (
              <>
                <span className="role-pill mobile-role-pill" title={user.email ?? user.userId}>
                  <UserAvatar name={displayName} role={user.role} size={26} interactive />
                  <span>
                    {displayName} · {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                </span>
                <button
                  type="button"
                  className="ghost-button mobile-signout-btn"
                  onClick={() => {
                    closeMenu();
                    logout();
                  }}
                >
                  <LogOut size={15} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="primary-button mobile-signin-btn"
                onClick={closeMenu}
              >
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={location.pathname === '/' ? 'app-main-home' : 'app-main'}
      >
        {children}
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <div className="footer-brand">
            <img
              src="/blanket-run-logo.png"
              alt=""
              width={24}
              height={24}
              className="footer-logo-mark"
            />
            <strong>Blanket Run</strong>
            <span className="footer-sep" aria-hidden="true">·</span>
            <span>Warmth, where it&apos;s needed.</span>
          </div>
          <div className="footer-meta">
            <button
              type="button"
              className="footer-utility-btn"
              onClick={() => setSnowEnabled((prev) => !prev)}
            >
              <Snowflake size={14} aria-hidden="true" />
              <span>{snowEnabled ? 'Pause snow' : 'Let it snow'}</span>
            </button>
            <Link to="/status" className="footer-link">
              Service status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
