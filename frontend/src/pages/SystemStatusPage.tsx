import { HealthStatusCard } from '../components/HealthStatusCard';

export function SystemStatusPage() {
  return (
    <div className="page-container narrow-container">
      <div className="page-heading-block">
        <h1 className="ts-title">Service status</h1>
        <p className="muted-text">
          Live availability check for Blanket Run coordination services.
        </p>
      </div>
      <HealthStatusCard />
    </div>
  );
}
