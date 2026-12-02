import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Eye,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import type { PrintableReceiptData } from '../lib/pdfGenerator';
import { BarcodeQrWidget } from '../components/BarcodeQrWidget';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface AllocationItem {
  id?: string;
  product_id: string;
  product_name?: string;
  qty_allocated: number;
  rental_days: number;
  daily_rate: number;
  line_total?: number;
  dispatch_status?: string;
  damaged_qty?: number;
  missing_qty?: number;
  return_notes?: string;
}

interface BookingRow {
  id: string;
  booking_number: string;
  event_name: string;
  client_id: string;
  client_name: string;
  venue: string;
  city: string;
  start_date: string;
  end_date: string;
  setup_date: string;
  dismantle_date: string;
  screen_width_ft: number;
  screen_height_ft: number;
  total_sqft: number;
  total_panels: number;
  vehicle_id: string;
  vehicle_name: string;
  lead_staff_id: string;
  lead_staff_name: string;
  total_amount: number;
  advance_paid: number;
  balance_due: number;
  qr_code_value: string;
  status: string;
  notes: string;
  allocations: AllocationItem[];
}

interface ClientOpt { id: string; name: string }
interface ProductOpt { id: string; product_code: string; name: string; rental_rate: number; available_quantity: number }
interface VehicleOpt { id: string; vehicle_number: string; vehicle_type: string }
interface StaffOpt { id: string; name: string; role_title: string }

export function BookingsPage() {
  const { notify, hasPermission } = useAuth();
  const canMutate = hasPermission('bookings');

  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [clients, setClients] = useState<ClientOpt[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOpt[]>([]);
  const [staffList, setStaffList] = useState<StaffOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detailTarget, setDetailTarget] = useState<BookingRow | null>(null);
  const [returnTarget, setReturnTarget] = useState<BookingRow | null>(null);
  const [damagedQty, setDamagedQty] = useState(0);
  const [missingQty, setMissingQty] = useState(0);
  const [returnNotes, setReturnNotes] = useState('All LED cabinets inspected & returned to rack');

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    client_id: '',
    event_name: '',
    venue: '',
    city: 'Lahore',
    start_date: today,
    end_date: today,
    setup_date: today,
    dismantle_date: today,
    screen_width_ft: 20,
    screen_height_ft: 10,
    vehicle_id: '',
    lead_staff_id: '',
    advance_paid: 0,
    notes: '',
  });
  const [allocations, setAllocations] = useState<AllocationItem[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bkRes, clRes, prRes, trRes, stRes] = await Promise.all([
        apiRequest<BookingRow[]>('/bookings'),
        apiRequest<ClientOpt[]>('/clients'),
        apiRequest<ProductOpt[]>('/products/all'),
        apiRequest<VehicleOpt[]>('/trips'),
        apiRequest<StaffOpt[]>('/staff'),
      ]);
      setBookings(bkRes);
      setClients(clRes);
      setProducts(prRes);
      setVehicles(trRes);
      setStaffList(stRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load bookings', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code');
    if (code && bookings.length > 0) {
      const hit = bookings.find((b) => b.booking_number.toLowerCase() === code.toLowerCase());
      if (hit) setDetailTarget(hit);
    }
  }, [bookings]);

  const openCreateModal = () => {
    const firstProd = products[0];
    setForm({
      client_id: clients[0]?.id || '',
      event_name: '',
      venue: '',
      city: 'Lahore',
      start_date: today,
      end_date: today,
      setup_date: today,
      dismantle_date: today,
      screen_width_ft: 20,
      screen_height_ft: 10,
      vehicle_id: vehicles[0]?.id || '',
      lead_staff_id: staffList[0]?.id || '',
      advance_paid: 0,
      notes: '',
    });
    setAllocations(
      firstProd
        ? [{ product_id: firstProd.id, qty_allocated: 10, rental_days: 1, daily_rate: firstProd.rental_rate }]
        : []
    );
    setCreateOpen(true);
  };

  const computedTotal = allocations.reduce(
    (sum, a) => sum + (Number(a.qty_allocated) || 0) * (Number(a.rental_days) || 1) * (Number(a.daily_rate) || 0),
    0
  );

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          total_sqft: Number(form.screen_width_ft) * Number(form.screen_height_ft),
          total_amount: computedTotal,
          allocations,
        }),
      });
      notify('Event booking reserved & equipment allocated');
      setCreateOpen(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Booking conflict or save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async (bk: BookingRow) => {
    try {
      await apiRequest(`/bookings/${bk.id}/dispatch`, { method: 'POST' });
      notify(`Dispatched equipment for ${bk.booking_number}`);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Dispatch failed', 'error');
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    try {
      await apiRequest(`/bookings/${returnTarget.id}/return`, {
        method: 'POST',
        body: JSON.stringify({
          damaged_qty: damagedQty,
          missing_qty: missingQty,
          return_notes: returnNotes,
        }),
      });
      notify(`Equipment returned for ${returnTarget.booking_number}`);
      setReturnTarget(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Return processing failed', 'error');
    }
  };

  const handleDeleteBooking = async (bk: BookingRow) => {
    try {
      await apiRequest(`/bookings/${bk.id}`, { method: 'DELETE' });
      notify(`Cancelled & removed ${bk.booking_number}`);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const openBookingReceipt = (bk: BookingRow) => {
    setActiveReceipt({
      title: 'Event Booking Confirmation',
      receiptNumber: bk.booking_number,
      dateTime: `${bk.start_date} to ${bk.end_date}`,
      partyLabel: 'Client',
      partyName: bk.client_name,
      referenceLabel: 'Event & Venue',
      referenceValue: `${bk.event_name} · ${bk.venue}`,
      paymentMethod: 'Booking Reservation',
      totalAmount: bk.total_amount,
      paidAmount: bk.advance_paid,
      remainingBalance: bk.balance_due,
      description: `${bk.total_sqft} Sq.Ft (${bk.total_panels} units) · Setup ${bk.setup_date}`,
      qrValue: bk.qr_code_value || `VT:BK:${bk.booking_number}`,
      items: (bk.allocations || []).map((a) => ({
        name: a.product_name || a.product_id,
        qty: a.qty_allocated,
        days: a.rental_days,
        unit_price: a.daily_rate,
        line_total: a.line_total || a.qty_allocated * a.rental_days * a.daily_rate,
      })),
    });
    setReceiptOpen(true);
  };

  const filtered = bookings.filter((b) => {
    if (statusFilter !== 'All' && b.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.booking_number.toLowerCase().includes(q) ||
      b.event_name.toLowerCase().includes(q) ||
      b.client_name.toLowerCase().includes(q) ||
      b.venue.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <PageHeader
        title="Event Bookings & Equipment Allocation"
        subtitle="Schedule LED screen installations with date-overlap conflict checks, dispatch tracking & return inspection"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canMutate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                New Event Booking
              </button>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search booking #, event, client, venue..."
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs"
              />
            </div>
            <select
              aria-label="Booking status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
            >
              <option value="All">All Statuses</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Dispatched">Dispatched</option>
              <option value="Live Event">Live Event</option>
              <option value="Returned">Returned</option>
            </select>
          </div>
          <span className="text-xs text-[var(--muted-foreground)] tabular-nums">{filtered.length} bookings</span>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                  <th className="px-4 py-3">Booking #</th>
                  <th className="px-4 py-3">Event & Venue</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Dates (Setup → Dismantle)</th>
                  <th className="px-4 py-3 text-right">Screen Size / Units</th>
                  <th className="px-4 py-3 text-right">Total / Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {filtered.map((bk) => (
                  <tr key={bk.id} className="hover:bg-blue-50/45">
                    <td className="px-4 py-3 font-mono font-semibold text-[#2563EB]">{bk.booking_number}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172554]">{bk.event_name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {bk.venue}, {bk.city}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium">{bk.client_name}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div>{bk.start_date} → {bk.end_date}</div>
                      <div className="text-[var(--muted-foreground)]">
                        Setup {bk.setup_date} · Out {bk.dismantle_date}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <div>{bk.total_sqft} Sq.Ft</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{bk.total_panels} units</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#172554]">{formatCurrency(bk.total_amount)}</div>
                      <div className="text-[11px] text-rose-600">Due: {formatCurrency(bk.balance_due)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        tone={
                          bk.status === 'Returned'
                            ? 'success'
                            : bk.status === 'Dispatched' || bk.status === 'Live Event'
                            ? 'warning'
                            : 'primary'
                        }
                      >
                        {bk.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(bk)}
                          title="Inspect booking & QR"
                          className="rounded-lg p-1.5 text-[#2563EB] hover:bg-blue-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openBookingReceipt(bk)}
                          title="Print confirmation slip"
                          className="rounded-lg p-1.5 text-[#172554] hover:bg-[var(--accent)]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {canMutate && bk.status === 'Confirmed' && (
                          <button
                            type="button"
                            onClick={() => void handleDispatch(bk)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 font-semibold text-[#2563EB] hover:bg-blue-100"
                          >
                            <Truck className="h-3 w-3" /> Dispatch
                          </button>
                        )}
                        {canMutate && (bk.status === 'Dispatched' || bk.status === 'Live Event') && (
                          <button
                            type="button"
                            onClick={() => {
                              setReturnTarget(bk);
                              setDamagedQty(0);
                              setMissingQty(0);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <RotateCcw className="h-3 w-3" /> Return
                          </button>
                        )}
                        {canMutate && bk.status !== 'Dispatched' && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteBooking(bk)}
                            title="Delete booking"
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create Booking Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule New LED Screen Event Booking"
        description="Checks real date-overlap availability before locking LED panels, trussing, and fleet."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreateBooking} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Client</label>
              <select
                required
                value={form.client_id}
                onChange={(e) => setForm((f) => ({ ...f, client_id: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Event Name</label>
              <input
                type="text"
                required
                value={form.event_name}
                onChange={(e) => setForm((f) => ({ ...f, event_name: e.target.value }))}
                placeholder="e.g. TechSummit 2026 Keynote Stage"
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Venue</label>
              <input
                type="text"
                required
                value={form.venue}
                onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Setup Date (Reservation Start)</label>
              <input
                type="date"
                required
                value={form.setup_date}
                onChange={(e) => setForm((f) => ({ ...f, setup_date: e.target.value, start_date: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Dismantle Date (Reservation End)</label>
              <input
                type="date"
                required
                value={form.dismantle_date}
                onChange={(e) => setForm((f) => ({ ...f, dismantle_date: e.target.value, end_date: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Width (ft)</label>
                <input
                  type="number"
                  min={1}
                  value={form.screen_width_ft}
                  onChange={(e) => setForm((f) => ({ ...f, screen_width_ft: Number(e.target.value) || 1 }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Height (ft)</label>
                <input
                  type="number"
                  min={1}
                  value={form.screen_height_ft}
                  onChange={(e) => setForm((f) => ({ ...f, screen_height_ft: Number(e.target.value) || 1 }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Advance Deposit (PKR)</label>
              <input
                type="number"
                min={0}
                value={form.advance_paid}
                onChange={(e) => setForm((f) => ({ ...f, advance_paid: Number(e.target.value) || 0 }))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
          </div>

          {/* Equipment Allocations */}
          <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-white/75 p-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#172554]">LED Equipment & Controllers Allocated</div>
              <button
                type="button"
                onClick={() => {
                  const p = products[0];
                  if (!p) return;
                  setAllocations((prev) => [
                    ...prev,
                    { product_id: p.id, qty_allocated: 1, rental_days: 1, daily_rate: p.rental_rate },
                  ]);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB]"
              >
                <Plus className="h-3 w-3" /> Add Equipment Row
              </button>
            </div>
            {allocations.map((al, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <select
                  value={al.product_id}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setAllocations((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, product_id: e.target.value, daily_rate: p?.rental_rate ?? row.daily_rate }
                          : row
                      )
                    );
                  }}
                  className="col-span-5 h-8 rounded-xl border border-[var(--input)] bg-white px-2 text-xs"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.available_quantity} avail)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  title="Qty"
                  value={al.qty_allocated}
                  onChange={(e) =>
                    setAllocations((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, qty_allocated: Number(e.target.value) || 1 } : row))
                    )
                  }
                  className="col-span-2 h-8 rounded-xl border border-[var(--input)] bg-white px-2 font-mono text-xs"
                />
                <input
                  type="number"
                  min={1}
                  title="Days"
                  value={al.rental_days}
                  onChange={(e) =>
                    setAllocations((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, rental_days: Number(e.target.value) || 1 } : row))
                    )
                  }
                  className="col-span-2 h-8 rounded-xl border border-[var(--input)] bg-white px-2 font-mono text-xs"
                />
                <input
                  type="number"
                  min={0}
                  title="Daily rate"
                  value={al.daily_rate}
                  onChange={(e) =>
                    setAllocations((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, daily_rate: Number(e.target.value) || 0 } : row))
                    )
                  }
                  className="col-span-2 h-8 rounded-xl border border-[var(--input)] bg-white px-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setAllocations((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex justify-end pt-1 text-xs font-bold text-[#172554]">
              Calculated Booking Total: {formatCurrency(computedTotal)}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              {saving ? 'Checking Dates...' : 'Confirm Booking & Reserve Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Equipment Return Modal */}
      <Modal
        open={!!returnTarget}
        onClose={() => setReturnTarget(null)}
        title={`Equipment Return Check-in · ${returnTarget?.booking_number || ''}`}
        description="Log any damaged or missing LED cabinets/processors and release remaining stock back to Available."
      >
        <form onSubmit={handleConfirmReturn} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Damaged Units</label>
              <input
                type="number"
                min={0}
                value={damagedQty}
                onChange={(e) => setDamagedQty(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Missing Units</label>
              <input
                type="number"
                min={0}
                value={missingQty}
                onChange={(e) => setMissingQty(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Inspection Notes</label>
            <textarea
              rows={2}
              value={returnNotes}
              onChange={(e) => setReturnNotes(e.target.value)}
              className="w-full rounded-xl border border-[var(--input)] bg-white p-2.5 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReturnTarget(null)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Complete Return & Release Stock
            </button>
          </div>
        </form>
      </Modal>

      {/* Booking Detail Modal */}
      <Modal
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `${detailTarget.booking_number} · ${detailTarget.event_name}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <BarcodeQrWidget
              qrValue={detailTarget.qr_code_value || `VT:BK:${detailTarget.booking_number}`}
              title="Dispatch Gate Pass QR"
              subtitle={`${detailTarget.venue}, ${detailTarget.city}`}
            />
            <div className="rounded-xl border border-[var(--border)] bg-white/80 p-3 space-y-2">
              <div className="font-semibold text-[#172554]">Allocated Equipment</div>
              {(detailTarget.allocations || []).map((al, i) => (
                <div key={i} className="flex justify-between border-t border-[var(--border)] pt-1.5">
                  <span>{al.product_name || al.product_id}</span>
                  <span className="font-mono">
                    {al.qty_allocated} × {al.rental_days}d @ {formatCurrency(al.daily_rate)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <ReceiptPreviewModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receipt={activeReceipt}
      />
    </div>
  );
}
