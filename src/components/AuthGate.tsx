import React, { useState } from 'react';
import { Monitor } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthGate() {
  const { adminClaimed, authLoading, claimAdmin, login } = useAuth();
  const [name, setName] = useState('AM Super Admin');
  const [email, setEmail] = useState('admin@am.com');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FC] p-6">
        <div className="glass-card rounded-2xl px-6 py-4 text-sm text-[var(--muted-foreground)]">
          Connecting to VisionTech LED Screen Rental ERP...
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
    <div className="grid min-h-screen grid-cols-1 bg-[#F4F7FC] lg:grid-cols-2">
      {/* Left: LED Rental Facility & Stage Display Showcase */}
      <div className="relative hidden overflow-hidden lg:block">
        <img
          src="/src/assets/images/led_facility_hero_1796220589852.jpg"
          alt="VisionTech LED Screen Rental & AV Logistics Center"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#172554]/92 via-[#172554]/45 to-[#172554]/20" />
        <div className="absolute inset-x-10 bottom-10 space-y-3 text-white">
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
            <Monitor className="h-3.5 w-3.5" />
            VisionTech LED Screen Rental ERP
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white text-balance">
            Enterprise LED Screen Hire, Event Bookings, POS & Fleet Logistics
          </h1>
          <p className="max-w-lg text-sm text-blue-100">
            22 connected rental modules covering event reservations, conflict-free LED cabinet
            dispatch, live quotation & invoice previews, barcode/QR scanning, fleet trips, and payroll.
          </p>
        </div>
      </div>

      {/* Right: iOS-27 Light Frosted Glass Sign-In Card */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="glass-card w-full max-w-md rounded-2xl p-7">
          <div className="mb-6 flex items-center gap-3">
            <img
              src="/assets/aistudio/image_99f3bdb5.png"
              alt="VisionTech LED Display Rental"
              referrerPolicy="no-referrer"
              className="h-12 w-12 shrink-0 rounded-xl border border-[var(--border)] bg-white object-cover shadow-xs"
            />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#172554]">
                {adminClaimed ? 'Sign In to VisionTech ERP' : 'Claim Super Admin Workspace'}
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                {adminClaimed
                  ? 'Enter your LED rental workspace credentials to continue'
                  : 'First-run setup: set your Super Admin password to unlock all 22 modules'}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!adminClaimed && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172554]">Super Admin Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#172554]">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#172554]">
                {adminClaimed ? 'Password' : 'Choose Admin Password (min 6 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex h-10 w-full items-center justify-center rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting
                ? 'Authenticating...'
                : adminClaimed
                ? 'Sign In'
                : 'Initialize Workspace & Enter ERP'}
            </button>
          </form>

          <div className="mt-6 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted-foreground)]">
            Powered by{' '}
            <a
              href="https://amenterprise.tech"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#2563EB] hover:underline"
            >
              AM Enterprise
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
