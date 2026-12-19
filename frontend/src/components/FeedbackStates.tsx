import { AlertCircle, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon" aria-hidden="true">
        {icon}
      </div>
      <h3>{title}</h3>
      <p className="muted-text">{description}</p>
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="status-banner status-error error-state-row" role="alert">
      <div className="error-state-content">
        <AlertCircle size={18} aria-hidden="true" />
        <div>
          <strong>{title}</strong>
          {message && <div className="error-state-detail">{message}</div>}
        </div>
      </div>
      {onRetry && (
        <button type="button" className="refresh-button" onClick={onRetry}>
          <RefreshCw size={13} aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function SkeletonMetrics({ count = 5 }: { count?: number }) {
  return (
    <div className="metrics-grid" aria-busy="true" aria-label="Loading metrics">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="metric-card">
          <div className="skeleton skeleton-sm" style={{ width: '58%' }} />
          <div className="skeleton skeleton-lg" style={{ width: '42%', marginTop: '0.55rem' }} />
          <div className="skeleton skeleton-sm" style={{ width: '72%', marginTop: '0.4rem' }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="stack-sm" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton skeleton-row" />
      ))}
    </div>
  );
}
