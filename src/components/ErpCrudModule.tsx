import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { BarcodeQrWidget } from './BarcodeQrWidget';
import { Modal } from './ui/Modal';
import { PageHeader } from './ui/PageHeader';
import { StatusTag } from './ui/StatusTag';

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'password' | 'textarea';
  required?: boolean;
  defaultValue?: string | number | boolean;
  options?: { label: string; value: string }[];
  optionsEndpoint?: string;
  optionLabelKey?: string;
  optionValueKey?: string;
  placeholder?: string;
  colSpan2?: boolean;
  hideOnEdit?: boolean;
}

export interface ColumnDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  render?: (row: T) => React.ReactNode;
}

export interface RowAction<T> {
  label: string;
  tone?: 'primary' | 'success' | 'warning';
  visible?: (row: T) => boolean;
  onClick: (row: T, reload: () => Promise<void>) => Promise<void> | void;
}

export interface KpiSummaryItem<T> {
  label: string;
  compute: (rows: T[]) => string;
}

export interface ErpCrudModuleProps<T extends { id: string }> {
  title: string;
  subtitle: string;
  endpoint: string;
  moduleKey: string;
  entityLabel: string;
  columns: ColumnDef<T>[];
  fields: FieldDef[];
  kpis?: KpiSummaryItem<T>[];
  searchKeys: string[];
  filterKey?: string;
  filterOptions?: string[];
  rowActions?: RowAction<T>[];
  allowCreate?: boolean;
  allowEdit?: boolean;
  allowDelete?: boolean;
  headerBanner?: React.ReactNode;
  extraHeaderAction?: (reload: () => Promise<void>) => React.ReactNode;
  detailTitleKey?: string;
}

export function ErpCrudModule<T extends { id: string } & Record<string, unknown>>({
  title,
  subtitle,
  endpoint,
  moduleKey,
  entityLabel,
  columns,
  fields,
  kpis = [],
  searchKeys,
  filterKey,
  filterOptions = [],
  rowActions = [],
  allowCreate = true,
  allowEdit = true,
  allowDelete = true,
  headerBanner,
  extraHeaderAction,
  detailTitleKey,
}: ErpCrudModuleProps<T>) {
  const { notify, hasPermission } = useAuth();
  const canMutate = hasPermission(moduleKey);

  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [search, setSearch] = useState('');
  const [filterVal, setFilterVal] = useState('All');
  const [sortKey, setSortKey] = useState<string>(columns[0]?.key || 'id');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<T | null>(null);
  const [detailRow, setDetailRow] = useState<T | null>(null);
  const [formState, setFormState] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<T | null>(null);
  const [dynamicOptions, setDynamicOptions] = useState<Record<string, { label: string; value: string }[]>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiRequest<T[]>(endpoint);
      setRows(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load records');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const endpoints = Array.from(
      new Set(fields.map((f) => f.optionsEndpoint).filter(Boolean) as string[])
    );
    for (const ep of endpoints) {
      apiRequest<Array<Record<string, unknown>>>(ep)
        .then((items) => {
          const matchingFields = fields.filter((f) => f.optionsEndpoint === ep);
          for (const f of matchingFields) {
            const lk = f.optionLabelKey || 'name';
            const vk = f.optionValueKey || 'id';
            setDynamicOptions((prev) => ({
              ...prev,
              [f.key]: items.map((it) => ({
                label: String(it[lk] ?? it[vk] ?? ''),
                value: String(it[vk] ?? ''),
              })),
            }));
          }
        })
        .catch(() => {
          // ignore secondary dropdown load error
        });
    }
  }, [fields]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (filterKey && filterVal !== 'All' && String(row[filterKey] ?? '') !== filterVal) {
        return false;
      }
      if (!q) return true;
      return searchKeys.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
    });

    return filtered.slice().sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortAsc ? va - vb : vb - va;
      }
      return sortAsc
        ? String(va ?? '').localeCompare(String(vb ?? ''))
        : String(vb ?? '').localeCompare(String(va ?? ''));
    });
  }, [rows, filterKey, filterVal, search, searchKeys, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const paginatedRows = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, page, totalPages]);

  const openCreate = () => {
    setEditingRow(null);
    const initial: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.optionsEndpoint && dynamicOptions[f.key]?.[0]) {
        initial[f.key] = dynamicOptions[f.key][0].value;
      } else if (f.options?.[0] && f.defaultValue === undefined) {
        initial[f.key] = f.options[0].value;
      } else {
        initial[f.key] = f.defaultValue ?? (f.type === 'number' ? 0 : f.type === 'checkbox' ? true : '');
      }
    }
    setFormState(initial);
    setModalOpen(true);
  };

  const openEdit = (row: T) => {
    setEditingRow(row);
    const next: Record<string, unknown> = {};
    for (const f of fields) {
      next[f.key] = row[f.key] ?? f.defaultValue ?? '';
    }
    setFormState(next);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingRow) {
        await apiRequest(`${endpoint}/${editingRow.id}`, {
          method: 'PUT',
          body: JSON.stringify(formState),
        });
        notify(`Updated ${entityLabel}`);
      } else {
        await apiRequest(endpoint, {
          method: 'POST',
          body: JSON.stringify(formState),
        });
        notify(`Created new ${entityLabel}`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : `Failed to save ${entityLabel}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`${endpoint}/${deleteTarget.id}`, { method: 'DELETE' });
      notify(`Deleted ${entityLabel}`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : `Cannot delete ${entityLabel}`, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {extraHeaderAction && extraHeaderAction(loadData)}
            {allowCreate && canMutate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Add {entityLabel}
              </button>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        {headerBanner}

        {kpis.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="glass-card rounded-2xl p-4"
              >
                <div className="text-xs font-medium text-[var(--muted-foreground)]">{kpi.label}</div>
                <div className="mt-1.5 font-display text-2xl font-semibold text-[#172554] tabular-nums">
                  {kpi.compute(rows)}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={`Search ${entityLabel.toLowerCase()} records...`}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            {filterKey && filterOptions.length > 0 && (
              <select
                aria-label={`Filter by ${filterKey}`}
                value={filterVal}
                onChange={(e) => {
                  setFilterVal(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-[var(--input)] bg-white px-3 text-xs focus:border-[var(--ring)] focus:outline-none"
              >
                <option value="All">All Statuses</option>
                {filterOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="text-xs tabular-nums text-[var(--muted-foreground)]">
            {filteredAndSorted.length} records · Page {Math.min(page, totalPages)} of {totalPages}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/60 text-xs font-semibold text-[var(--muted-foreground)]">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-4 py-3 whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.sortable !== false ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (sortKey === col.key) setSortAsc((s) => !s);
                            else {
                              setSortKey(col.key);
                              setSortAsc(true);
                            }
                          }}
                          className="inline-flex items-center gap-1 hover:text-[#172554]"
                        >
                          <span>{col.label}</span>
                          <ArrowDownUp className="h-3 w-3 opacity-60" />
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={columns.length + 1} className="px-4 py-4">
                        <div className="h-4 w-full animate-pulse rounded bg-slate-200/70" />
                      </td>
                    </tr>
                  ))
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length + 1}
                      className="px-4 py-10 text-center text-sm text-[var(--muted-foreground)]"
                    >
                      No {entityLabel.toLowerCase()} records found.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-blue-50/45 transition-colors">
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-4 py-3 ${
                            col.align === 'right' ? 'text-right font-mono tabular-nums' : ''
                          }`}
                        >
                          {col.render ? col.render(row) : String(row[col.key] ?? '—')}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailRow(row)}
                            title="View details"
                            aria-label={`View ${row.id}`}
                            className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[#172554]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {rowActions.map((act) => {
                            if (act.visible && !act.visible(row)) return null;
                            return (
                              <button
                                key={act.label}
                                type="button"
                                onClick={async () => {
                                  try {
                                    await act.onClick(row, loadData);
                                  } catch (err) {
                                    notify(
                                      err instanceof Error ? err.message : 'Action failed',
                                      'error'
                                    );
                                  }
                                }}
                                className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 whitespace-nowrap"
                              >
                                {act.label}
                              </button>
                            );
                          })}
                          {allowEdit && canMutate && (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              title="Edit record"
                              aria-label={`Edit ${row.id}`}
                              className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[#172554]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {allowDelete && canMutate && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              title="Delete record"
                              aria-label={`Delete ${row.id}`}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--border)] bg-white/50 px-4 py-3 text-xs">
              <span className="text-[var(--muted-foreground)] tabular-nums">
                Showing {(Math.min(page, totalPages) - 1) * pageSize + 1}–
                {Math.min(Math.min(page, totalPages) * pageSize, filteredAndSorted.length)} of{' '}
                {filteredAndSorted.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2.5 py-1 hover:bg-[var(--accent)] disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2.5 py-1 hover:bg-[var(--accent)] disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRow ? `Edit ${entityLabel}` : `Create ${entityLabel}`}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map((f) => {
              if (editingRow && f.hideOnEdit) return null;
              const opts = f.optionsEndpoint ? dynamicOptions[f.key] || [] : f.options || [];
              return (
                <div key={f.key} className={f.colSpan2 ? 'sm:col-span-2' : ''}>
                  {f.type === 'checkbox' ? (
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-white p-2.5 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={Boolean(formState[f.key])}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, [f.key]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <span>{f.label}</span>
                    </label>
                  ) : (
                    <>
                      <label className="mb-1 block text-xs font-medium text-[#172554]">{f.label}</label>
                      {f.type === 'select' ? (
                        <select
                          required={f.required}
                          value={String(formState[f.key] ?? '')}
                          onChange={(e) =>
                            setFormState((prev) => ({ ...prev, [f.key]: e.target.value }))
                          }
                          className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
                        >
                          {opts.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : f.type === 'textarea' ? (
                        <textarea
                          rows={2}
                          required={f.required}
                          value={String(formState[f.key] ?? '')}
                          placeholder={f.placeholder}
                          onChange={(e) =>
                            setFormState((prev) => ({ ...prev, [f.key]: e.target.value }))
                          }
                          className="w-full rounded-xl border border-[var(--input)] bg-white p-2.5 text-sm focus:border-[var(--ring)] focus:outline-none"
                        />
                      ) : (
                        <input
                          type={f.type}
                          required={f.required}
                          step={f.type === 'number' ? 'any' : undefined}
                          value={String(formState[f.key] ?? '')}
                          placeholder={f.placeholder}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value,
                            }))
                          }
                          className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-sm tabular-nums focus:border-[var(--ring)] focus:outline-none"
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingRow ? 'Save Changes' : `Create ${entityLabel}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Individual Record Details Modal */}
      <Modal
        open={!!detailRow}
        onClose={() => setDetailRow(null)}
        title={`${entityLabel} Details${detailTitleKey && detailRow ? ` · ${String(detailRow[detailTitleKey] ?? '')}` : ''}`}
        description="Full database record inspection"
        maxWidthClass="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setDetailRow(null)}
            className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            Close
          </button>
        }
      >
        {detailRow && (
          <div className="space-y-4">
            {Boolean(detailRow.qr_code_value) && (
              <BarcodeQrWidget
                qrValue={String(detailRow.qr_code_value)}
                barcodeValue={detailRow.barcode ? String(detailRow.barcode) : undefined}
                title="Scannable Asset / Record Identifier"
              />
            )}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {Object.entries(detailRow)
                .filter(([k]) => k !== 'items_json' && k !== 'snapshot_json' && k !== 'allocations')
                .map(([key, val]) => (
                  <div key={key} className="rounded-xl border border-[var(--border)] bg-white/75 px-3 py-2">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                      {key.replace(/_/g, ' ')}
                    </div>
                    <div className="mt-0.5 break-words text-xs font-semibold text-[#172554]">
                      {String(val ?? '—')}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={`Confirm Delete ${entityLabel}`}
        description="This permanently removes the database record if no linked transactions depend on it."
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Delete Record
            </button>
          </>
        }
      >
        <div className="text-sm text-[#172554]">
          Are you sure you want to delete <StatusTag tone="danger">{deleteTarget?.id}</StatusTag>?
        </div>
      </Modal>
    </div>
  );
}
