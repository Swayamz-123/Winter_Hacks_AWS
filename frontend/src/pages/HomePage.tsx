import { AlertCircle, ArrowRight, CheckCircle2, Compass, PackageCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import blanketRunLogo from '../assests/blanket_run.png';
import { WinterIllustration } from '../components/WinterIllustration';
import { useAuth } from '../features/auth/AuthContext';
import { useHealthCheck } from '../hooks/useHealthCheck';

export function HomePage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useHealthCheck();

  return (
    <div className="page-container">
      <section className="hero hero-card card">
        <div className="hero-grid">
          <div>
            <span className="hero-eyebrow">Winter Relief Logistics</span>
            <h1>Warmth, where it&apos;s needed most.</h1>
            <p>
              Coordinate winter donations from collection hubs to high-urgency shelters with
              accurate stock tracking, smart route matching, and live volunteer pickup dispatch.
            </p>

            <div className="hero-actions">
              {user ? (
                <Link to="/dashboard" className="primary-button">
                  <span>Open Workspace</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/login" className="primary-button">
                  <span>Sign In to Coordinate</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
              <Link to="/status" className="secondary-button">
                <span>Check Service Status</span>
              </Link>
            </div>
          </div>

          <div className="hero-illustration-wrap">
            <WinterIllustration />
          </div>
        </div>
      </section>

      <div className="metrics-grid">
        <div className="card">
          <div className="card-title-row">
            <PackageCheck size={18} aria-hidden="true" />
            <h3>Accurate Stock Ledger</h3>
          </div>
          <p className="muted-text">
            Tracks donated, available, reserved, in-transit, and delivered winter essentials in
            real time without overselling.
          </p>
        </div>

        <div className="card">
          <div className="card-title-row">
            <ShieldCheck size={18} aria-hidden="true" />
            <h3>Conflict-Free Pickups</h3>
          </div>
          <p className="muted-text">
            Every volunteer claim is verified instantly so two drivers never dispatch for the
            same bundle, while collected supplies remain protected.
          </p>
        </div>

        <div className="card">
          <div className="card-title-row">
            <Compass size={18} aria-hidden="true" />
            <h3>Map-First Dispatch</h3>
          </div>
          <p className="muted-text">
            Pairs urgent shelter demand with the nearest stocked centers and lets volunteers
            discover routes directly on an interactive map.
          </p>
        </div>
      </div>

      <div className="home-footer-logo">
        <img
          src={blanketRunLogo}
          alt="Blanket Run — Warmth, where it's needed"
          className="home-footer-logo-img"
        />
      </div>

      <Link
        to="/status"
        className={`health-corner-badge ${isError ? 'health-corner-error' : data ? 'health-corner-ok' : ''}`}
        title={
          isError
            ? 'Service unreachable — view status'
            : data
              ? 'All systems operational'
              : 'Checking status...'
        }
        aria-label={
          isError
            ? 'Service unreachable'
            : data
              ? 'Service healthy'
              : 'Checking service status'
        }
      >
        {isLoading ? (
          <RefreshCw size={15} className="spin" aria-hidden="true" />
        ) : isError ? (
          <AlertCircle size={15} aria-hidden="true" />
        ) : (
          <CheckCircle2 size={15} aria-hidden="true" />
        )}
      </Link>
    </div>
  );
}
