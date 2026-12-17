import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="page-container">
      <section className="card">
        <h1>Page Not Found</h1>
        <p>The requested route does not exist.</p>
        <Link to="/" className="back-link">
          Return Home
        </Link>
      </section>
    </div>
  );
}
