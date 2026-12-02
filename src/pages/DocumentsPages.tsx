import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRightLeft,
  CreditCard,
  Download,
  Eye,
  Maximize2,
  Minimize2,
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
import { downloadDocumentPdf, type DocumentLineItem, type PrintableReceiptData } from '../lib/pdfGenerator';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface ClientRow {
  id: string;
  name: string;
  phone: string;
  email: string;
}

interface ProductRow {
  id: string;
  product_code: string;
  name: string;
  rental_rate: number;
}

interface QuotationRow {
  id: string;
  quote_number: string;
  client_id: string;
  client_name: string;
  client_phone: string;
  client_email: string;
  event_name: string;
  venue: string;
  event_date: string;
  valid_until: string;
  items_json: string;
  subtotal: number;
  discount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  terms: string;
  notes: string;
  qr_code_value: string;
  status: string;
  converted_booking_id: string;
  converted_invoice_id: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  client_id: string;
  client_name: string;
  client_phone: string;
  client_email: string;
  booking_id: string;
  booking_number: string;
  issue_date: string;
  due_date: string;
  items_json: string;
  subtotal: number;
  discount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  terms: string;
  notes: string;
  qr_code_value: string;
  status: string;
}

interface LiveDocModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'Invoice' | 'Quotation';
  clients: ClientRow[];
  products: ProductRow[];
  initialData: {
    id?: string;
    docNumber: string;
    client_id: string;
    eventOrRef: string;
    venue: string;
    dateValue: string;
    dueValue: string;
    discount: number;
    tax_rate: number;
    paid_amount: number;
    terms: string;
    notes: string;
    status: string;
    items: DocumentLineItem[];
  };
  onSaved: () => Promise<void>;
}

function LiveSplitDocumentModal({
  open,
  onClose,
  mode,
  clients,
  products,
  initialData,
  onSaved,
}: LiveDocModalProps) {
  const { settings, notify } = useAuth();
  const [form, setForm] = useState(initialData);
  const [fullPreview, setFullPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    setForm(initialData);
    setFullPreview(false);
  }, [initialData, open]);

  const qrCodeString = `${mode === 'Invoice' ? 'VT:INV:' : 'VT:QT:'}${form.docNumber || 'PREVIEW'}`;
  useEffect(() => {
    if (!open) return;
    QRCode.toDataURL(qrCodeString, { width: 120, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [qrCodeString, open]);

  const selectedClient = clients.find((c) => c.id === form.client_id);
  const subtotal = form.items.reduce((s, it) => s + it.qty * it.days * it.unit_price, 0);
  const taxable = Math.max(0, subtotal - form.discount);
  const taxAmount = Math.round(taxable * (form.tax_rate / 100));
  const totalAmount = taxable + taxAmount;
  const balanceDue = Math.max(0, totalAmount - form.paid_amount);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client_id || form.items.length === 0) {
      notify('Select a client and at least one line item', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload =
        mode === 'Quotation'
          ? {
              client_id: form.client_id,
              event_name: form.eventOrRef,
              venue: form.venue,
              event_date: form.dateValue,
              valid_until: form.dueValue,
              discount: form.discount,
              tax_rate: form.tax_rate,
              terms: form.terms,
              notes: form.notes,
              status: form.status,
              items: form.items,
            }
          : {
              client_id: form.client_id,
              issue_date: form.dateValue,
              due_date: form.dueValue,
              discount: form.discount,
              tax_rate: form.tax_rate,
              paid_amount: form.paid_amount,
              terms: form.terms,
              notes: form.notes,
              status: form.status,
              items: form.items,
            };

      const ep = mode === 'Quotation' ? '/quotations' : '/invoices';
      if (form.id) {
        await apiRequest(`${ep}/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify(`Updated ${mode} ${form.docNumber}`);
      } else {
        await apiRequest(ep, { method: 'POST', body: JSON.stringify(payload) });
        notify(`Created ${mode}`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : `Failed to save ${mode}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    await downloadDocumentPdf(
      mode,
      {
        docNumber: form.docNumber || `${mode.toUpperCase()}-DRAFT`,
        status: form.status,
        clientName: selectedClient?.name || 'Client',
        clientPhone: selectedClient?.phone,
        clientEmail: selectedClient?.email,
        secondaryLabel: mode === 'Quotation' ? 'Event' : 'Reference',
        secondaryValue: `${form.eventOrRef}${form.venue ? ` · ${form.venue}` : ''}`,
        dateLabel: mode === 'Quotation' ? 'Event Date' : 'Issue Date',
        dateValue: form.dateValue,
        dueLabel: mode === 'Quotation' ? 'Valid Until' : 'Due Date',
        dueValue: form.dueValue,
        items: form.items.map((it) => ({ ...it, line_total: it.qty * it.days * it.unit_price })),
        subtotal,
        discount: form.discount,
        taxRate: form.tax_rate,
        taxAmount,
        totalAmount,
        paidAmount: mode === 'Invoice' ? form.paid_amount : undefined,
        balanceDue: mode === 'Invoice' ? balanceDue : undefined,
        terms: form.terms,
        notes: form.notes,
        qrValue: qrCodeString,
      },
      settings
    );
    notify(`Downloaded ${form.docNumber || mode}.pdf`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${form.id ? 'Edit' : 'Create'} ${mode} · Side-by-Side Live Visual Preview`}
      description="Changes on the left editor immediately update the branded A4 print/PDF preview on the right."
      maxWidthClass="max-w-7xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFullPreview((f) => !f)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)]"
            >
              {fullPreview ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {fullPreview ? 'Show Split Editor' : 'Full-Size Preview'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={(e) => void handleSave(e)}
              disabled={saving}
              className="rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-55"
            >
              {saving ? 'Saving...' : `Save ${mode}`}
            </button>
          </div>
        </div>
      }
    >
      <div className={`grid grid-cols-1 gap-5 ${fullPreview ? '' : 'lg:grid-cols-12'}`}>
        {/* Left: Interactive Document Form Editor */}
        {!fullPreview && (
          <div className="space-y-3 lg:col-span-6 no-print">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Client</label>
                <select
                  value={form.client_id}
                  onChange={(e) => setForm((f) => ({ ...f, client_id: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                >
                  {mode === 'Quotation' ? (
                    <>
                      <option value="Draft">Draft</option>
                      <option value="Sent">Sent</option>
                      <option value="Approved">Approved</option>
                      <option value="Converted">Converted</option>
                    </>
                  ) : (
                    <>
                      <option value="Issued">Issued</option>
                      <option value="Partial">Partial</option>
                      <option value="Paid">Paid</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {mode === 'Quotation' ? 'Event Title' : 'Booking / Reference'}
                </label>
                <input
                  type="text"
                  value={form.eventOrRef}
                  onChange={(e) => setForm((f) => ({ ...f, eventOrRef: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Venue / Location</label>
                <input
                  type="text"
                  value={form.venue}
                  onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {mode === 'Quotation' ? 'Event Date' : 'Issue Date'}
                </label>
                <input
                  type="date"
                  value={form.dateValue}
                  onChange={(e) => setForm((f) => ({ ...f, dateValue: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {mode === 'Quotation' ? 'Valid Until' : 'Due Date'}
                </label>
                <input
                  type="date"
                  value={form.dueValue}
                  onChange={(e) => setForm((f) => ({ ...f, dueValue: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                />
              </div>
            </div>

            {/* Line Items Editor */}
            <div className="rounded-2xl border border-[var(--border)] bg-white/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#172554]">Line Items</span>
                <button
                  type="button"
                  onClick={() => {
                    const p = products[0];
                    setForm((f) => ({
                      ...f,
                      items: [
                        ...f.items,
                        {
                          product_id: p?.id,
                          product_code: p?.product_code,
                          name: p?.name || 'Custom LED Rental Service',
                          qty: 1,
                          days: 1,
                          unit_price: p?.rental_rate || 5000,
                          line_total: p?.rental_rate || 5000,
                        },
                      ],
                    }));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB]"
                >
                  <Plus className="h-3 w-3" /> Add Item
                </button>
              </div>

              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {form.items.map((it, idx) => (
                  <div key={idx} className="rounded-xl border border-[var(--border)] bg-white p-2 space-y-1.5">
                    <div className="flex gap-1.5">
                      <select
                        value={it.product_id || ''}
                        onChange={(e) => {
                          const p = products.find((x) => x.id === e.target.value);
                          if (!p) return;
                          setForm((f) => ({
                            ...f,
                            items: f.items.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    product_id: p.id,
                                    product_code: p.product_code,
                                    name: p.name,
                                    unit_price: p.rental_rate,
                                  }
                                : row
                            ),
                          }));
                        }}
                        className="h-8 w-44 rounded-lg border border-[var(--input)] bg-white px-2 text-xs"
                      >
                        <option value="">Custom Line</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={it.name}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            items: f.items.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                          }))
                        }
                        className="h-8 flex-1 rounded-lg border border-[var(--input)] bg-white px-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))
                        }
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)]">Qty</span>
                        <input
                          type="number"
                          min={1}
                          value={it.qty}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((row, i) =>
                                i === idx ? { ...row, qty: Math.max(1, Number(e.target.value) || 1) } : row
                              ),
                            }))
                          }
                          className="h-7 w-full rounded-lg border border-[var(--input)] bg-white px-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)]">Days</span>
                        <input
                          type="number"
                          min={1}
                          value={it.days}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((row, i) =>
                                i === idx ? { ...row, days: Math.max(1, Number(e.target.value) || 1) } : row
                              ),
                            }))
                          }
                          className="h-7 w-full rounded-lg border border-[var(--input)] bg-white px-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)]">Rate (PKR)</span>
                        <input
                          type="number"
                          min={0}
                          value={it.unit_price}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((row, i) =>
                                i === idx ? { ...row, unit_price: Math.max(0, Number(e.target.value) || 0) } : row
                              ),
                            }))
                          }
                          className="h-7 w-full rounded-lg border border-[var(--input)] bg-white px-2 font-mono text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Discount (PKR)</label>
                <input
                  type="number"
                  min={0}
                  value={form.discount}
                  onChange={(e) => setForm((f) => ({ ...f, discount: Math.max(0, Number(e.target.value) || 0) }))}
                  className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Tax (%)</label>
                <input
                  type="number"
                  min={0}
                  value={form.tax_rate}
                  onChange={(e) => setForm((f) => ({ ...f, tax_rate: Math.max(0, Number(e.target.value) || 0) }))}
                  className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs"
                />
              </div>
              {mode === 'Invoice' && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Initial Paid (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.paid_amount}
                    disabled={!!form.id}
                    onChange={(e) => setForm((f) => ({ ...f, paid_amount: Math.max(0, Number(e.target.value) || 0) }))}
                    className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs disabled:bg-slate-100"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Terms & Conditions</label>
              <textarea
                rows={2}
                value={form.terms}
                onChange={(e) => setForm((f) => ({ ...f, terms: e.target.value }))}
                className="w-full rounded-xl border border-[var(--input)] bg-white p-2 text-xs"
              />
            </div>
          </div>
        )}

        {/* Right: Live Branded A4 Document Visual Preview */}
        <div className={fullPreview ? 'mx-auto w-full max-w-3xl' : 'lg:col-span-6'}>
          <div className="print-area rounded-2xl border border-slate-200 bg-white p-6 text-[#172554] shadow-sm">
            {/* Company Branding Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#172554] font-display text-sm font-bold text-white">
                  VT
                </div>
                <div>
                  <div className="font-display text-base font-bold">{settings.company_name}</div>
                  <div className="text-[11px] text-slate-500">{settings.address}</div>
                  <div className="text-[11px] text-slate-500">
                    {settings.phone} · {settings.email} · {settings.tax_number}
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-lg font-bold uppercase tracking-wide text-[#2563EB]">
                  {mode}
                </div>
                <div className="font-mono text-xs font-semibold">{form.docNumber || 'AUTO-GENERATED'}</div>
                <div className="mt-1">
                  <StatusTag tone="primary">{form.status}</StatusTag>
                </div>
              </div>
            </div>

            {/* Client & Dates Box */}
            <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl bg-[#F4F7FC] p-3.5 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Bill To</div>
                <div className="mt-1 font-semibold text-[#172554]">{selectedClient?.name || 'Select Client'}</div>
                <div className="text-[11px] text-slate-600">
                  {selectedClient?.phone} {selectedClient?.email ? `· ${selectedClient.email}` : ''}
                </div>
                {form.eventOrRef && (
                  <div className="mt-1 text-[11px] text-slate-700">
                    {mode === 'Quotation' ? 'Event' : 'Ref'}: {form.eventOrRef}
                    {form.venue ? ` · ${form.venue}` : ''}
                  </div>
                )}
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Schedule</div>
                <div className="mt-1 text-[11px]">
                  {mode === 'Quotation' ? 'Event Date' : 'Issue Date'}: <span className="font-mono font-semibold">{form.dateValue}</span>
                </div>
                <div className="text-[11px]">
                  {mode === 'Quotation' ? 'Valid Until' : 'Due Date'}: <span className="font-mono font-semibold">{form.dueValue}</span>
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#172554] text-white">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Days</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {form.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-mono">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium">{it.name}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{it.days}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(it.unit_price)}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(it.qty * it.days * it.unit_price)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* QR + Totals */}
            <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {qrUrl && <img src={qrUrl} alt="Document QR" className="h-16 w-16 rounded-lg border border-slate-200" />}
                <div className="text-[10px] text-slate-500">
                  <div className="font-mono font-semibold">{qrCodeString}</div>
                  <div>Scan to verify document</div>
                </div>
              </div>

              <div className="w-60 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(form.discount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tax ({form.tax_rate}%)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(taxAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold text-[#172554]">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">{formatCurrency(totalAmount)}</span>
                </div>
                {mode === 'Invoice' && (
                  <>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Paid</span>
                      <span className="font-mono tabular-nums">{formatCurrency(form.paid_amount)}</span>
                    </div>
                    <div className="flex justify-between text-rose-600 font-bold">
                      <span>Balance Due</span>
                      <span className="font-mono tabular-nums">{formatCurrency(balanceDue)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Footer Terms & Bank */}
            <div className="mt-5 flex items-end justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500">
              <div className="max-w-md space-y-0.5">
                <div className="font-semibold text-[#172554]">Terms & Settlement:</div>
                <div>{form.terms || settings.default_terms}</div>
                <div>{settings.bank_details}</div>
              </div>
              <div className="text-center">
                <div className="mb-3 h-5 w-32 border-b border-slate-400" />
                <div>Authorized Signature</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function QuotationsPage() {
  const { settings, notify, hasPermission } = useAuth();
  const canMutate = hasPermission('quotations');
  const [rows, setRows] = useState<QuotationRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<QuotationRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, cRes, pRes] = await Promise.all([
        apiRequest<QuotationRow[]>('/quotations'),
        apiRequest<ClientRow[]>('/clients'),
        apiRequest<ProductRow[]>('/products/all'),
      ]);
      setRows(qRes);
      setClients(cRes);
      setProducts(pRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load quotations', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const today = new Date().toISOString().slice(0, 10);

  const initialModalData = editing
    ? {
        id: editing.id,
        docNumber: editing.quote_number,
        client_id: editing.client_id,
        eventOrRef: editing.event_name,
        venue: editing.venue,
        dateValue: editing.event_date,
        dueValue: editing.valid_until,
        discount: editing.discount,
        tax_rate: editing.tax_rate,
        paid_amount: 0,
        terms: editing.terms,
        notes: editing.notes,
        status: editing.status,
        items: JSON.parse(editing.items_json || '[]') as DocumentLineItem[],
      }
    : {
        docNumber: `${settings.quotation_prefix}-NEW`,
        client_id: clients[0]?.id || '',
        eventOrRef: 'Corporate LED Screen Package',
        venue: 'Expo Center',
        dateValue: today,
        dueValue: today,
        discount: 0,
        tax_rate: settings.tax_rate_pct ?? 16,
        paid_amount: 0,
        terms: settings.default_terms,
        notes: '',
        status: 'Sent',
        items: products[0]
          ? [
              {
                product_id: products[0].id,
                product_code: products[0].product_code,
                name: products[0].name,
                qty: 10,
                days: 1,
                unit_price: products[0].rental_rate,
                line_total: 10 * products[0].rental_rate,
              },
            ]
          : [],
      };

  const convertToBooking = async (q: QuotationRow) => {
    try {
      await apiRequest(`/quotations/${q.id}/convert-booking`, { method: 'POST' });
      notify(`Converted ${q.quote_number} into Event Booking`);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed', 'error');
    }
  };

  const convertToInvoice = async (q: QuotationRow) => {
    try {
      await apiRequest(`/quotations/${q.id}/convert-invoice`, { method: 'POST' });
      notify(`Converted ${q.quote_number} into Tax Invoice`);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Conversion failed', 'error');
    }
  };

  const filtered = rows.filter(
    (r) =>
      r.quote_number.toLowerCase().includes(search.toLowerCase()) ||
      r.client_name.toLowerCase().includes(search.toLowerCase()) ||
      r.event_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <PageHeader
        title="Quotations & Proposals"
        subtitle="Build LED rental proposals with side-by-side live branded preview, PDF download, and one-click conversion"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canMutate && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" /> New Quotation
              </button>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        <div className="glass-card flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quote #, client, event..."
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs"
            />
          </div>
          <span className="text-xs text-[var(--muted-foreground)]">{filtered.length} quotations</span>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                  <th className="px-4 py-3">Quote #</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Event & Venue</th>
                  <th className="px-4 py-3">Valid Until</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {filtered.map((q) => (
                  <tr key={q.id} className="hover:bg-blue-50/45">
                    <td className="px-4 py-3 font-mono font-semibold text-[#2563EB]">{q.quote_number}</td>
                    <td className="px-4 py-3 font-medium text-[#172554]">{q.client_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{q.event_name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{q.venue}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">{q.valid_until}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(q.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag tone={q.status === 'Converted' ? 'success' : q.status === 'Approved' ? 'primary' : 'neutral'}>
                        {q.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(q);
                            setEditorOpen(true);
                          }}
                          title="Open Split Live Preview & Edit"
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#2563EB] hover:bg-blue-100"
                        >
                          <Eye className="h-3 w-3" /> Preview / Edit
                        </button>
                        {canMutate && !q.converted_booking_id && (
                          <button
                            type="button"
                            onClick={() => void convertToBooking(q)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2 py-1 font-medium hover:bg-[var(--accent)]"
                          >
                            <ArrowRightLeft className="h-3 w-3" /> To Booking
                          </button>
                        )}
                        {canMutate && !q.converted_invoice_id && (
                          <button
                            type="button"
                            onClick={() => void convertToInvoice(q)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-2 py-1 font-medium hover:bg-[var(--accent)]"
                          >
                            <ArrowRightLeft className="h-3 w-3" /> To Invoice
                          </button>
                        )}
                        {canMutate && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/quotations/${q.id}`, { method: 'DELETE' });
                              notify(`Deleted ${q.quote_number}`);
                              await load();
                            }}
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

      <LiveSplitDocumentModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        mode="Quotation"
        clients={clients}
        products={products}
        initialData={initialModalData}
        onSaved={load}
      />
    </div>
  );
}

export function InvoicesPage() {
  const { settings, notify, hasPermission } = useAuth();
  const canMutate = hasPermission('invoices');
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceRow | null>(null);

  const [payModalTarget, setPayModalTarget] = useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('TXN-IBFT');

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [iRes, cRes, pRes] = await Promise.all([
        apiRequest<InvoiceRow[]>('/invoices'),
        apiRequest<ClientRow[]>('/clients'),
        apiRequest<ProductRow[]>('/products/all'),
      ]);
      setRows(iRes);
      setClients(cRes);
      setProducts(pRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load invoices', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const today = new Date().toISOString().slice(0, 10);

  const initialModalData = editing
    ? {
        id: editing.id,
        docNumber: editing.invoice_number,
        client_id: editing.client_id,
        eventOrRef: editing.booking_number || 'Direct Rental Billing',
        venue: '',
        dateValue: editing.issue_date,
        dueValue: editing.due_date,
        discount: editing.discount,
        tax_rate: editing.tax_rate,
        paid_amount: editing.paid_amount,
        terms: editing.terms,
        notes: editing.notes,
        status: editing.status,
        items: JSON.parse(editing.items_json || '[]') as DocumentLineItem[],
      }
    : {
        docNumber: `${settings.invoice_prefix}-NEW`,
        client_id: clients[0]?.id || '',
        eventOrRef: 'Event Rental Settlement',
        venue: '',
        dateValue: today,
        dueValue: today,
        discount: 0,
        tax_rate: settings.tax_rate_pct ?? 16,
        paid_amount: 0,
        terms: settings.default_terms,
        notes: '',
        status: 'Issued',
        items: products[0]
          ? [
              {
                product_id: products[0].id,
                product_code: products[0].product_code,
                name: products[0].name,
                qty: 10,
                days: 1,
                unit_price: products[0].rental_rate,
                line_total: 10 * products[0].rental_rate,
              },
            ]
          : [],
      };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTarget) return;
    try {
      const res = await apiRequest<{
        invoice: InvoiceRow;
        receipt: {
          receipt_number: string;
          client_name: string;
          invoice_number: string;
          payment_date: string;
          payment_method: string;
          total_amount: number;
          paid_amount: number;
          remaining_balance: number;
          description: string;
          qr_code_value: string;
        };
      }>(`/invoices/${payModalTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: payAmount,
          method: payMethod,
          reference_no: payRef,
        }),
      });
      notify(`Recorded payment & generated ${res.receipt.receipt_number}`);
      setPayModalTarget(null);
      await load();
      setActiveReceipt({
        title: 'Payment Receipt',
        receiptNumber: res.receipt.receipt_number,
        dateTime: res.receipt.payment_date,
        partyLabel: 'Client',
        partyName: res.receipt.client_name,
        referenceLabel: 'Invoice #',
        referenceValue: res.receipt.invoice_number,
        paymentMethod: res.receipt.payment_method,
        totalAmount: res.receipt.total_amount,
        paidAmount: res.receipt.paid_amount,
        remainingBalance: res.receipt.remaining_balance,
        description: res.receipt.description,
        qrValue: res.receipt.qr_code_value,
      });
      setReceiptOpen(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment recording failed', 'error');
    }
  };

  const filtered = rows.filter(
    (r) =>
      r.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
      r.client_name.toLowerCase().includes(search.toLowerCase()) ||
      r.booking_number.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <PageHeader
        title="Invoices & Client Billing"
        subtitle="Dedicated invoicing workspace with side-by-side live visual preview, partial payments & printable receipts"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canMutate && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" /> Create Invoice
              </button>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        <div className="glass-card flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, client, booking #..."
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs"
            />
          </div>
          <span className="text-xs text-[var(--muted-foreground)]">{filtered.length} invoices</span>
        </div>

        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/60 text-[var(--muted-foreground)]">
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Issue / Due</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-blue-50/45">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-[#2563EB]">{inv.invoice_number}</div>
                      {inv.booking_number && (
                        <div className="font-mono text-[11px] text-[var(--muted-foreground)]">{inv.booking_number}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#172554]">{inv.client_name}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {inv.issue_date} → {inv.due_date}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(inv.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                      {formatCurrency(inv.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-rose-600 tabular-nums">
                      {formatCurrency(inv.balance_due)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag tone={inv.status === 'Paid' ? 'success' : inv.status === 'Partial' ? 'warning' : 'primary'}>
                        {inv.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(inv);
                            setEditorOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#2563EB] hover:bg-blue-100"
                        >
                          <Pencil className="h-3 w-3" /> Preview / Edit
                        </button>
                        {canMutate && inv.balance_due > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayModalTarget(inv);
                              setPayAmount(inv.balance_due);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <CreditCard className="h-3 w-3" /> Pay
                          </button>
                        )}
                        {canMutate && inv.paid_amount === 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiRequest(`/invoices/${inv.id}`, { method: 'DELETE' });
                                notify(`Deleted ${inv.invoice_number}`);
                                await load();
                              } catch (err) {
                                notify(err instanceof Error ? err.message : 'Cannot delete invoice', 'error');
                              }
                            }}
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

      <LiveSplitDocumentModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        mode="Invoice"
        clients={clients}
        products={products}
        initialData={initialModalData}
        onSaved={load}
      />

      {/* Record Payment Modal */}
      <Modal
        open={!!payModalTarget}
        onClose={() => setPayModalTarget(null)}
        title={`Record Payment · ${payModalTarget?.invoice_number || ''}`}
        description="Creates a verified payment receipt and updates client receivables atomically."
      >
        <form onSubmit={handleRecordPayment} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Payment Amount (PKR)</label>
            <input
              type="number"
              min={1}
              max={payModalTarget?.balance_due}
              required
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
              className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 text-xs"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reference / IBFT #</label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayModalTarget(null)}
              className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Confirm & Print Receipt
            </button>
          </div>
        </form>
      </Modal>

      <ReceiptPreviewModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receipt={activeReceipt}
      />
    </div>
  );
}
