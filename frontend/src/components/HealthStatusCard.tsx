import { Activity, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useHealthCheck } from '../hooks/useHealthCheck';
import { API_BASE_URL } from '../services/apiClient';

export function HealthStatusCard() {
  const { data, isLoading, isError, error, refetch, isFetching } =
    useHealthCheck();

  return (
    <section className="card" aria-label="Backend API health status">
      <div className="card-header">
        <div className="card-title-row">
          <Activity size={20} aria-hidden="true" />
          <h2>Backend Health Check</h2>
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

      <p className="endpoint-text">
        Target: <code>{API_BASE_URL}/health</code>
      </p>

      {isLoading && <p className="status-text">Checking backend status...</p>}

      {isError && (
        <div className="status-banner status-error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>
            Unable to reach backend:{' '}
            {error instanceof Error ? error.message : 'Unknown error'}
          </span>
        </div>
      )}

      {data && (
        <div className="status-banner status-ok">
          <CheckCircle2 size={18} aria-hidden="true" />
          <div>
            <strong>Status: {data.status}</strong>
            <div className="meta-row">
              <span>Service: {data.service}</span>
              <span>Timestamp: {data.timestamp}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
