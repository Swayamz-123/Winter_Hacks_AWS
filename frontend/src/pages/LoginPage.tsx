import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FestivePeek } from '../components/HolidayCheer';
import { TeamAvatarCluster, UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../features/auth/AuthContext';
import { AUTH_MODE } from '../features/auth/authService';
import { ApiError } from '../services/apiClient';
import { USER_ROLES, type UserRole } from '../types/domain';

const QUICK_ACCOUNTS: Array<{
  title: string;
  subtitle: string;
  userId: string;
  role: UserRole;
}> = [
  {
    title: 'Administrator',
    subtitle: 'Hubs, allocations, and audit log',
    userId: 'admin-1',
    role: 'ADMIN',
  },
  {
    title: 'Center Manager',
    subtitle: 'Donations and hub inventory',
    userId: 'mgr-1',
    role: 'CENTER_MANAGER',
  },
  {
    title: 'Shelter Coordinator',
    subtitle: 'Demand quantities and receipts',
    userId: 'coord-1',
    role: 'SHELTER_COORDINATOR',
  },
  {
    title: 'Volunteer Driver',
    subtitle: 'Open pickups and delivery proof',
    userId: 'vol-1',
    role: 'VOLUNTEER',
  },
];

export function LoginPage() {
  const { loginWithDevAccount, loginWithCognito } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: string } | null)?.from &&
    (location.state as { from?: string }).from !== '/login'
      ? ((location.state as { from?: string }).from ?? '/dashboard')
      : '/dashboard';

  const [userId, setUserId] = useState('admin-1');
  const [role, setRole] = useState<UserRole>('ADMIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function signInDev(targetUserId: string, targetRole: UserRole) {
    setError(null);
    setIsSubmitting(true);
    try {
      await loginWithDevAccount({
        userId: targetUserId,
        role: targetRole,
        email: `${targetUserId}@blanketrun.local`,
      });
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCognitoSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await loginWithCognito(email.trim(), password);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid email or password');
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDevSubmit(e: FormEvent) {
    e.preventDefault();
    void signInDev(userId.trim(), role);
  }

  return (
    <div className="page-container narrow-container">
      <div className="auth-split-layout">
        <aside className="auth-brand-pane" aria-label="Workspace roles summary">
          <div className="stack-md">
            <img
              src="/blanket-run-logo.png"
              alt="Blanket Run mascot logo"
              width={60}
              height={60}
              className="auth-logo-mark"
            />
            <h2 className="ts-title">Winter relief, one shared ledger</h2>
            <p>
              Sign in as an administrator, collection center manager, shelter coordinator, or
              volunteer driver to act on live inventory and routes.
            </p>
            <div style={{ marginTop: '0.25rem' }}>
              <TeamAvatarCluster
                names={['admin-1', 'mgr-1', 'coord-1', 'vol-1']}
                size={38}
                max={4}
              />
            </div>
          </div>
          <dl className="auth-facts">
            <div>
              <dt>Atomic allocation</dt>
              <dd>Inventory and demand update together in one transaction.</dd>
            </div>
            <div>
              <dt>Race-free pickup claims</dt>
              <dd>Versioned conditional writes prevent double dispatch.</dd>
            </div>
          </dl>
        </aside>

        <section className="auth-form-pane">
          <div className="auth-form-header">
            <h1 className="ts-title">Sign in</h1>
            <span className="auth-mode-note">
              {AUTH_MODE === 'cognito' ? 'Amazon Cognito' : 'Local demo mode'}
            </span>
          </div>

          {AUTH_MODE === 'cognito' ? (
            <form onSubmit={handleCognitoSubmit} className="stack-md">
              <p className="muted-text">
                Enter your Blanket Run credentials. Your workspace role is verified from your
                Cognito token.
              </p>
              <label className="field">
                <span className="field-label-row">
                  <Mail size={13} aria-hidden="true" /> Email address
                </span>
                <input
                  id="cognito-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@blanketrun.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label-row">
                  <Lock size={13} aria-hidden="true" /> Password
                </span>
                <div className="password-input-wrap">
                  <input
                    id="cognito-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>
              {error && (
                <div className="status-banner status-error" role="alert">
                  <span>{error}</span>
                </div>
              )}
              <button
                type="submit"
                className="primary-button button-lg"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Signing in...' : 'Sign in to workspace'}
              </button>
            </form>
          ) : (
            <div className="stack-md">
              <p className="muted-text">
                Choose a role workspace for local testing, or enter a custom account ID below.
              </p>

              <div className="quick-login-grid">
                {QUICK_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.userId}
                    type="button"
                    className="quick-role-btn festive-host"
                    disabled={isSubmitting}
                    onClick={() => void signInDev(acct.userId, acct.role)}
                  >
                    <FestivePeek seed={acct.userId} compact />
                    <UserAvatar
                      name={acct.userId}
                      role={acct.role}
                      size={38}
                      shape="squircle"
                      interactive
                    />
                    <span className="quick-role-copy">
                      <span className="quick-role-title">{acct.title}</span>
                      <span className="quick-role-sub">{acct.subtitle}</span>
                    </span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleDevSubmit} className="inline-form">
                <div className="form-grid">
                  <label className="field" htmlFor="dev-user-id">
                    <span>User ID</span>
                    <input
                      id="dev-user-id"
                      name="userId"
                      type="text"
                      required
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                    />
                  </label>
                  <label className="field" htmlFor="dev-role">
                    <span>Role</span>
                    <select
                      id="dev-role"
                      name="role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {error && (
                  <div className="status-banner status-error" role="alert">
                    <span>{error}</span>
                  </div>
                )}
                <button type="submit" className="secondary-button" disabled={isSubmitting}>
                  {isSubmitting ? 'Signing in...' : 'Sign in with custom ID'}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
