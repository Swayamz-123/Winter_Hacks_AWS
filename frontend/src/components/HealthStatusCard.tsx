import { Activity, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useHealthCheck } from '../hooks/useHealthCheck';

export function HealthStatusCard() {
  const { data, isLoading, isError, error, refetch, isFetching } =
    useHealthCheck();

  return (
    <section className="card" aria-label="Service health status">
      <div className="card-header">
        <div className="card-title-row">
          <Activity size={20} aria-hidden="true" />
          <h2>Platform Availability</h2>
        </div>
        <button
          type="button"
          className="refresh-button"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw
            size={16}
            className={isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>{isFetching ? 'Checking...' : 'Refresh'}</span>
        </button>
      </div>

      {isLoading && <p className="status-text">Checking platform availability...</p>}

      {isError && (
        <div className="status-banner status-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>
            Service currently unreachable:{' '}
            {error instanceof Error ? error.message : 'Unknown error'}
          </span>
        </div>
      )}

      {data && (
        <div className="status-banner status-ok">
          <CheckCircle2 size={18} aria-hidden="true" />
          <div>
            <strong>All systems operational</strong>
            <div className="meta-row">
              <span>Last checked: {new Date(data.timestamp).toLocaleTimeString()}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
