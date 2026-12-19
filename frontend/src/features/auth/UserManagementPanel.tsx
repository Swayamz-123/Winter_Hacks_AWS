import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Eye, EyeOff, RefreshCw, UserPlus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { TeamAvatarCluster, UserAvatar } from '../../components/UserAvatar';
import { ApiError } from '../../services/apiClient';
import { USER_ROLES, type UserRole } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import {
  assignCognitoUserRole,
  AUTH_MODE,
  createCognitoUser,
  listCognitoUsers,
} from './authService';

export function UserManagementPanel() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('VOLUNTEER');

  const usersQuery = useQuery({
    queryKey: queryKeys.cognitoUsers,
    queryFn: listCognitoUsers,
    enabled: AUTH_MODE === 'cognito',
  });

  const pwChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
  };
  const pwValid = pwChecks.length && pwChecks.upper && pwChecks.lower && pwChecks.digit;

  const createMutation = useMutation({
    mutationFn: () =>
      createCognitoUser({
        email: email.trim(),
        password,
        role,
        ...(name.trim() ? { name: name.trim() } : {}),
      }),
    onSuccess: async (res) => {
      setEmail('');
      setName('');
      setPassword('');
      pushToast({
        tone: 'success',
        title: 'User Created',
        message: `${res.user.email} added to ${res.user.groups[0] ?? role}.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cognitoUsers });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'User creation failed',
        message: err instanceof ApiError ? err.message : 'Unable to create Cognito user.',
      });
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ username, newRole }: { username: string; newRole: UserRole }) =>
      assignCognitoUserRole(username, newRole),
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Role Updated',
        message: `Updated role for ${res.username} to ${res.role}.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cognitoUsers });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Role update failed',
        message: err instanceof ApiError ? err.message : 'Failed to update role.',
      });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pwValid) {
      pushToast({
        tone: 'warning',
        message: 'Password must be 8+ characters with uppercase, lowercase, and a number.',
      });
      return;
    }
    createMutation.mutate();
  }

  async function copyUserId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      pushToast({ tone: 'success', message: `Copied User ID (${id.slice(0, 12)}…)` });
    } catch {
      pushToast({ tone: 'info', title: 'User ID', message: id });
    }
  }

  if (AUTH_MODE !== 'cognito') {
    return (
      <section className="card">
        <div className="card-title-row">
          <Users size={18} aria-hidden="true" />
          <h2>Team Access &amp; Role Management</h2>
        </div>
        <p className="muted-text">
          Running in local demo mode. Switch roles anytime from the sign-in screen using any quick
          demo role account. When deployed with Amazon Cognito, this panel lets admins create users
          and manage role groups live.
        </p>
        <div style={{ marginTop: '0.85rem' }}>
          <TeamAvatarCluster names={['admin-1', 'mgr-1', 'coord-1', 'vol-1']} size={36} />
        </div>
      </section>
    );
  }

  const users = usersQuery.data?.users ?? [];

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div className="card-title-row">
          <Users size={18} aria-hidden="true" />
          <h2>Team Access &amp; Role Management</h2>
        </div>
        <button
          type="button"
          className="refresh-button"
          onClick={() => void usersQuery.refetch()}
          disabled={usersQuery.isFetching}
        >
          <RefreshCw
            size={14}
            className={usersQuery.isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      <p className="muted-text">
        Provision Amazon Cognito users for each Blanket Run role and link their User IDs to
        collection centers and shelters.
      </p>

      <form onSubmit={handleSubmit} className="inline-form" style={{ marginTop: 0 }}>
        <div className="form-grid">
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              placeholder="manager@blanketrun.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Name (optional)</span>
            <input
              type="text"
              placeholder="Asha Verma"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <div className="password-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Min 8 chars, A-z & 0-9"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="password-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
          <label className="field">
            <span>Role Group</span>
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        </div>

        {password.length > 0 && (
          <div className="pw-rules" aria-live="polite">
            <span className={pwChecks.length ? 'pw-ok' : 'pw-miss'}>
              <Check size={12} aria-hidden="true" /> 8+ chars
            </span>
            <span className={pwChecks.upper ? 'pw-ok' : 'pw-miss'}>
              <Check size={12} aria-hidden="true" /> Uppercase
            </span>
            <span className={pwChecks.lower ? 'pw-ok' : 'pw-miss'}>
              <Check size={12} aria-hidden="true" /> Lowercase
            </span>
            <span className={pwChecks.digit ? 'pw-ok' : 'pw-miss'}>
              <Check size={12} aria-hidden="true" /> Number
            </span>
          </div>
        )}

        <div className="form-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={createMutation.isPending || (password.length > 0 && !pwValid)}
          >
            <UserPlus size={15} aria-hidden="true" />
            <span>{createMutation.isPending ? 'Creating...' : 'Create User'}</span>
          </button>
        </div>
      </form>

      {usersQuery.isError ? (
        <ErrorState
          title="Unable to load Cognito users"
          message={usersQuery.error instanceof Error ? usersQuery.error.message : undefined}
          onRetry={() => void usersQuery.refetch()}
        />
      ) : usersQuery.isLoading ? (
        <SkeletonRows rows={3} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users size={26} />}
          title="No users found"
          description="Create your first team member using the form above."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">User ID (sub)</th>
                <th scope="col">Current Role</th>
                <th scope="col">Assign Role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const userId = u.sub ?? u.username;
                const assignedRole = USER_ROLES.find((r) => u.groups.includes(r));
                return (
                  <tr key={u.username}>
                    <td>
                      <div className="actor-chip">
                        <UserAvatar
                          name={u.email ?? u.username}
                          role={assignedRole}
                          size={28}
                          interactive
                        />
                        <div>
                          <strong>{u.email ?? u.username}</strong>
                          {u.name && <div className="muted-text">{u.name}</div>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="inline-controls">
                        <code>{userId.slice(0, 14)}…</code>
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() => void copyUserId(userId)}
                          title="Copy full User ID"
                        >
                          <Copy size={12} aria-hidden="true" />
                          <span>Copy</span>
                        </button>
                      </div>
                    </td>
                    <td>
                      {assignedRole ? (
                        <StatusBadge status={assignedRole} />
                      ) : (
                        <span className="status-badge badge-gray">Unassigned</span>
                      )}
                    </td>
                    <td>
                      <select
                        aria-label={`Change role for ${u.email ?? u.username}`}
                        value={assignedRole ?? ''}
                        disabled={roleMutation.isPending}
                        onChange={(e) => {
                          const next = e.target.value as UserRole | '';
                          if (!next) return;
                          roleMutation.mutate({ username: u.username, newRole: next });
                        }}
                      >
                        {!assignedRole && <option value="">Select role...</option>}
                        {USER_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
