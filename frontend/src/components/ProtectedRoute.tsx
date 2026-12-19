import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import type { UserRole } from '../types/domain';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="page-container">
        <section className="card route-loading-card" aria-busy="true">
          <div className="skeleton skeleton-lg" style={{ width: '28%' }} />
          <p className="status-text" style={{ marginTop: '0.5rem' }}>
            Verifying your session...
          </p>
          <div className="skeleton skeleton-row" style={{ marginTop: '1rem' }} />
        </section>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="page-container">
        <section className="card" role="alert">
          <h2>Access Restricted</h2>
          <p className="muted-text">
            Your current role (<strong>{user.role}</strong>) does not have permission to view this
            section.
          </p>
        </section>
      </div>
    );
  }

  return <>{children}</>;
}
