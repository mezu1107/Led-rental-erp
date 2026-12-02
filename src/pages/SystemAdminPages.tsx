import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Cloud,
  DatabaseBackup,
  Download,
  DownloadCloud,
  FileSpreadsheet,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth, type CompanySettings } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { downloadDocumentPdf, type DocumentLineItem, type PrintableReceiptData } from '../lib/pdfGenerator';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

export function ReportsPage() {
  const { notify } = useAuth();
  const [data, setData] = useState<{
    bookingProfitability: Array<{
      booking_number: string;
      event_name: string;
      client_name: string;
      start_date: string;
      total_sqft: number;
      revenue: number;
      event_cost: number;
      fuel_cost: number;
      balance_due: number;
    }>;
    expenseCategories: Array<{ category: string; total: number }>;
    equipmentUtilization: Array<{
      product_code: string;
      name: string;
      category: string;
      stock_quantity: number;
      reserved_quantity: number;
      available_quantity: number;
      rental_rate: number;
    }>;
    clientReceivables: Array<{
      client_code: string;
      name: string;
      city: string;
      credit_limit: number;
      outstanding_balance: number;
      status: string;
    }>;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<typeof data>('/reports');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load reports', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportReportsExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.bookingProfitability), 'Event Profitability');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.equipmentUtilization), 'Utilization');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.clientReceivables), 'Receivables');
    XLSX.writeFile(wb, `VisionTech-Reports-${new Date().toISOString().slice(0, 10)}.xlsx`);
    notify('Exported analytical report workbook (.xlsx)');
  };

  return (
    <div>
      <PageHeader
        title="Reports & Business Analytics"
        subtitle="Event job profitability, equipment utilization, expense breakdown & client aging receivables"
        actions={
          <button
            type="button"
            onClick={exportReportsExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel Workbook
          </button>
        }
      />
      <div className="space-y-5 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="glass-card rounded-2xl p-4">
            <h2 className="mb-3 font-display text-sm font-semibold text-[#172554]">Event Revenue vs Direct Job Cost</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.bookingProfitability || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis dataKey="booking_number" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v: unknown) => formatCurrency(Number(v) || 0)} />
                  <Bar dataKey="revenue" name="Revenue" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="event_cost" name="Site Cost" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <h2 className="mb-3 font-display text-sm font-semibold text-[#172554]">Expense Breakdown by Category</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.expenseCategories || []} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="category" width={120} tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v: unknown) => formatCurrency(Number(v) || 0)} />
                  <Bar dataKey="total" name="Total Expense" fill="#172554" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="border-b border-[var(--border)] bg-white/60 px-4 py-3 font-display text-sm font-semibold text-[#172554]">
            Event Profitability Ledger
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/50 text-[var(--muted-foreground)]">
                  <th className="px-4 py-2.5">Booking #</th>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5 text-right">Revenue</th>
                  <th className="px-4 py-2.5 text-right">Site + Fuel Cost</th>
                  <th className="px-4 py-2.5 text-right">Net Margin</th>
                  <th className="px-4 py-2.5 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {(data?.bookingProfitability || []).map((row) => {
                  const cost = Number(row.event_cost) + Number(row.fuel_cost);
                  const margin = Number(row.revenue) - cost;
                  return (
                    <tr key={row.booking_number}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#2563EB]">{row.booking_number}</td>
                      <td className="px-4 py-2.5 font-medium">{row.event_name}</td>
                      <td className="px-4 py-2.5">{row.client_name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCurrency(row.revenue)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCurrency(cost)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatCurrency(margin)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-rose-600 tabular-nums">
                        {formatCurrency(row.balance_due)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExcelBackupPage() {
  const { notify } = useAuth();
  const [exporting, setExporting] = useState(false);

  const handleFullExport = async () => {
    setExporting(true);
    try {
      const payload = await apiRequest<{ generatedAt: string; sheets: Record<string, Array<Record<string, unknown>>> }>(
        '/excel-backup/export'
      );
      const wb = XLSX.utils.book_new();
      for (const [sheetName, rows] of Object.entries(payload.sheets)) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheetName.slice(0, 31));
      }
      XLSX.writeFile(wb, `VisionTech-Full-ERP-Backup-${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('Exported complete 16-sheet Excel ERP workbook (.xlsx)');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Excel export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Excel Backup & Multi-Sheet Export"
        subtitle="Generate a complete multi-sheet Microsoft Excel (.xlsx) workbook of all 22 ERP modules"
      />
      <div className="p-4 md:p-6">
        <div className="glass-card max-w-2xl rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#172554]">
                Complete 16-Sheet Excel Archive
              </h2>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Includes Products, Inventory, Bookings, Clients, Invoices, Quotations, Payments,
                Payment Vouchers, Event Expenses, Monthly Expenses, Fleet Trips, Vehicle Maintenance,
                Staff, Payroll Salaries, Sales Leads, and POS Transactions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleFullExport()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-55"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Building Excel Workbook...' : 'Download Full .xlsx Workbook'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function BackupRestorePage() {
  const { notify } = useAuth();
  const [snapshots, setSnapshots] = useState<Array<{ id: string; snapshot_name: string; created_by: string; record_count: number; size_kb: number; created_at: string }>>([]);
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    const res = await apiRequest<typeof snapshots>('/backups');
    setSnapshots(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createSnapshot = async () => {
    try {
      await apiRequest('/backups', {
        method: 'POST',
        body: JSON.stringify({ snapshot_name: name || `Snapshot ${new Date().toISOString().slice(0, 16)}` }),
      });
      setName('');
      notify('Created database backup snapshot');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup creation failed', 'error');
    }
  };

  const downloadSnapshot = async (id: string) => {
    const snap = await apiRequest<{ snapshot_name: string; snapshot_json: string }>(`/backups/${id}/download`);
    const blob = new Blob([snap.snapshot_json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snap.snapshot_name.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restoreSnapshot = async (id: string) => {
    try {
      await apiRequest(`/backups/${id}/restore`, { method: 'POST' });
      notify('Database restored cleanly from snapshot');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Backup & Restore Center"
        subtitle="Create transactional point-in-time JSON snapshots, download archives, or restore ERP tables"
      />
      <div className="space-y-4 p-4 md:p-6">
        <div className="glass-card flex flex-wrap items-center gap-2 rounded-2xl p-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Snapshot label (e.g. Pre-Expo Closing Backup)..."
            className="h-9 min-w-[260px] flex-1 rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
          />
          <button
            type="button"
            onClick={() => void createSnapshot()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <DatabaseBackup className="h-3.5 w-3.5" /> Create Snapshot
          </button>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                <th className="px-4 py-3">Snapshot Name</th>
                <th className="px-4 py-3">Created By</th>
                <th className="px-4 py-3 text-right">Records</th>
                <th className="px-4 py-3 text-right">Size (KB)</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-white/55">
              {snapshots.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold text-[#172554]">{s.snapshot_name}</td>
                  <td className="px-4 py-3">{s.created_by}</td>
                  <td className="px-4 py-3 text-right font-mono">{s.record_count}</td>
                  <td className="px-4 py-3 text-right font-mono">{s.size_kb}</td>
                  <td className="px-4 py-3 font-mono">{s.created_at}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void downloadSnapshot(s.id)}
                        className="rounded-lg border border-[var(--border)] bg-white px-2.5 py-1 font-medium"
                      >
                        Download
                      </button>
                      <button
                        type="button"
                        onClick={() => void restoreSnapshot(s.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#2563EB]"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/backups/${s.id}`, { method: 'DELETE' });
                          await load();
                        }}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function UsersRolesPage() {
  const { notify } = useAuth();
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string; role: string; status: string }>>([]);
  const [matrix, setMatrix] = useState<Record<string, string[]>>({});
  const [logs, setLogs] = useState<Array<{ id: string; timestamp: string; actor_name: string; actor_role: string; module: string; action: string; details: string }>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: 'Operations Manager', password: '' });

  const load = useCallback(async () => {
    const [u, m, a] = await Promise.all([
      apiRequest<typeof users>('/users'),
      apiRequest<typeof matrix>('/roles-matrix'),
      apiRequest<typeof logs>('/audit-logs'),
    ]);
    setUsers(u);
    setMatrix(m);
    setLogs(a);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/users', { method: 'POST', body: JSON.stringify(newUser) });
      notify(`Created user ${newUser.name}`);
      setModalOpen(false);
      setNewUser({ name: '', email: '', role: 'Operations Manager', password: '' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create user', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Users, Roles & Audit Security"
        subtitle="Manage staff login accounts, role-based access control permissions & immutable audit logs"
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> Add ERP User
          </button>
        }
      />
      <div className="space-y-5 p-4 md:p-6">
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="border-b border-[var(--border)] bg-white/60 px-4 py-3 font-display text-sm font-semibold text-[#172554]">
            System User Accounts
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-white/50 text-[var(--muted-foreground)]">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-white/55">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 font-semibold text-[#172554]">{u.name}</td>
                  <td className="px-4 py-2.5 font-mono">{u.email}</td>
                  <td className="px-4 py-2.5"><StatusTag tone="primary">{u.role}</StatusTag></td>
                  <td className="px-4 py-2.5"><StatusTag tone={u.status === 'Active' ? 'success' : 'warning'}>{u.status}</StatusTag></td>
                  <td className="px-4 py-2.5 text-right">
                    {u.id !== 'USR-001' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/users/${u.id}`, { method: 'DELETE' });
                          notify(`Removed ${u.name}`);
                          await load();
                        }}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="glass-card rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#172554]">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" /> RBAC Permissions Matrix
            </div>
            {Object.entries(matrix).map(([role, perms]) => (
              <div key={role} className="rounded-xl border border-[var(--border)] bg-white/75 p-3 text-xs">
                <div className="font-semibold text-[#172554]">{role}</div>
                <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  {perms.includes('*') ? 'Full Access Across All 22 ERP Modules' : perms.join(', ')}
                </div>
              </div>
            ))}
          </div>

          <div className="glass-card rounded-2xl p-4 space-y-2.5">
            <div className="font-display text-sm font-semibold text-[#172554]">Recent Audit Trail</div>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {logs.map((l) => (
                <div key={l.id} className="rounded-xl border border-[var(--border)] bg-white/75 px-3 py-2 text-xs">
                  <div className="flex justify-between font-semibold text-[#172554]">
                    <span>{l.module}: {l.action}</span>
                    <span className="font-mono text-[10px] text-[var(--muted-foreground)]">{l.timestamp}</span>
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {l.actor_name} ({l.actor_role}) — {l.details}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create ERP User">
        <form onSubmit={handleCreateUser} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Name</label>
            <input
              type="text"
              required
              value={newUser.name}
              onChange={(e) => setNewUser((u) => ({ ...u, name: e.target.value }))}
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Email</label>
            <input
              type="email"
              required
              value={newUser.email}
              onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Role</label>
            <select
              value={newUser.role}
              onChange={(e) => setNewUser((u) => ({ ...u, role: e.target.value }))}
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            >
              {Object.keys(matrix).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Password (min 6 chars)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newUser.password}
              onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white">Create User</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function SettingsPage() {
  const { settings, refreshSettings, notify } = useAuth();
  const [form, setForm] = useState<CompanySettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/settings', { method: 'PUT', body: JSON.stringify(form) });
      await refreshSettings();
      notify('Company branding, tax & print settings saved');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Company Branding & ERP Settings"
        subtitle="Configure invoice/receipt header details, default GST/tax %, printer format (A4/80mm/58mm) & bank info"
      />
      <div className="p-4 md:p-6">
        <form onSubmit={handleSave} className="glass-card max-w-3xl rounded-2xl p-6 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Company Name</label>
              <input type="text" required value={form.company_name} onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Tagline</label>
              <input type="text" value={form.tagline} onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <input type="text" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Email</label>
              <input type="text" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Address</label>
              <input type="text" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Tax / NTN Number</label>
              <input type="text" value={form.tax_number} onChange={(e) => setForm((f) => ({ ...f, tax_number: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Tax Rate (%)</label>
              <input type="number" min={0} value={form.tax_rate_pct} onChange={(e) => setForm((f) => ({ ...f, tax_rate_pct: Number(e.target.value) || 0 }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Receipt Print Format</label>
              <select value={form.default_print_format} onChange={(e) => setForm((f) => ({ ...f, default_print_format: e.target.value as 'A4' | '80mm' | '58mm' }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs">
                <option value="A4">A4 Standard Sheet</option>
                <option value="80mm">80mm Thermal POS Roll</option>
                <option value="58mm">58mm Compact Thermal Roll</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Bank / IBAN Details</label>
              <input type="text" value={form.bank_details} onChange={(e) => setForm((f) => ({ ...f, bank_details: e.target.value }))} className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Default Invoice & Quotation Terms</label>
              <textarea rows={2} value={form.default_terms} onChange={(e) => setForm((f) => ({ ...f, default_terms: e.target.value }))} className="w-full rounded-xl border border-[var(--input)] bg-white p-2.5 text-xs" />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-semibold text-white">
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function UpdatesSystemPage() {
  const { notify } = useAuth();
  const [updates, setUpdates] = useState<Array<{ id: string; version: string; release_date: string; channel: string; title: string; notes: string; applied_status: string; applied_at: string }>>([]);

  const load = useCallback(async () => {
    setUpdates(await apiRequest<typeof updates>('/updates'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Updates System & Release Notes"
        subtitle="Inspect ERP platform updates, optical engine patches & apply new capability releases"
      />
      <div className="space-y-3 p-4 md:p-6">
        {updates.map((u) => (
          <div key={u.id} className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#2563EB]">{u.version}</span>
                <StatusTag tone={u.applied_status === 'Applied' ? 'success' : 'primary'}>{u.applied_status}</StatusTag>
                <span className="text-[11px] text-[var(--muted-foreground)]">{u.release_date} · {u.channel}</span>
              </div>
              <div className="font-display text-sm font-semibold text-[#172554]">{u.title}</div>
              <div className="text-xs text-[var(--muted-foreground)]">{u.notes}</div>
            </div>
            <div>
              {u.applied_status === 'Applied' ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Installed {u.applied_at}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/updates/${u.id}/apply`, { method: 'POST' });
                    notify(`Applied update ${u.version}`);
                    await load();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
                >
                  <DownloadCloud className="h-3.5 w-3.5" /> Apply Update
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PrintingHubPage() {
  const { settings, notify } = useAuth();
  const [docs, setDocs] = useState<{
    invoices: Array<Record<string, unknown>>;
    quotations: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    vouchers: Array<Record<string, unknown>>;
    pos: Array<Record<string, unknown>>;
  } | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  const load = useCallback(async () => {
    setDocs(await apiRequest('/printing/documents'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const allItems = [
    ...(docs?.invoices || []),
    ...(docs?.quotations || []),
    ...(docs?.payments || []),
    ...(docs?.vouchers || []),
    ...(docs?.pos || []),
  ];

  const handlePrintOrPdf = async (row: Record<string, unknown>) => {
    const docType = String(row.doc_type);
    if (docType === 'Invoice' || docType === 'Quotation') {
      const ep = docType === 'Invoice' ? '/invoices' : '/quotations';
      const fullList = await apiRequest<Array<Record<string, unknown>>>(ep);
      const match = fullList.find((x) => x.id === row.id);
      if (match) {
        const items = JSON.parse(String(match.items_json || '[]')) as DocumentLineItem[];
        await downloadDocumentPdf(
          docType,
          {
            docNumber: String(row.doc_number),
            status: String(row.status),
            clientName: String(row.party),
            clientPhone: String(match.client_phone || ''),
            clientEmail: String(match.client_email || ''),
            secondaryLabel: docType === 'Quotation' ? 'Event' : 'Booking Ref',
            secondaryValue: String(match.event_name || match.booking_number || 'LED Rental'),
            dateLabel: 'Date',
            dateValue: String(row.doc_date),
            dueLabel: docType === 'Quotation' ? 'Valid Until' : 'Due Date',
            dueValue: String(match.valid_until || match.due_date || row.doc_date),
            items,
            subtotal: Number(match.subtotal || 0),
            discount: Number(match.discount || 0),
            taxRate: Number(match.tax_rate || 16),
            taxAmount: Number(match.tax_amount || 0),
            totalAmount: Number(match.total_amount || 0),
            paidAmount: docType === 'Invoice' ? Number(match.paid_amount || 0) : undefined,
            balanceDue: docType === 'Invoice' ? Number(match.balance_due || 0) : undefined,
            terms: String(match.terms || ''),
            qrValue: String(row.qr_code_value || ''),
          },
          settings
        );
        notify(`Downloaded ${String(row.doc_number)}.pdf`);
        return;
      }
    }

    setActiveReceipt({
      title: docType,
      receiptNumber: String(row.doc_number),
      dateTime: String(row.doc_date),
      partyLabel: 'Party',
      partyName: String(row.party),
      referenceLabel: 'Document',
      referenceValue: String(row.doc_number),
      paymentMethod: String(row.status),
      totalAmount: Number(row.total_amount || 0),
      paidAmount: Number(row.paid_amount || 0),
      remainingBalance: Number(row.balance_due || 0),
      description: `${docType} from VisionTech Printing Hub`,
      qrValue: String(row.qr_code_value || row.doc_number),
    });
    setReceiptOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Unified Printing & PDF Hub"
        subtitle="Centralized print & vector PDF station for Invoices, Quotations, Receipts, Vouchers & POS slips"
        actions={
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Queue
          </button>
        }
      />
      <div className="p-4 md:p-6">
        <div className="glass-card overflow-hidden rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                <th className="px-4 py-3">Document #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Client / Payee</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-white/55">
              {allItems.map((row, idx) => (
                <tr key={`${String(row.id)}-${idx}`}>
                  <td className="px-4 py-3 font-mono font-semibold text-[#2563EB]">{String(row.doc_number)}</td>
                  <td className="px-4 py-3"><StatusTag tone="primary">{String(row.doc_type)}</StatusTag></td>
                  <td className="px-4 py-3 font-medium text-[#172554]">{String(row.party)}</td>
                  <td className="px-4 py-3 font-mono">{String(row.doc_date)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatCurrency(Number(row.total_amount || 0))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handlePrintOrPdf(row)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1 font-semibold text-[#2563EB] hover:bg-blue-100"
                    >
                      <Printer className="h-3 w-3" /> Print / PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ReceiptPreviewModal open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={activeReceipt} />
    </div>
  );
}

export function CloudSystemPage() {
  const { notify } = useAuth();
  const [status, setStatus] = useState<{
    supabaseConfigured: boolean;
    fastapiProxyConfigured: boolean;
    storageMode: string;
    logs: Array<{ id: string; sync_target: string; direction: string; records_synced: number; status: string; latency_ms: number; details: string; synced_at: string }>;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setStatus(await apiRequest('/cloud-sync'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runSync = async () => {
    setSyncing(true);
    try {
      await apiRequest('/cloud-sync/run', { method: 'POST', body: JSON.stringify({ direction: 'Bidirectional' }) });
      notify('Cloud ledger sync & integrity check passed');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Online Cloud System & Sync"
        subtitle="Monitor real-time cloud replication status, FastAPI + Supabase bridge readiness & sync history"
        actions={
          <button
            type="button"
            disabled={syncing}
            onClick={() => void runSync()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <Cloud className="h-3.5 w-3.5" /> {syncing ? 'Syncing...' : 'Run Sync Verification'}
          </button>
        }
      />
      <div className="space-y-4 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Active Storage Mode</div>
            <div className="mt-1 font-display text-sm font-bold text-[#172554]">{status?.storageMode || 'Loading...'}</div>
          </div>
          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Supabase Bridge</div>
            <div className="mt-1">
              <StatusTag tone={status?.supabaseConfigured ? 'success' : 'primary'}>
                {status?.supabaseConfigured ? 'Connected' : 'Local SQLite Active (Cloud Ready)'}
              </StatusTag>
            </div>
          </div>
          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs text-[var(--muted-foreground)]">FastAPI Standalone Backend</div>
            <div className="mt-1">
              <StatusTag tone={status?.fastapiProxyConfigured ? 'success' : 'primary'}>
                {status?.fastapiProxyConfigured ? 'Proxied' : 'Standby / Express Runtime Active'}
              </StatusTag>
            </div>
          </div>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Direction</th>
                <th className="px-4 py-3 text-right">Records</th>
                <th className="px-4 py-3 text-right">Latency</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">Synced At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-white/55">
              {(status?.logs || []).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-semibold text-[#172554]">{l.sync_target}</td>
                  <td className="px-4 py-3"><StatusTag tone="success">{l.direction}</StatusTag></td>
                  <td className="px-4 py-3 text-right font-mono">{l.records_synced}</td>
                  <td className="px-4 py-3 text-right font-mono">{l.latency_ms}ms</td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)]">{l.details}</td>
                  <td className="px-4 py-3 font-mono">{l.synced_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
