import { RefreshCw } from 'lucide-react';
import { useHealthCheck } from '../hooks/useHealthCheck';
import { FestivePeek } from './HolidayCheer';

export function HealthStatusCard() {
  const { data, isLoading, isError, error, refetch, isFetching } = useHealthCheck();

  return (
    <section className="card stack-md festive-host" aria-label="Service health status">
      <FestivePeek kind="gift" slot="right" seed="status-card" />
      <div className="card-header">
        <div>
          <h2>Platform availability</h2>
          <p className="muted-text">Live check against the Blanket Run API health endpoint.</p>
        </div>
        <button
          type="button"
          className="refresh-button"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw
            size={14}
            className={isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>{isFetching ? 'Checking...' : 'Check now'}</span>
        </button>
      </div>

      {isLoading && (
        <div className="stack-sm" aria-busy="true">
          <div className="skeleton skeleton-row" />
        </div>
      )}

      {isError && (
        <div className="status-banner status-error" role="alert">
          <span>
            Service currently unreachable:{' '}
            {error instanceof Error ? error.message : 'Unknown error'}
          </span>
        </div>
      )}

      {data && (
        <div className="status-banner status-ok">
          <div>
            <strong>All core API services operational</strong>
            <div className="meta-row tabular-nums">
              <span>Service: <code>{data.service}</code></span>
              <span>Status: <strong>{data.status}</strong></span>
              <span>Checked: {new Date(data.timestamp).toLocaleTimeString()}</span>
            </div>
          </div>
        </div>
      )}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Component</th>
              <th scope="col">Configuration</th>
              <th scope="col">State</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>API Gateway + Lambda</strong></td>
              <td>Node.js 26 serverless Express 5 API</td>
              <td>
                <span className={`status-badge ${isError ? 'badge-red' : 'badge-green'}`}>
                  {isError ? 'Offline' : data ? 'Live' : 'Checking'}
                </span>
              </td>
            </tr>
            <tr>
              <td><strong>Amazon DynamoDB</strong></td>
              <td>6 tables, GSIs, conditional atomic transactions</td>
              <td><span className="status-badge badge-blue">Managed</span></td>
            </tr>
            <tr>
              <td><strong>Cognito + Private S3</strong></td>
              <td>Role-based JWT auth and presigned proof URLs</td>
              <td><span className="status-badge badge-purple">Protected</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
