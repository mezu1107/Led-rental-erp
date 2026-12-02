import React, { useState } from 'react';
import { Lock, Monitor, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthGate() {
  const { adminClaimed, authLoading, claimAdmin, login } = useAuth();
  const [name, setName] = useState('Danish Raza');
  const [email, setEmail] = useState('danish.raza@lumenforge.io');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-6 py-4 text-sm text-[var(--muted-foreground)]">
          Connecting to LumenForge Manufacturing ERP backend...
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (!adminClaimed) {
        await claimAdmin({ password, name, email });
      } else {
        await login(email, password);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[var(--background)] lg:grid-cols-2">
      {/* Left: Visual LED Manufacturing Showcase */}
      <div className="relative hidden overflow-hidden lg:block">
        <img
          src="/src/assets/images/led_facility_hero_1796220589852.jpg"
          alt="LumenForge LED Optical Calibration & Manufacturing Facility"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/25" />
        <div className="absolute inset-x-10 bottom-10 space-y-3 text-white">
          <div className="inline-flex items-center gap-2 rounded-md border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur-md">
            <Monitor className="h-3.5 w-3.5" />
            LumenForge LED Manufacturing ERP
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-balance">
            End-to-End LED Display Production, BOM, QC & Supply Chain Control
          </h1>
          <p className="max-w-lg text-sm text-slate-200">
            22 interconnected operational modules covering SMD material intake, BOM consumption,
            72-hour aging racks, optical calibration QC, finished warehouse stock, and B2B sales.
          </p>
        </div>
      </div>

      {/* Right: Auth Card (70% solid + subtle glass border) */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="glass-surface w-full max-w-md rounded-xl border p-7 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              {adminClaimed ? <Lock className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold">
                {adminClaimed ? 'Sign In to LumenForge ERP' : 'Claim Super Admin Workspace'}
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                {adminClaimed
                  ? 'Enter your manufacturing ERP credentials to continue'
                  : 'First-run setup: set your Super Admin password to unlock all 22 modules'}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!adminClaimed && (
              <div>
                <label className="mb-1 block text-xs font-medium">Super Admin Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 w-full rounded-md border border-[var(--input)] bg-[var(--card)] px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--input)] bg-[var(--card)] px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">
                {adminClaimed ? 'Password' : 'Choose Admin Password (min 6 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-md border border-[var(--input)] bg-[var(--card)] px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-10 w-full items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting
                ? 'Authenticating...'
                : adminClaimed
                ? 'Sign In'
                : 'Initialize Workspace & Enter ERP'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
