import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, setAccessToken } from '../services/api';

export type UserRole = 'ADMIN' | 'SECRETARIAT' | 'LEADER' | 'DELEGATE' | 'GUEST';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

type AuthState = {
  isReady: boolean;
  user: AuthUser | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setToken] = useState<string | null>(null);

  useEffect(() => {
    // MVP: không có persistence token ở localStorage; dùng refresh cookie nếu có
    (async () => {
      try {
        const r = await api.post('/api/auth/refresh', null, { withCredentials: true });
        const t = r.data?.data?.accessToken;
        if (t) {
          setAccessToken(t);
          setToken(t);
          const me = await api.get('/api/auth/me');
          setUser(me.data?.data ?? null);
        }
      } catch (_) {
        // ignore
      } finally {
        setIsReady(true);
      }
    })();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      isReady,
      user,
      accessToken,
      async login(email, password) {
        const r = await api.post('/api/auth/login', { email, password }, { withCredentials: true });
        const t = r.data?.data?.accessToken as string;
        const u = r.data?.data?.user as AuthUser;
        setAccessToken(t);
        setToken(t);
        setUser(u);
      },
      async logout() {
        await api.post('/api/auth/logout', null, { withCredentials: true });
        setAccessToken(null);
        setToken(null);
        setUser(null);
      }
    }),
    [accessToken, isReady, user]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used within AuthProvider');
  return v;
}

