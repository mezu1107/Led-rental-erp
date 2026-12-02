import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, Receipt, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';
import { Modal } from '../components/ui/Modal';

interface LedProduct {
  id: string;
  sku: string;
  name: string;
  category_name: string;
  pitch: string;
  brightness_nits: number;
  cabinet_size: string;
  unit_price: number;
  finished_stock: number;
  image_url: string;
  status: string;
}

interface PosSale {
  id: string;
  receipt_number: string;
  customer_name: string;
  items_json: string;
  subtotal: number;
  tax_amount: number;
  discount: number;
  total_amount: number;
  payment_method: string;
  created_at: string;
}

export function PosCounterPage() {
  const { notify, hasPermission } = useAuth();
  const canCheckout = hasPermission('pos');

  const [products, setProducts] = useState<LedProduct[]>([]);
  const [recentSales, setRecentSales] = useState<PosSale[]>([]);
  const [search, setSearch] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in AV Integrator');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [discount, setDiscount] = useState(0);
  const [cart, setCart] = useState<Array<{ product: LedProduct; qty: number }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [receiptModal, setReceiptModal] = useState<PosSale | null>(null);

  const loadPosData = useCallback(async () => {
    try {
      const [prods, sales] = await Promise.all([
        apiRequest<LedProduct[]>('/products'),
        apiRequest<PosSale[]>('/pos/sales'),
      ]);
      setProducts(prods);
      setRecentSales(sales);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load POS catalog', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.pitch.toLowerCase().includes(q)
    );
  }, [products, search]);

  const addToCart = (product: LedProduct) => {
    if (product.finished_stock <= 0) {
      notify(`${product.name} is out of stock in the warehouse`, 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const nextQty = prev[idx].qty + 1;
        if (nextQty > product.finished_stock) {
          notify(`Max available stock is ${product.finished_stock} units`, 'error');
          return prev;
        }
        return prev.map((item, i) => (i === idx ? { ...item, qty: nextQty } : item));
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = item.qty + delta;
          if (next <= 0) return null;
          if (next > item.product.finished_stock) {
            notify(`Only ${item.product.finished_stock} available in warehouse`, 'error');
            return item;
          }
          return { ...item, qty: next };
        })
        .filter((x): x is { product: LedProduct; qty: number } => x !== null)
    );
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.unit_price * item.qty, 0),
    [cart]
  );
  const taxable = Math.max(0, subtotal - discount);
  const tax = Math.round(taxable * 0.16);
  const total = taxable + tax;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const sale = await apiRequest<PosSale>('/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName,
          discount,
          payment_method: paymentMethod,
          items: cart.map((c) => ({ product_id: c.product.id, qty: c.qty })),
        }),
      });
      notify(`Sale ${sale.receipt_number} completed & stock updated`);
      setCart([]);
      setDiscount(0);
      setReceiptModal(sale);
      await loadPosData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Quick Counter B2B POS"
        subtitle="Direct factory counter sales of LED cabinets & spare modules with live warehouse stock deduction"
      />

      <div className="grid grid-cols-1 gap-6 p-4 md:p-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search LED models by pitch, SKU, or model name..."
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] pl-9 pr-3 text-sm focus:border-[var(--ring)] focus:outline-none"
              />
            </div>
            <StatusTag tone="primary">{filteredProducts.length} Models</StatusTag>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map((p) => (
              <div
                key={p.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] transition-colors hover:border-[var(--primary)]/50"
              >
                <div className="relative h-32 w-full bg-slate-900">
                  <img
                    src={p.image_url || '/src/assets/images/led_cabinet_p25_1796220589715.jpg'}
                    alt={p.name}
                    className="h-full w-full object-cover opacity-90"
                  />
                  <div className="absolute right-2 top-2">
                    <StatusTag tone={p.finished_stock > 10 ? 'success' : p.finished_stock > 0 ? 'warning' : 'danger'}>
                      {p.finished_stock} in stock
                    </StatusTag>
                  </div>
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                      <span>{p.sku}</span>
                      <span>{p.pitch} · {p.brightness_nits} nits</span>
                    </div>
                    <h3 className="mt-1 font-display text-sm font-semibold leading-snug">{p.name}</h3>
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">{p.cabinet_size}</div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(p.unit_price)}
                    </span>
                    <button
                      type="button"
                      disabled={!canCheckout || p.finished_stock <= 0}
                      onClick={() => addToCart(p)}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
            <h3 className="mb-3 font-display text-base font-semibold">Recent Counter Receipts</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs text-[var(--muted-foreground)]">
                    <th className="py-2 pr-3">Receipt</th>
                    <th className="py-2 pr-3">Buyer</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 text-right">Total</th>
                    <th className="py-2 text-right">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {recentSales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">{s.receipt_number}</td>
                      <td className="py-2.5 pr-3 text-xs">{s.customer_name}</td>
                      <td className="py-2.5 pr-3 text-xs">{s.payment_method}</td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--muted-foreground)]">{s.created_at}</td>
                      <td className="py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatCurrency(s.total_amount)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setReceiptModal(s)}
                          className="rounded border border-[var(--border)] px-2 py-1 text-xs hover:bg-[var(--accent)]"
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* POS Cart */}
        <div className="lg:col-span-4">
          <form
            onSubmit={handleCheckout}
            className="glass-surface sticky top-20 rounded-xl border p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="font-display text-base font-semibold">Order Cart</h2>
              </div>
              <StatusTag>{cart.length} items</StatusTag>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Buyer / Integrator Name</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm focus:border-[var(--ring)] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-2.5 text-xs focus:border-[var(--ring)] focus:outline-none"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="Company Cheque">Company Cheque</option>
                    <option value="LC / Wire">LC / Wire</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Discount (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={discount}
                    onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm tabular-nums focus:border-[var(--ring)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto border-y border-[var(--border)] py-3">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                  Select LED cabinet models from the catalog to build a dispatch receipt.
                </div>
              ) : (
                cart.map(({ product, qty }) => (
                  <div key={product.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">{product.name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                        {formatCurrency(product.unit_price)} × {qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateQty(product.id, -1)}
                        className="rounded border border-[var(--border)] p-1 hover:bg-[var(--accent)]"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs tabular-nums">{qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(product.id, 1)}
                        className="rounded border border-[var(--border)] p-1 hover:bg-[var(--accent)]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCart((p) => p.filter((x) => x.product.id !== product.id))}
                        className="ml-1 rounded p-1 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Discount</span>
                <span className="font-mono tabular-nums">-{formatCurrency(discount)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>GST (16%)</span>
                <span className="font-mono tabular-nums">{formatCurrency(tax)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-semibold">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={!canCheckout || cart.length === 0 || submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--primary)] py-2.5 text-xs font-semibold text-[var(--primary-foreground)] hover:opacity-90 disabled:opacity-50"
            >
              <Receipt className="h-4 w-4" />
              {submitting ? 'Processing Checkout...' : 'Complete Sale & Deduct Stock'}
            </button>
          </form>
        </div>
      </div>

      <Modal
        open={!!receiptModal}
        onClose={() => setReceiptModal(null)}
        title={`Dispatch Receipt ${receiptModal?.receipt_number || ''}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => setReceiptModal(null)}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)]"
            >
              Done
            </button>
          </>
        }
      >
        {receiptModal && (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3">
              <div className="font-semibold">LumenForge LED Manufacturing Pvt. Ltd.</div>
              <div className="text-[var(--muted-foreground)]">
                Buyer: {receiptModal.customer_name} · {receiptModal.payment_method}
              </div>
              <div className="text-[var(--muted-foreground)]">Issued: {receiptModal.created_at}</div>
            </div>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
              {(JSON.parse(receiptModal.items_json || '[]') as Array<{ name: string; qty: number; unitPrice: number }>).map(
                (item, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <div className="font-medium">{item.name}</div>
                      <div className="text-[var(--muted-foreground)]">
                        {item.qty} × {formatCurrency(item.unitPrice)}
                      </div>
                    </div>
                    <div className="font-mono font-semibold tabular-nums">
                      {formatCurrency(item.qty * item.unitPrice)}
                    </div>
                  </div>
                )
              )}
            </div>
            <div className="space-y-1 pt-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(receiptModal.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (16%)</span>
                <span className="font-mono tabular-nums">{formatCurrency(receiptModal.tax_amount)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold">
                <span>Paid Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(receiptModal.total_amount)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
