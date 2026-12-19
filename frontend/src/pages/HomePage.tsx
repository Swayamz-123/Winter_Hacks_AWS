import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  Cloud,
  Compass,
  GitBranch,
  Lock,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { WinterIllustration } from '../components/WinterIllustration';
import { useAuth } from '../features/auth/AuthContext';
import { useHealthCheck } from '../hooks/useHealthCheck';

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: PackageCheck,
    title: 'Log Donations',
    desc: 'Collection hubs record blankets, jackets, and sweaters in a balanced inventory ledger.',
  },
  {
    step: '02',
    icon: Compass,
    title: 'Match Demand',
    desc: 'Haversine scoring pairs urgent shelters with the nearest stocked hub—read-only until approved.',
  },
  {
    step: '03',
    icon: Truck,
    title: 'Race-Free Dispatch',
    desc: 'Volunteers claim routes atomically via DynamoDB conditional transactions. Zero double pickups.',
  },
  {
    step: '04',
    icon: Camera,
    title: 'Verify Delivery',
    desc: 'Private S3 proof of delivery and shelter coordinator receipt confirmation close the loop.',
  },
];

const AWS_SERVICES = [
  'Amplify Hosting',
  'API Gateway HTTP API',
  'AWS Lambda (Node 26)',
  'Amazon DynamoDB',
  'DynamoDB Streams',
  'Amazon Cognito',
  'Amazon S3',
  'SQS DLQ + CloudWatch',
];

export function HomePage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useHealthCheck();

  return (
    <div className="page-container home-page-stack">
      {/* Hero */}
      <section className="hero hero-card card">
        <div className="hero-ambient-glow" aria-hidden="true" />
        <div className="hero-grid">
          <div className="hero-copy">
            <div className="hero-eyebrow-row">
              <span className="hero-eyebrow">
                <Sparkles size={13} aria-hidden="true" />
                Winter Relief Logistics
              </span>
              <Link
                to="/status"
                className={`live-pill ${isError ? 'live-pill-err' : data ? 'live-pill-ok' : ''}`}
              >
                <span className="live-dot" aria-hidden="true" />
                <span>
                  {isLoading
                    ? 'Checking API...'
                    : isError
                      ? 'Service Degraded'
                      : 'All Systems Operational'}
                </span>
              </Link>
            </div>

            <h1>
              Warmth, where it&apos;s <span className="hero-highlight">needed most.</span>
            </h1>
            <p className="hero-subtitle">
              Turn donated winter essentials into verified shelter deliveries—with strict stock
              invariants, dynamic mid-route reallocation, and conflict-free volunteer claims powered
              by Amazon DynamoDB transactions.
            </p>

            <div className="hero-actions">
              {user ? (
                <Link to="/dashboard" className="primary-button button-lg">
                  <span>Open Workspace</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/login" className="primary-button button-lg">
                  <span>Sign In to Coordinate</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              )}
              <Link to="/status" className="secondary-button button-lg">
                <Activity size={16} aria-hidden="true" />
                <span>Live System Status</span>
              </Link>
            </div>

            <div className="hero-trust-row">
              <span>
                <CheckCircle2 size={14} aria-hidden="true" /> Zero negative stock
              </span>
              <span>
                <CheckCircle2 size={14} aria-hidden="true" /> Atomic volunteer claims
              </span>
              <span>
                <CheckCircle2 size={14} aria-hidden="true" /> 4 RBAC role dashboards
              </span>
            </div>
          </div>

          <div className="hero-illustration-wrap">
            <div className="hero-illustration-frame">
              <WinterIllustration />
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="stack-md">
        <div className="section-heading">
          <span className="section-kicker">End-to-End Coordination</span>
          <h2>From donation pile to confirmed doorstep delivery</h2>
        </div>

        <div className="workflow-grid">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.step} className="workflow-card card">
                <div className="workflow-card-top">
                  <div className="feature-icon-box">
                    <Icon size={18} aria-hidden="true" />
                  </div>
                  <span className="workflow-step-num">{item.step}</span>
                </div>
                <h3>{item.title}</h3>
                <p className="muted-text">{item.desc}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* Hard Engineering Problems */}
      <section className="stack-md">
        <div className="section-heading">
          <span className="section-kicker">Solved for Real-World Scale</span>
          <h2>Built around the hard part of relief logistics</h2>
        </div>

        <div className="pillars-grid">
          <article className="pillar-card card">
            <div className="feature-icon-box icon-amber">
              <Lock size={19} aria-hidden="true" />
            </div>
            <h3>Strict Inventory Invariant</h3>
            <p className="muted-text">
              Every hub tracks <code>totalReceived = available + reserved + inTransit + distributed + writtenOff</code>{' '}
              inside single atomic writes—overselling and negative stock are impossible.
            </p>
          </article>

          <article className="pillar-card card">
            <div className="feature-icon-box icon-teal">
              <ShieldCheck size={19} aria-hidden="true" />
            </div>
            <h3>Concurrency-Safe Claims</h3>
            <p className="muted-text">
              When volunteers click Claim simultaneously, DynamoDB conditional expressions guarantee
              exactly one winner while every duplicate retry gets a clean conflict or replay.
            </p>
          </article>

          <article className="pillar-card card">
            <div className="feature-icon-box icon-navy">
              <GitBranch size={19} aria-hidden="true" />
            </div>
            <h3>Dynamic Mid-Route Reallocation</h3>
            <p className="muted-text">
              When a shelter lowers demand, Blanket Run flags over-allocated bundles, protects
              in-transit stock, and lets admins atomically split or reassign uncollected pickups.
            </p>
          </article>
        </div>
      </section>

      {/* AWS Architecture Strip */}
      <section className="aws-strip card">
        <div className="aws-strip-header">
          <div className="card-title-row">
            <Cloud size={18} aria-hidden="true" />
            <h3>Powered by AWS Serverless Architecture</h3>
          </div>
          <span className="muted-text">Region: ap-south-1 (Mumbai)</span>
        </div>
        <div className="chip-cloud">
          {AWS_SERVICES.map((svc) => (
            <span key={svc} className="aws-chip">
              {svc}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
