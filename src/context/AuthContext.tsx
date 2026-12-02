import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'error' | 'info';
}

interface AuthContextValue {
  user: SessionUser | null;
  permissions: string[];
  adminClaimed: boolean;
  authLoading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  toasts: ToastItem[];
  notify: (title: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  claimAdmin: (payload: { password: string; name?: string; email?: string }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasPermission: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return window.localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('theme', theme);
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    apiRequest<{ adminClaimed: boolean }>('/auth/status')
      .then((res) => setAdminClaimed(res.adminClaimed))
      .catch(() => setAdminClaimed(false))
      .finally(() => setAuthLoading(false));
  }, []);

  const claimAdmin = useCallback(
    async (payload: { password: string; name?: string; email?: string }) => {
      const res = await apiRequest<{ token: string; user: SessionUser; permissions: string[] }>(
        '/auth/claim',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setAuthToken(res.token);
      setUser(res.user);
      setPermissions(res.permissions);
      setAdminClaimed(true);
      notify(`Workspace claimed and signed in as ${res.user.name}`);
    },
    [notify]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: SessionUser; permissions: string[] }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setAuthToken(res.token);
      setUser(res.user);
      setPermissions(res.permissions);
      notify(`Signed in as ${res.user.name} (${res.user.role})`);
    },
    [notify]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setPermissions([]);
    notify('Signed out cleanly', 'info');
  }, [notify]);

  const hasPermission = useCallback(
    (moduleKey: string) => permissions.includes('*') || permissions.includes(moduleKey),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        adminClaimed,
        authLoading,
        theme,
        toggleTheme,
        toasts,
        notify,
        dismissToast,
        claimAdmin,
        login,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
