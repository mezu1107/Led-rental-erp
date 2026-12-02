import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ErpCrudModule } from '../components/ErpCrudModule';
import { StatusTag } from '../components/ui/StatusTag';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';

interface AuditLogRow {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: string;
  module: string;
  action: string;
  details: string;
}

export function RolesSecurityPage() {
  const { notify, hasPermission } = useAuth();
  const isAdmin = hasPermission('users');
  const [tab, setTab] = useState<'users' | 'matrix' | 'audit'>('users');
  const [matrix, setMatrix] = useState<Record<string, string[]>>({});
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const loadGovernance = useCallback(async () => {
    try {
      const [m, a] = await Promise.all([
        apiRequest<Record<string, string[]>>('/roles-matrix'),
        apiRequest<AuditLogRow[]>('/audit-logs'),
      ]);
      setMatrix(m);
      setLogs(a);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load governance data', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void loadGovernance();
  }, [loadGovernance]);

  const handleResetDemo = async () => {
    try {
      await apiRequest('/admin/reset-demo', { method: 'POST' });
      notify('Sample LED manufacturing dataset restored cleanly');
      setResetModalOpen(false);
      await loadGovernance();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    }
  };

  const filteredLogs = logs.filter((l) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actor_name.toLowerCase().includes(q) ||
      l.module.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      {tab !== 'users' && (
        <PageHeader
          title="Roles, RBAC Matrix & Audit Logs"
          subtitle="Server-side role authorization, operator accounts, and tamper-evident ERP audit trail"
          actions={
            isAdmin ? (
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Sample Data
              </button>
            ) : undefined
          }
        />
      )}

      <div className="border-b border-[var(--border)] bg-[var(--card)] px-4 pt-3 md:px-6">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'users' as const, label: 'System Users' },
            { id: 'matrix' as const, label: 'Role Permission Matrix' },
            { id: 'audit' as const, label: `Audit Trail (${logs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-[var(--primary)] text-[var(--primary)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'users' && (
        <ErpCrudModule
          title="System Users & Access Control"
          subtitle="Manage department accounts with salted scrypt passwords and server-enforced RBAC roles"
          endpoint="/users"
          moduleKey="users"
          entityLabel="User"
          searchKeys={['name', 'email', 'role']}
          filterKey="role"
          filterOptions={['Super Admin', 'Production Manager', 'Inventory Manager', 'QC Inspector', 'Sales Officer', 'Accountant']}
          extraHeaderAction={() =>
            isAdmin ? (
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Sample Data
              </button>
            ) : null
          }
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'name', label: 'Name' },
            { key: 'email', label: 'Email' },
            { key: 'role', label: 'Role', render: (r) => <StatusTag tone="primary">{String(r.role)}</StatusTag> },
            { key: 'status', label: 'Status', render: (r) => <StatusTag tone={r.status === 'Active' ? 'success' : 'warning'}>{String(r.status)}</StatusTag> },
          ]}
          fields={[
            { key: 'name', label: 'Full Name', type: 'text', required: true },
            { key: 'email', label: 'Work Email', type: 'text', required: true },
            {
              key: 'role',
              label: 'Assigned Role',
              type: 'select',
              required: true,
              options: [
                { label: 'Production Manager', value: 'Production Manager' },
                { label: 'Inventory Manager', value: 'Inventory Manager' },
                { label: 'QC Inspector', value: 'QC Inspector' },
                { label: 'Sales Officer', value: 'Sales Officer' },
                { label: 'Accountant', value: 'Accountant' },
                { label: 'Super Admin', value: 'Super Admin' },
              ],
            },
            {
              key: 'status',
              label: 'Account Status',
              type: 'select',
              defaultValue: 'Active',
              options: [
                { label: 'Active', value: 'Active' },
                { label: 'Suspended', value: 'Suspended' },
              ],
            },
            { key: 'password', label: 'Initial Password (min 6 chars)', type: 'password', required: true, hideOnEdit: true, colSpan2: true },
          ]}
        />
      )}

      {tab === 'matrix' && (
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 md:p-6 lg:grid-cols-3">
          {Object.entries(matrix).map(([role, perms]) => (
            <div key={role} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-semibold">{role}</span>
                <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {perms.map((p) => (
                  <StatusTag key={p} tone={p === '*' ? 'success' : 'neutral'}>
                    {p === '*' ? 'Full All-Module Access' : p.replace('_', ' ')}
                  </StatusTag>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4 p-4 md:p-6">
          <input
            type="search"
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
            placeholder="Filter audit trail by actor, module, or action..."
            className="h-9 w-full max-w-md rounded-md border border-[var(--input)] bg-[var(--card)] px-3 text-xs focus:border-[var(--ring)] focus:outline-none"
          />
          <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--muted)]/50 text-xs text-[var(--muted-foreground)]">
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono text-xs text-[var(--muted-foreground)]">{l.timestamp}</td>
                      <td className="px-4 py-2.5 text-xs">
                        <span className="font-medium">{l.actor_name}</span>{' '}
                        <span className="text-[var(--muted-foreground)]">({l.actor_role})</span>
                      </td>
                      <td className="px-4 py-2.5"><StatusTag>{l.module}</StatusTag></td>
                      <td className="px-4 py-2.5 text-xs font-medium">{l.action}</td>
                      <td className="px-4 py-2.5 text-xs text-[var(--muted-foreground)]">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Restore Initial Sample Dataset"
        description="This re-seeds the 22 LED manufacturing tables with realistic factory batches while keeping your claimed Super Admin credentials."
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)]"
            >
              Restore Sample Data
            </button>
          </>
        }
      >
        <p className="text-sm text-[var(--muted-foreground)]">
          Any experimental orders or stock edits will be replaced by clean LumenForge factory records.
        </p>
      </Modal>
    </div>
  );
}
