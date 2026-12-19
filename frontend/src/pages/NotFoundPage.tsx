import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="page-container narrow-container">
      <section className="not-found-block">
        <h1 className="ts-title">Page not found</h1>
        <p className="muted-text">
          We couldn&apos;t find the route you asked for. Head back to Blanket Run to continue
          coordinating deliveries.
        </p>
        <div className="hero-cta-row">
          <Link to="/" className="primary-button">
            Return home
          </Link>
          <Link to="/dashboard" className="ghost-button">
            Open workspace
          </Link>
        </div>
      </section>
    </div>
  );
}
