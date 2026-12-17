import { ArrowRight, Boxes, Shield, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HealthStatusCard } from '../components/HealthStatusCard';
import { useAuth } from '../features/auth/AuthContext';

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="page-container">
      <section className="hero card">
        <h1>Blanket Run — Winter Relief Coordination</h1>
        <p>
          Inventory-consistent winter relief logistics powered by React, Express 5, and Amazon
          DynamoDB transactions. Built to keep stock accurate across concurrent volunteer claims
          and dynamic shelter demand changes.
        </p>

        <div className="hero-actions">
          {user ? (
            <Link to="/dashboard" className="primary-button">
              <span>Open {user.role} Dashboard</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : (
            <Link to="/login" className="primary-button">
              <span>Sign In with Role</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      </section>

      <div className="metrics-grid">
        <div className="card">
          <div className="card-title-row">
            <Boxes size={18} aria-hidden="true" />
            <h3>Inventory Accounting</h3>
          </div>
          <p className="muted-text">
            Tracks received, available, reserved, in-transit, distributed, and written-off stock
            without negative inventory.
          </p>
        </div>

        <div className="card">
          <div className="card-title-row">
            <Shield size={18} aria-hidden="true" />
            <h3>Atomic Transactions</h3>
          </div>
          <p className="muted-text">
            DynamoDB <code>TransactWriteItems</code> prevents double-claiming pickups and preserves
            collected bundles during reallocation.
          </p>
        </div>

        <div className="card">
          <div className="card-title-row">
            <Truck size={18} aria-hidden="true" />
            <h3>Haversine Matching</h3>
          </div>
          <p className="muted-text">
            Matches high-urgency shelter needs with nearby collection centers using explainable
            distance scoring.
          </p>
        </div>
      </div>

      <HealthStatusCard />
    </div>
  );
}
