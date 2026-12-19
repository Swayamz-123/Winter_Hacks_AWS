import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ApiError, getStoredToken, setStoredToken } from '../../services/apiClient';
import type { AuthUser } from '../../types/domain';
import {
  cognitoLoginRequest,
  type DevLoginPayload,
  devLoginRequest,
  fetchCurrentUser,
} from './authService';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  loginWithDevAccount: (payload: DevLoginPayload) => Promise<AuthUser>;
  loginWithCognito: (email: string, password: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const hydratedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    async function hydrateUser() {
      if (!token) {
        hydratedTokenRef.current = null;
        setUser(null);
        setIsLoading(false);
        return;
      }

      if (hydratedTokenRef.current === token) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const res = await fetchCurrentUser();
        if (active) {
          hydratedTokenRef.current = token;
          setUser(res.user);
        }
      } catch (err) {
        if (active) {
          const isAuthFailure =
            err instanceof ApiError && (err.status === 401 || err.status === 403);
          if (isAuthFailure || !getStoredToken()) {
            hydratedTokenRef.current = null;
            setStoredToken(null);
            setToken(null);
            setUser(null);
          }
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void hydrateUser();
    return () => {
      active = false;
    };
  }, [token]);

  const loginWithDevAccount = useCallback(
    async (payload: DevLoginPayload): Promise<AuthUser> => {
      const response = await devLoginRequest(payload);
      queryClient.clear();
      hydratedTokenRef.current = response.token;
      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);
      setIsLoading(false);
      return response.user;
    },
    [queryClient],
  );

  const loginWithCognito = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const response = await cognitoLoginRequest(email, password);
      queryClient.clear();
      hydratedTokenRef.current = response.token;
      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);
      setIsLoading(false);
      return response.user;
    },
    [queryClient],
  );

  const logout = useCallback(() => {
    hydratedTokenRef.current = null;
    setStoredToken(null);
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        loginWithDevAccount,
        loginWithCognito,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
