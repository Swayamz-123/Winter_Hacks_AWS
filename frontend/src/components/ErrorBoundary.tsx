import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected UI error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Blanket Run UI error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="page-container narrow-container" style={{ paddingTop: '4rem' }}>
        <section className="card stack-md" role="alert">
          <div className="card-title-row">
            <AlertTriangle size={22} className="text-danger" aria-hidden="true" />
            <h1>Something went wrong</h1>
          </div>
          <p className="muted-text">{this.state.message}</p>
          <div className="inline-controls">
            <button
              type="button"
              className="primary-button"
              onClick={() => window.location.reload()}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reload Application</span>
            </button>
          </div>
        </section>
      </div>
    );
  }
}
