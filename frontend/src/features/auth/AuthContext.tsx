import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { getStoredToken, setStoredToken } from '../../services/apiClient';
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

  useEffect(() => {
    let active = true;

    async function hydrateUser() {
      if (!token) {
        setUser(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const res = await fetchCurrentUser();
        if (active) {
          setUser(res.user);
        }
      } catch {
        if (active) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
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
      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);
      await queryClient.invalidateQueries();
      return response.user;
    },
    [queryClient],
  );

  const loginWithCognito = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const response = await cognitoLoginRequest(email, password);
      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);
      await queryClient.invalidateQueries();
      return response.user;
    },
    [queryClient],
  );

  const logout = useCallback(() => {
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
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
