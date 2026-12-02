import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface CompanySettings {
  company_name: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  tax_number: string;
  tax_rate_pct: number;
  currency_symbol: string;
  default_print_format: 'A4' | '80mm' | '58mm';
  invoice_prefix: string;
  quotation_prefix: string;
  receipt_prefix: string;
  bank_details: string;
  default_terms: string;
}

export interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'error' | 'info';
}

const DEFAULT_SETTINGS: CompanySettings = {
  company_name: 'VisionTech LED Rentals Pvt. Ltd.',
  tagline: 'Commercial LED Screen Hire, Stage Displays & AV Logistics',
  phone: '+92-42-35781920',
  email: 'billing@visiontech.pk',
  address: 'Plot 18-B, Industrial AV Park, Gulberg III, Lahore',
  tax_number: 'NTN-4198204-7',
  tax_rate_pct: 16,
  currency_symbol: 'PKR',
  default_print_format: 'A4',
  invoice_prefix: 'INV',
  quotation_prefix: 'QT',
  receipt_prefix: 'RCPT',
  bank_details: 'Habib Bank Ltd · IBAN PK42HABB0019284710293847',
  default_terms: '50% advance required to lock LED inventory dates.',
};

interface AuthContextValue {
  user: SessionUser | null;
  permissions: string[];
  adminClaimed: boolean;
  authLoading: boolean;
  settings: CompanySettings;
  refreshSettings: () => Promise<void>;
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
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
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

  const refreshSettings = useCallback(async () => {
    try {
      const s = await apiRequest<CompanySettings>('/settings');
      if (s && s.company_name) setSettings(s);
    } catch {
      // keep defaults if not logged in yet
    }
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
      void refreshSettings();
      notify(`Workspace claimed and signed in as ${res.user.name}`);
    },
    [notify, refreshSettings]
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
      void refreshSettings();
      notify(`Signed in as ${res.user.name} (${res.user.role})`);
    },
    [notify, refreshSettings]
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
        settings,
        refreshSettings,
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
