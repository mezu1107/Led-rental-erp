import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { downloadProductLabelPdf } from '../lib/pdfGenerator';
import { BarcodeQrWidget } from '../components/BarcodeQrWidget';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface ProductRecord {
  id: string;
  product_code: string;
  sku: string;
  barcode: string;
  qr_code_value: string;
  name: string;
  category: string;
  description: string;
  screen_size: string;
  pixel_pitch: string;
  panels_per_block: number;
  unit_price: number;
  rental_rate: number;
  stock_quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  availability_status: string;
  image_url: string;
  status: string;
  created_at: string;
}

interface PaginatedProductsResponse {
  items: ProductRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categories: string[];
}

const EMPTY_FORM = {
  product_code: '',
  sku: '',
  barcode: '',
  name: '',
  category: 'Indoor LED Screen',
  description: '',
  screen_size: '500×500mm',
  pixel_pitch: 'P3.9',
  panels_per_block: 1,
  unit_price: 95000,
  rental_rate: 4500,
  stock_quantity: 40,
  status: 'Active',
};

export function ProductsPage() {
  const { settings, notify, hasPermission } = useAuth();
  const canMutate = hasPermission('products');

  const [items, setItems] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('product_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const [detailTarget, setDetailTarget] = useState<ProductRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        search,
        category,
        status: statusFilter,
        sortBy,
        sortDir,
      });
      const res = await apiRequest<PaginatedProductsResponse>(`/products?${qs.toString()}`);
      setItems(res.items);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
      setCategories(res.categories);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load products catalog', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, category, statusFilter, sortBy, sortDir, notify]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  // Support deep link from global scanner ?code=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      setSearch(code);
      apiRequest<ProductRecord>(`/products/lookup?code=${encodeURIComponent(code)}`)
        .then(setDetailTarget)
        .catch(() => {});
    }
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setFormOpen(true);
  };

  const openEdit = (row: ProductRecord) => {
    setEditing(row);
    setForm({
      product_code: row.product_code,
      sku: row.sku,
      barcode: row.barcode,
      name: row.name,
      category: row.category,
      description: row.description,
      screen_size: row.screen_size,
      pixel_pitch: row.pixel_pitch,
      panels_per_block: row.panels_per_block,
      unit_price: row.unit_price,
      rental_rate: row.rental_rate,
      stock_quantity: row.stock_quantity,
      status: row.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        notify(`Updated ${form.name}`);
      } else {
        await apiRequest('/products', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        notify(`Created product ${form.name} with auto Barcode & QR`);
      }
      setFormOpen(false);
      await loadProducts();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/products/${deleteTarget.id}`, { method: 'DELETE' });
      notify(`Deleted ${deleteTarget.product_code}`);
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cannot delete product', 'error');
    }
  };

  const handleExportExcel = async () => {
    const all = await apiRequest<ProductRecord[]>('/products/all');
    const ws = XLSX.utils.json_to_sheet(all);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'LED Products');
    XLSX.writeFile(wb, `VisionTech-Products-${new Date().toISOString().slice(0, 10)}.xlsx`);
    notify(`Exported ${all.length} products to Excel`);
  };

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  return (
    <div>
      <PageHeader
        title="LED Products & Equipment Catalog"
        subtitle="Dedicated server-side paginated catalog (built for 2,000–5,000+ SKUs) with auto Barcode, QR Code & label PDFs"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => void loadProducts()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canMutate && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-90 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Product
              </button>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        {/* Server-Side Filter Bar */}
        <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search SKU, Product Code, Barcode, Pitch..."
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs focus:border-[var(--ring)] focus:outline-none"
              />
            </div>

            <select
              aria-label="Category filter"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Availability filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            >
              <option value="All">All Availability</option>
              <option value="Available">Available</option>
              <option value="Partially Reserved">Partially Reserved</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <span className="tabular-nums">{total} total SKUs</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 rounded-xl border border-[var(--input)] bg-white px-2 text-xs"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>

        {/* Paginated Table */}
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('product_code')} className="inline-flex items-center gap-1 hover:text-[#172554]">
                      Code / SKU <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-[#172554]">
                      Product Name <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Category & Spec</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('rental_rate')} className="inline-flex items-center gap-1 hover:text-[#172554]">
                      Daily Rate <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort('available_quantity')} className="inline-flex items-center gap-1 hover:text-[#172554]">
                      Stock (Avail / Total) <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[var(--muted-foreground)]">
                      Loading catalog page...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--muted-foreground)]">
                      No products matched your search/filters.
                    </td>
                  </tr>
                ) : (
                  items.map((p) => (
                    <tr key={p.id} className="hover:bg-blue-50/45">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-[#2563EB]">{p.product_code}</div>
                        <div className="font-mono text-[11px] text-[var(--muted-foreground)]">{p.sku}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#172554]">{p.name}</td>
                      <td className="px-4 py-3">
                        <div>{p.category}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {p.pixel_pitch} · {p.screen_size}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{p.barcode}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(p.rental_rate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-[#172554]">{p.available_quantity}</span> / {p.stock_quantity}
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag
                          tone={
                            p.availability_status === 'Available'
                              ? 'success'
                              : p.availability_status === 'Partially Reserved'
                              ? 'warning'
                              : 'danger'
                          }
                        >
                          {p.availability_status}
                        </StatusTag>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(p)}
                            title="Inspect QR & Barcode"
                            className="rounded-lg p-1.5 text-[#2563EB] hover:bg-blue-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadProductLabelPdf(p, settings)}
                            title="Download Barcode & QR Label PDF"
                            className="rounded-lg p-1.5 text-[#172554] hover:bg-[var(--accent)]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {canMutate && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                title="Edit product"
                                className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(p)}
                                title="Delete product"
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] bg-white/50 px-4 py-3 text-xs">
            <span className="text-[var(--muted-foreground)] tabular-nums">
              Server Page {page} of {totalPages} · {total} SKUs indexed
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2.5 py-1 hover:bg-[var(--accent)] disabled:opacity-45"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2.5 py-1 hover:bg-[var(--accent)] disabled:opacity-45"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Product · ${editing.product_code}` : 'Add LED Product / Equipment'}
        description="Auto-generates scannable QR code, EAN-13 barcode, and linked warehouse inventory block."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Product Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">SKU</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                placeholder="e.g. LED-P39-OUT-500"
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              >
                <option value="Indoor LED Screen">Indoor LED Screen</option>
                <option value="Outdoor LED Screen">Outdoor LED Screen</option>
                <option value="Stage Rental Package">Stage Rental Package</option>
                <option value="Video Processor">Video Processor</option>
                <option value="Trussing & Rigging">Trussing & Rigging</option>
                <option value="Power & Cabling">Power & Cabling</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Pixel Pitch / Spec</label>
              <input
                type="text"
                value={form.pixel_pitch}
                onChange={(e) => setForm((f) => ({ ...f, pixel_pitch: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Screen / Cabinet Size</label>
              <input
                type="text"
                value={form.screen_size}
                onChange={(e) => setForm((f) => ({ ...f, screen_size: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Barcode (leave blank to auto-generate)</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                placeholder="Auto EAN-13"
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Daily Rental Rate (PKR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.rental_rate}
                onChange={(e) => setForm((f) => ({ ...f, rental_rate: Number(e.target.value) || 0 }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Replacement / Sale Price (PKR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.unit_price}
                onChange={(e) => setForm((f) => ({ ...f, unit_price: Number(e.target.value) || 0 }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Total Stock Quantity</label>
              <input
                type="number"
                min={0}
                required
                value={form.stock_quantity}
                onChange={(e) => setForm((f) => ({ ...f, stock_quantity: Number(e.target.value) || 0 }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Product Code (optional)</label>
              <input
                type="text"
                value={form.product_code}
                disabled={!!editing}
                onChange={(e) => setForm((f) => ({ ...f, product_code: e.target.value }))}
                placeholder="Auto PRD-XXXX"
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs disabled:bg-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Technical Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border border-[var(--input)] bg-white p-2.5 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-55"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail + QR/Barcode Modal */}
      <Modal
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `${detailTarget.name} (${detailTarget.product_code})` : ''}
        description="Product specification, warehouse availability, QR Code & Code128/EAN-13 Barcode"
        maxWidthClass="max-w-2xl"
        footer={
          detailTarget && (
            <button
              type="button"
              onClick={() => void downloadProductLabelPdf(detailTarget, settings)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Download 100×62mm Label PDF
            </button>
          )
        }
      >
        {detailTarget && (
          <div className="space-y-4">
            <BarcodeQrWidget
              qrValue={detailTarget.qr_code_value}
              barcodeValue={detailTarget.barcode}
              title="Flight Case / Equipment Label"
              subtitle={`SKU: ${detailTarget.sku} · ${detailTarget.pixel_pitch} · ${detailTarget.screen_size}`}
              onPrintLabel={() => void downloadProductLabelPdf(detailTarget, settings)}
            />
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-xl border border-[var(--border)] bg-white/75 p-2.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">Daily Rate</div>
                <div className="font-mono font-bold">{formatCurrency(detailTarget.rental_rate)}</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-white/75 p-2.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">Sale Value</div>
                <div className="font-mono font-bold">{formatCurrency(detailTarget.unit_price)}</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-white/75 p-2.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">Stock Status</div>
                <div className="font-mono font-bold">
                  {detailTarget.available_quantity} avail / {detailTarget.stock_quantity} total
                </div>
              </div>
            </div>
            {detailTarget.description && (
              <div className="rounded-xl border border-[var(--border)] bg-white/75 p-3 text-xs text-[#172554]">
                {detailTarget.description}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Product"
        description="Products allocated to active bookings cannot be deleted until equipment is returned."
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Delete Product
            </button>
          </>
        }
      >
        <div className="text-xs text-[#172554]">
          Delete <strong>{deleteTarget?.name}</strong> ({deleteTarget?.product_code})?
        </div>
      </Modal>
    </div>
  );
}
