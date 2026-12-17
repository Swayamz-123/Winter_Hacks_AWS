import { HealthStatusCard } from '../components/HealthStatusCard';

export function SystemStatusPage() {
  return (
    <div className="page-container">
      <div className="hero">
        <h1>System Health &amp; API Status</h1>
        <p>Live backend health check against the configured Express 5 &amp; DynamoDB API.</p>
      </div>
      <HealthStatusCard />
    </div>
  );
}
