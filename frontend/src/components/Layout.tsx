import { Boxes } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="brand-link">
            <Boxes size={22} aria-hidden="true" />
            <span>Winter Hacks AWS</span>
          </Link>
          <span className="env-badge">Docker Dev Foundation</span>
        </div>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}
