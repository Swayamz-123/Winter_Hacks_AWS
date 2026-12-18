import { HealthStatusCard } from '../components/HealthStatusCard';

export function SystemStatusPage() {
  return (
    <div className="page-container">
      <div className="hero">
        <h1>Service Status</h1>
        <p>Live availability check for Blanket Run coordination services.</p>
      </div>
      <HealthStatusCard />
    </div>
  );
}
