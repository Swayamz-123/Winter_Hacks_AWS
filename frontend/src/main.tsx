import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@winkfold/avatars/styles.css';
import { WinkfoldProvider } from '@winkfold/avatars';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ToastContext';
import { AuthProvider } from './features/auth/AuthContext';
import 'leaflet/dist/leaflet.css';
import './styles/taste-flow.css';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 10_000,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <WinkfoldProvider embedStyles={false}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthProvider>
              <HashRouter>
                <App />
              </HashRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </WinkfoldProvider>
    </ErrorBoundary>
  </StrictMode>,
);
