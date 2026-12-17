import { KeyRound, LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { AUTH_MODE } from '../features/auth/authService';
import { ApiError } from '../services/apiClient';
import { USER_ROLES, type UserRole } from '../types/domain';

const QUICK_ACCOUNTS: Array<{ label: string; userId: string; role: UserRole }> = [
  { label: 'Admin (admin-1)', userId: 'admin-1', role: 'ADMIN' },
  { label: 'Center Manager (mgr-1)', userId: 'mgr-1', role: 'CENTER_MANAGER' },
  { label: 'Shelter Coordinator (coord-1)', userId: 'coord-1', role: 'SHELTER_COORDINATOR' },
  { label: 'Volunteer (vol-1)', userId: 'vol-1', role: 'VOLUNTEER' },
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
      setError(err instanceof ApiError ? err.message : 'Cognito sign-in failed');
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
      <section className="card">
        <div className="card-header">
          <div className="card-title-row">
            <KeyRound size={20} aria-hidden="true" />
            <h1>Sign In to Blanket Run</h1>
          </div>
          <span className="env-badge">
            {AUTH_MODE === 'cognito' ? 'Amazon Cognito' : 'Dev Auth Mode'}
          </span>
        </div>

        {AUTH_MODE === 'cognito' ? (
          <form onSubmit={handleCognitoSubmit} className="stack-sm">
            <p className="muted-text">
              Sign in with your Amazon Cognito email and password. Your role group is verified
              from your Cognito ID token on the backend.
            </p>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                required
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
              {isSubmitting ? 'Signing in...' : 'Sign In with Cognito'}
            </button>
          </form>
        ) : (
          <>
            <p className="muted-text">
              Local development uses signed HMAC JWTs issued by{' '}
              <code>/api/v1/auth/dev-login</code>. In cloud deployments (
              <code>VITE_AUTH_MODE=cognito</code>), Amazon Cognito handles sign-in.
            </p>

            <div className="quick-login-grid">
              {QUICK_ACCOUNTS.map((acc) => (
                <button
                  key={acc.userId}
                  type="button"
                  className="refresh-button"
                  disabled={isSubmitting}
                  onClick={() => void signInDev(acc.userId, acc.role)}
                >
                  <LogIn size={14} aria-hidden="true" />
                  <span>{acc.label}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleDevSubmit} className="stack-sm">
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

              {error && (
                <div className="status-banner status-error" role="alert">
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className="primary-button" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
