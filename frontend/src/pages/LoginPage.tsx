import { CheckCircle2, KeyRound, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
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
}> = [
  { title: 'Administrator', subtitle: 'Operations & allocations', userId: 'admin-1', role: 'ADMIN' },
  {
    title: 'Center Manager',
    subtitle: 'Donations & center stock',
    userId: 'mgr-1',
    role: 'CENTER_MANAGER',
  },
  {
    title: 'Shelter Coordinator',
    subtitle: 'Demand & delivery receipts',
    userId: 'coord-1',
    role: 'SHELTER_COORDINATOR',
  },
  {
    title: 'Volunteer Driver',
    subtitle: 'Map pickups & deliveries',
    userId: 'vol-1',
    role: 'VOLUNTEER',
  },
];

export function LoginPage() {
  const { loginWithDevAccount, loginWithCognito } = useAuth();
  const navigate = useNavigate();

  const [userId, setUserId] = useState('admin-1');
  const [role, setRole] = useState<UserRole>('ADMIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      navigate('/dashboard');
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
      navigate('/dashboard');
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
              <img
                src={blanketRunLogo}
                alt="Blanket Run"
                className="auth-logo-img"
              />
            </div>
            <div>
              <h2>Coordinated Winter Relief</h2>
              <p>
                Connecting community collection hubs, shelter coordinators, and volunteer drivers
                with real-time route visibility.
              </p>
            </div>
            <ul className="auth-role-highlights">
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Role-tailored workspaces for every team member</span>
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Live map-based pickup discovery and delivery confirmation</span>
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Automatic demand balancing and delivery alerts</span>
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
              {AUTH_MODE === 'cognito' ? 'Team Account' : 'Demo Workspace'}
            </span>
          </div>

          {AUTH_MODE === 'cognito' ? (
            <form onSubmit={handleCognitoSubmit} className="stack-md">
              <p className="muted-text">
                Enter your Blanket Run team credentials to access your role workspace.
              </p>
              <label className="field">
                <span>
                  <Mail size={13} aria-hidden="true" /> Email Address
                </span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@blanketrun.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field">
                <span>
                  <Lock size={13} aria-hidden="true" /> Password
                </span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && (
                <div className="status-banner status-error" role="alert">
                  <span>{error}</span>
                </div>
              )}
              <button type="submit" className="primary-button" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign In to Workspace'}
              </button>
            </form>
          ) : (
            <div className="stack-md">
              <p className="muted-text">
                Choose a role workspace for quick local access, or sign in with a custom user ID.
              </p>

              <div className="quick-login-grid">
                {QUICK_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.userId}
                    type="button"
                    className="quick-role-btn"
                    disabled={isSubmitting}
                    onClick={() => void signInDev(acc.userId, acc.role)}
                  >
                    <span className="quick-role-title">{acc.title}</span>
                    <span className="quick-role-sub">{acc.subtitle}</span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleDevSubmit} className="inline-form">
                <div className="form-grid">
                  <label className="field">
                    <span>User ID</span>
                    <input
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
                  {isSubmitting ? 'Signing in...' : 'Continue with Custom ID'}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
