import { HealthStatusCard } from '../components/HealthStatusCard';

export function HomePage() {
  return (
    <div className="page-container">
      <section className="hero">
        <h1>Full-Stack Development Foundation</h1>
        <p>
          Generic React, TypeScript, Vite, Express 5, and Docker Compose starter
          ready for any Winter Hacks AWS problem statement.
        </p>
      </section>

      <HealthStatusCard />
    </div>
  );
}
