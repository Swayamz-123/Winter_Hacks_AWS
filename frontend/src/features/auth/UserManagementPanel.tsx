import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw, UserPlus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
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
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('VOLUNTEER');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const usersQuery = useQuery({
    queryKey: queryKeys.cognitoUsers,
    queryFn: listCognitoUsers,
    enabled: AUTH_MODE === 'cognito',
  });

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
      setFeedback({
        type: 'ok',
        text: `Created ${res.user.email} in role ${res.user.groups[0] ?? role} (ID: ${res.user.sub ?? res.user.username}).`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cognitoUsers });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create Cognito user',
      });
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ username, newRole }: { username: string; newRole: UserRole }) =>
      assignCognitoUserRole(username, newRole),
    onSuccess: async (res) => {
      setFeedback({
        type: 'ok',
        text: `Updated role for ${res.username} to ${res.role}.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cognitoUsers });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to update role',
      });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    createMutation.mutate();
  }

  async function copyUserId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setFeedback({ type: 'ok', text: `Copied User ID: ${id}` });
    } catch {
      setFeedback({ type: 'err', text: `User ID: ${id}` });
    }
  }

  if (AUTH_MODE !== 'cognito') {
    return (
      <section className="card">
        <div className="card-title-row">
          <Users size={18} aria-hidden="true" />
          <h2>User &amp; Role Management</h2>
        </div>
        <p className="muted-text">
          Running in local <code>AUTH_MODE=dev</code>. Use any user ID (e.g.{' '}
          <code>mgr-1</code>, <code>coord-1</code>, <code>vol-1</code>) on{' '}
          <code>/#/login</code>. When deployed with <code>VITE_AUTH_MODE=cognito</code>, this
          panel manages Amazon Cognito users and role groups directly.
        </p>
      </section>
    );
  }

  const users = usersQuery.data?.users ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Users size={18} aria-hidden="true" />
          <h2>Cognito User &amp; Role Management</h2>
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
        Create accounts for each Blanket Run role and copy a manager/coordinator&apos;s User ID
        (<code>sub</code>) when assigning centers or shelters.
      </p>

      <form onSubmit={handleSubmit} className="inline-form">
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
            <span>Password (8+ chars, A-z + 0-9)</span>
            <input
              type="password"
              required
              minLength={8}
              placeholder="StrongPass123"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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

        <div className="form-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={createMutation.isPending}
          >
            <UserPlus size={15} aria-hidden="true" />
            <span>{createMutation.isPending ? 'Creating...' : 'Create User'}</span>
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`status-banner ${feedback.type === 'ok' ? 'status-ok' : 'status-error'}`}
          role="status"
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {usersQuery.isLoading ? (
        <p className="status-text">Loading Cognito users...</p>
      ) : users.length === 0 ? (
        <p className="muted-text">No users found in Cognito User Pool.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>User ID (sub)</th>
                <th>Role Group</th>
                <th>Change Role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const userId = u.sub ?? u.username;
                const currentRole = (USER_ROLES.find((r) => u.groups.includes(r)) ??
                  'VOLUNTEER') as UserRole;
                return (
                  <tr key={u.username}>
                    <td>
                      <strong>{u.email ?? u.username}</strong>
                      {u.name && <div className="muted-text">{u.name}</div>}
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
                          <span>Copy ID</span>
                        </button>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={currentRole} />
                    </td>
                    <td>
                      <select
                        aria-label={`Change role for ${u.email ?? u.username}`}
                        value={currentRole}
                        disabled={roleMutation.isPending}
                        onChange={(e) =>
                          roleMutation.mutate({
                            username: u.username,
                            newRole: e.target.value as UserRole,
                          })
                        }
                      >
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
