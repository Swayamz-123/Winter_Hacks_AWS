import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="page-container narrow-container">
      <section className="card empty-state" style={{ marginTop: '2rem', padding: '3rem 1.5rem' }}>
        <div className="empty-state-icon" aria-hidden="true">
          <Compass size={32} />
        </div>
        <span className="hero-eyebrow">Error 404</span>
        <h1>Route Not Found</h1>
        <p className="muted-text">
          We couldn&apos;t find the page you were looking for. Head back to Blanket Run to keep
          coordinating deliveries.
        </p>
        <div className="hero-actions" style={{ justifyContent: 'center' }}>
          <Link to="/" className="primary-button">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Return Home</span>
          </Link>
          <Link to="/dashboard" className="refresh-button">
            Open Workspace
          </Link>
        </div>
      </section>
    </div>
  );
}
