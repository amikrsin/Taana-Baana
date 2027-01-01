import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type UserRole = 'admin' | 'buyer' | 'vendor';

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  username: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  apiUnavailable: boolean;
  refreshSession: () => Promise<void>;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function homeRouteForRole(role: UserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'vendor') return '/vendor';
  return '/';
}

function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes('application/json');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiUnavailable, setApiUnavailable] = useState(false);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      });

      if (!isJsonResponse(response)) {
        setUser(null);
        setApiUnavailable(true);
        return;
      }

      setApiUnavailable(false);

      if (response.status === 401) {
        setUser(null);
        return;
      }

      if (!response.ok) {
        setUser(null);
        return;
      }

      const data = (await response.json()) as { user?: AuthUser };
      setUser(data.user ?? null);
    } catch {
      setUser(null);
      setApiUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (username: string, password: string): Promise<AuthUser> => {
    const response = await fetch('/api/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ username, password }),
    });

    if (!isJsonResponse(response)) {
      setApiUnavailable(true);
      throw new Error(
        'Worker API is not reachable in this preview. Run with Wrangler or open the deployed Worker URL.',
      );
    }

    setApiUnavailable(false);

    const data = (await response.json()) as { user?: AuthUser; error?: string };

    if (!response.ok || !data.user) {
      throw new Error(data.error ?? 'Sign-in failed. Please try again.');
    }

    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      });
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        apiUnavailable,
        refreshSession,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
