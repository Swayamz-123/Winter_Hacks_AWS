import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import blanketRunLogo from '../assests/blanket_run.png';
import { WinterIllustration } from '../components/WinterIllustration';
import { useAuth } from '../features/auth/AuthContext';
import { AUTH_MODE } from '../features/auth/authService';
import { ApiError } from '../services/apiClient';
import { USER_ROLES, type UserRole } from '../types/domain';

const QUICK_ACCOUNTS: Array<{
  title: string;
  subtitle: string;
  userId: string;
  role: UserRole;
  accent: string;
}> = [
  {
    title: 'Administrator',
    subtitle: 'Command center & allocations',
    userId: 'admin-1',
    role: 'ADMIN',
    accent: 'quick-role-amber',
  },
  {
    title: 'Center Manager',
    subtitle: 'Donations & center stock',
    userId: 'mgr-1',
    role: 'CENTER_MANAGER',
    accent: 'quick-role-teal',
  },
  {
    title: 'Shelter Coordinator',
    subtitle: 'Demand & delivery receipts',
    userId: 'coord-1',
    role: 'SHELTER_COORDINATOR',
    accent: 'quick-role-indigo',
  },
  {
    title: 'Volunteer Driver',
    subtitle: 'Map pickups & deliveries',
    userId: 'vol-1',
    role: 'VOLUNTEER',
    accent: 'quick-role-green',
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
        <aside className="auth-brand-pane">
          <div className="stack-md">
            <div className="auth-logo-card">
              <img src={blanketRunLogo} alt="Blanket Run" className="auth-logo-img" />
            </div>
            <div>
              <h2>Coordinated Winter Relief</h2>
              <p>
                Connecting collection hubs, shelter coordinators, and volunteer drivers with
                real-time route visibility and verified deliveries.
              </p>
            </div>
            <ul className="auth-role-highlights">
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Dedicated workspaces for all 4 relief roles</span>
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Interactive Leaflet map &amp; conflict-free route claiming</span>
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Live DynamoDB Stream alerts &amp; S3 delivery proof</span>
              </li>
            </ul>
          </div>

          <WinterIllustration />
        </aside>

        <section className="auth-form-pane">
          <div className="card-header">
            <div className="card-title-row">
              <KeyRound size={20} aria-hidden="true" />
              <h1>Sign In</h1>
            </div>
            <span className="env-badge">
              <ShieldCheck size={12} aria-hidden="true" />
              {AUTH_MODE === 'cognito' ? 'Amazon Cognito' : 'Local Demo'}
            </span>
          </div>

          {AUTH_MODE === 'cognito' ? (
            <form onSubmit={handleCognitoSubmit} className="stack-md">
              <p className="muted-text">
                Enter your Blanket Run team credentials to open your role workspace. Your role is
                verified securely from your Cognito token.
              </p>
              <label className="field">
                <span className="field-label-row">
                  <Mail size={13} aria-hidden="true" /> Email Address
                </span>
                <input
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
                {isSubmitting ? 'Signing in...' : 'Sign In to Workspace'}
              </button>
            </form>
          ) : (
            <div className="stack-md">
              <p className="muted-text">
                Select a role workspace for quick local testing, or enter a custom account below.
              </p>

              <div className="quick-login-grid">
                {QUICK_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.userId}
                    type="button"
                    className={`quick-role-btn ${acct.accent}`}
                    disabled={isSubmitting}
                    onClick={() => void signInDev(acct.userId, acct.role)}
                  >
                    <span className="quick-role-title">{acct.title}</span>
                    <span className="quick-role-sub">{acct.subtitle}</span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleDevSubmit} className="inline-form">
                <div className="form-grid">
                  <label className="field">
                    <span>User ID</span>
                    <input
                      type="text"
                      required
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Role</span>
                    <select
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
                  {isSubmitting ? 'Signing in...' : 'Sign In with Custom ID'}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
