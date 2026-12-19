import { Activity, AlertCircle, CheckCircle2, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import { useHealthCheck } from '../hooks/useHealthCheck';

export function HealthStatusCard() {
  const { data, isLoading, isError, error, refetch, isFetching } = useHealthCheck();

  return (
    <section className="card stack-md" aria-label="Service health status">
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
            size={15}
            className={isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>{isFetching ? 'Checking...' : 'Check Now'}</span>
        </button>
      </div>

      {isLoading && (
        <div className="stack-sm" aria-busy="true">
          <div className="skeleton skeleton-row" />
        </div>
      )}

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
          <CheckCircle2 size={20} aria-hidden="true" />
          <div>
            <strong>All core API services operational</strong>
            <div className="meta-row">
              <span>Service: <code>{data.service}</code></span>
              <span>Status: <strong>{data.status}</strong></span>
              <span>Checked: {new Date(data.timestamp).toLocaleTimeString()}</span>
            </div>
          </div>
        </div>
      )}

      <div className="status-component-grid">
        <div className="status-component-card">
          <Activity size={16} aria-hidden="true" />
          <div>
            <strong>API Gateway + Lambda</strong>
            <p className="muted-text">Node.js 26 serverless Express 5 API</p>
          </div>
          <span className={`status-badge ${isError ? 'badge-red' : 'badge-green'}`}>
            {isError ? 'Offline' : 'Live'}
          </span>
        </div>
        <div className="status-component-card">
          <Database size={16} aria-hidden="true" />
          <div>
            <strong>Amazon DynamoDB</strong>
            <p className="muted-text">6 tables · 9 GSIs · Atomic Transactions</p>
          </div>
          <span className="status-badge badge-blue">Managed</span>
        </div>
        <div className="status-component-card">
          <ShieldCheck size={16} aria-hidden="true" />
          <div>
            <strong>Cognito + Private S3</strong>
            <p className="muted-text">Role-based JWT auth &amp; presigned proof URLs</p>
          </div>
          <span className="status-badge badge-purple">Protected</span>
        </div>
      </div>
    </section>
  );
}
