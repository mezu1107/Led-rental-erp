import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/format';
import type { PrintableReceiptData } from '../lib/pdfGenerator';
import { CameraScannerModal, type ScanResolveResult } from '../components/CameraScannerModal';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface ProductRow {
  id: string;
  product_code: string;
  sku: string;
  barcode: string;
  qr_code_value: string;
  name: string;
  category: string;
  pixel_pitch: string;
  screen_size: string;
  unit_price: number;
  rental_rate: number;
  stock_quantity: number;
  available_quantity: number;
  availability_status: string;
}

interface ClientRow {
  id: string;
  client_code: string;
  name: string;
  phone: string;
}

interface PosTxRow {
  id: string;
  receipt_number: string;
  transaction_type: string;
  client_name: string;
  rental_days: number;
  items_json: string;
  subtotal: number;
  discount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  remaining_balance: number;
  payment_method: string;
  qr_code_value: string;
  cashier_name: string;
  created_at: string;
}

interface CartItem {
  product: ProductRow;
  qty: number;
  days: number;
}

export function PosPage() {
  const { settings, notify } = useAuth();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [transactions, setTransactions] = useState<PosTxRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [txType, setTxType] = useState<'Rental Counter' | 'Equipment Sale' | 'Service & Spare'>('Rental Counter');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [walkInName, setWalkInName] = useState('Walk-in Rental Client');
  const [defaultDays, setDefaultDays] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [taxRate, setTaxRate] = useState(settings.tax_rate_pct ?? 16);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paidInput, setPaidInput] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkingOut, setCheckingOut] = useState(false);

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, cliRes, txRes] = await Promise.all([
        apiRequest<ProductRow[]>('/products/all'),
        apiRequest<ClientRow[]>('/clients'),
        apiRequest<PosTxRow[]>('/pos/transactions'),
      ]);
      setProducts(prodRes);
      setClients(cliRes);
      setTransactions(txRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load POS catalog', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.product_code.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.pixel_pitch.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, search]);

  const addProductToCart = (prod: ProductRow) => {
    if (prod.available_quantity <= 0) {
      notify(`${prod.name} has 0 available stock right now`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === prod.id);
      if (existing) {
        if (existing.qty >= prod.available_quantity) {
          notify(`Max available stock (${prod.available_quantity}) reached for ${prod.name}`, 'error');
          return prev;
        }
        return prev.map((c) => (c.product.id === prod.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { product: prod, qty: 1, days: txType === 'Equipment Sale' ? 1 : defaultDays }];
    });
  };

  const handleManualLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanCodeInput.trim();
    if (!code) return;
    try {
      const prod = await apiRequest<ProductRow>(`/products/lookup?code=${encodeURIComponent(code)}`);
      addProductToCart(prod);
      setScanCodeInput('');
      notify(`Added ${prod.name} to POS cart`);
    } catch (err) {
      notify(err instanceof Error ? err.message : `No product matched "${code}"`, 'error');
    }
  };

  const handleCameraScan = (res: ScanResolveResult) => {
    setScannerOpen(false);
    if (res.type === 'product') {
      const prod = res.record as unknown as ProductRow;
      addProductToCart(prod);
      notify(`Scanned & added ${prod.name}`);
    } else {
      notify(`Scanned ${res.type} — please scan a product/equipment barcode or SKU for POS cart`, 'info');
    }
  };

  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const rate = txType === 'Equipment Sale' ? item.product.unit_price : item.product.rental_rate;
      const days = txType === 'Equipment Sale' ? 1 : item.days;
      return sum + item.qty * days * rate;
    }, 0);
  }, [cart, txType]);

  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = Math.round(taxable * (taxRate / 100));
  const grandTotal = taxable + taxAmount;
  const paidAmount = paidInput === '' ? grandTotal : Math.min(grandTotal, Math.max(0, Number(paidInput) || 0));
  const remainingBalance = Math.max(0, grandTotal - paidAmount);

  const openReceiptModalForTx = (tx: PosTxRow) => {
    let parsedItems: Array<{ name: string; qty: number; days?: number; unit_price: number; line_total: number }> = [];
    try {
      parsedItems = JSON.parse(tx.items_json || '[]');
    } catch {
      parsedItems = [];
    }
    setActiveReceipt({
      title: `POS ${tx.transaction_type} Receipt`,
      receiptNumber: tx.receipt_number,
      dateTime: tx.created_at,
      partyLabel: 'Customer',
      partyName: tx.client_name,
      referenceLabel: 'Cashier',
      referenceValue: tx.cashier_name,
      paymentMethod: tx.payment_method,
      totalAmount: tx.total_amount,
      paidAmount: tx.paid_amount,
      remainingBalance: tx.remaining_balance,
      description: `${tx.transaction_type} (${tx.rental_days} day${tx.rental_days > 1 ? 's' : ''})`,
      qrValue: tx.qr_code_value || `VT:POS:${tx.receipt_number}`,
      items: parsedItems,
    });
    setReceiptOpen(true);
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      notify('Add at least one LED item to the POS cart', 'error');
      return;
    }
    setCheckingOut(true);
    try {
      const tx = await apiRequest<PosTxRow>('/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          transaction_type: txType,
          client_id: selectedClientId || undefined,
          client_name: selectedClientId ? undefined : walkInName,
          rental_days: defaultDays,
          discount,
          tax_rate: taxRate,
          paid_amount: paidAmount,
          payment_method: paymentMethod,
          items: cart.map((c) => ({
            product_id: c.product.id,
            qty: c.qty,
            days: txType === 'Equipment Sale' ? 1 : c.days,
          })),
        }),
      });
      notify(`Completed POS transaction ${tx.receipt_number}`);
      setCart([]);
      setDiscount(0);
      setPaidInput('');
      await loadPosData();
      openReceiptModalForTx(tx);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'POS checkout failed', 'error');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Point of Sale (POS) Terminal"
        subtitle="Dedicated counter checkout for LED rentals, quick equipment hires, spare receivers & instant thermal receipts"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-90 whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              Camera Scan Barcode/QR
            </button>
            <button
              type="button"
              onClick={() => void loadPosData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      <div className="space-y-5 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left 7 Cols: Barcode Lookup, Category Tabs & Selectable Catalog */}
          <div className="space-y-4 lg:col-span-7">
            <div className="glass-card rounded-2xl p-4 space-y-3">
              {/* Manual Code / Barcode Input + Catalog Search */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <form onSubmit={handleManualLookup} className="flex gap-1.5">
                  <input
                    type="text"
                    value={scanCodeInput}
                    onChange={(e) => setScanCodeInput(e.target.value)}
                    placeholder="Scan / type Code, SKU, or Barcode..."
                    className="h-9 flex-1 rounded-xl border border-[var(--input)] bg-white px-3 font-mono text-xs focus:border-[var(--ring)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-xl bg-[#172554] px-3 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap"
                  >
                    Add Code
                  </button>
                </form>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter catalog by name or pixel pitch..."
                    className="h-9 w-full rounded-xl border border-[var(--input)] bg-white pl-9 pr-3 text-xs focus:border-[var(--ring)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-[var(--primary)] text-white'
                        : 'border border-[var(--border)] bg-white/80 text-[#172554] hover:bg-[var(--accent)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredProducts.map((p) => {
                const displayRate = txType === 'Equipment Sale' ? p.unit_price : p.rental_rate;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProductToCart(p)}
                    disabled={p.available_quantity <= 0}
                    className="glass-card flex flex-col justify-between rounded-2xl p-4 text-left transition-all hover:border-blue-300 disabled:opacity-55"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                          {p.product_code} · {p.pixel_pitch}
                        </span>
                        <StatusTag tone={p.available_quantity > 0 ? 'success' : 'danger'}>
                          {p.available_quantity} avail
                        </StatusTag>
                      </div>
                      <div className="mt-1.5 font-display text-sm font-semibold text-[#172554]">
                        {p.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        {p.category} · {p.screen_size}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5">
                      <span className="font-mono text-sm font-bold text-[#172554] tabular-nums">
                        {formatCurrency(displayRate)}
                        <span className="text-[10px] font-normal text-[var(--muted-foreground)]">
                          {txType === 'Equipment Sale' ? ' /unit' : ' /day'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB]">
                        <Plus className="h-3 w-3" /> Add
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Active Cart & Checkout Panel */}
          <div className="lg:col-span-5">
            <div className="glass-card sticky top-20 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-[#2563EB]" />
                  <h2 className="font-display text-sm font-semibold text-[#172554]">POS Counter Cart</h2>
                </div>
                <select
                  aria-label="Transaction mode"
                  value={txType}
                  onChange={(e) =>
                    setTxType(e.target.value as 'Rental Counter' | 'Equipment Sale' | 'Service & Spare')
                  }
                  className="h-8 rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs font-semibold"
                >
                  <option value="Rental Counter">Rental Counter</option>
                  <option value="Equipment Sale">Equipment Sale</option>
                  <option value="Service & Spare">Service & Spare</option>
                </select>
              </div>

              {/* Client & Rental Days */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--muted-foreground)]">
                    Registered Client (Optional)
                  </label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                  >
                    <option value="">Walk-in / Cash Client</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedClientId ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--muted-foreground)]">
                      Walk-in Customer Name
                    </label>
                    <input
                      type="text"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--muted-foreground)]">
                      Default Rental Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={defaultDays}
                      onChange={(e) => setDefaultDays(Math.max(1, Number(e.target.value) || 1))}
                      className="h-9 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>

              {/* Cart Items */}
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {cart.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] bg-white/50 py-8 text-center text-xs text-[var(--muted-foreground)]">
                    Tap LED products on the left or scan a barcode/QR to add items.
                  </div>
                ) : (
                  cart.map((item) => {
                    const rate = txType === 'Equipment Sale' ? item.product.unit_price : item.product.rental_rate;
                    const days = txType === 'Equipment Sale' ? 1 : item.days;
                    const lineTotal = item.qty * days * rate;
                    return (
                      <div
                        key={item.product.id}
                        className="rounded-xl border border-[var(--border)] bg-white/85 p-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#172554]">{item.product.name}</div>
                            <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                              {formatCurrency(rate)} {txType === 'Equipment Sale' ? 'each' : '/day'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCart((p) => p.filter((x) => x.product.id !== item.product.id))}
                            aria-label="Remove item"
                            className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setCart((p) =>
                                  p
                                    .map((x) =>
                                      x.product.id === item.product.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x
                                    )
                                    .filter((x) => x.qty > 0)
                                )
                              }
                              className="rounded-lg border border-[var(--border)] bg-white p-1 hover:bg-[var(--accent)]"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-7 text-center font-mono font-semibold tabular-nums">{item.qty}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setCart((p) =>
                                  p.map((x) =>
                                    x.product.id === item.product.id
                                      ? { ...x, qty: Math.min(x.product.available_quantity, x.qty + 1) }
                                      : x
                                  )
                                )
                              }
                              className="rounded-lg border border-[var(--border)] bg-white p-1 hover:bg-[var(--accent)]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>

                            {txType !== 'Equipment Sale' && (
                              <label className="ml-2 inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                                Days:
                                <input
                                  type="number"
                                  min={1}
                                  value={item.days}
                                  onChange={(e) => {
                                    const val = Math.max(1, Number(e.target.value) || 1);
                                    setCart((p) =>
                                      p.map((x) =>
                                        x.product.id === item.product.id ? { ...x, days: val } : x
                                      )
                                    );
                                  }}
                                  className="h-7 w-12 rounded-lg border border-[var(--input)] bg-white px-1.5 text-center font-mono text-xs tabular-nums"
                                />
                              </label>
                            )}
                          </div>
                          <span className="font-mono font-bold text-[#172554] tabular-nums">
                            {formatCurrency(lineTotal)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Totals, Discount, Tax & Settlement */}
              <div className="space-y-2.5 border-t border-[var(--border)] pt-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">Discount (PKR)</label>
                    <input
                      type="number"
                      min={0}
                      value={discount}
                      onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                      className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">Tax (%)</label>
                    <input
                      type="number"
                      min={0}
                      value={taxRate}
                      onChange={(e) => setTaxRate(Math.max(0, Number(e.target.value) || 0))}
                      className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">Payment Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 text-xs"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Card">Card</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--muted-foreground)]">
                      Paid Amount (leave blank = full)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(grandTotal)}
                      value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value)}
                      className="h-8 w-full rounded-xl border border-[var(--input)] bg-white px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1 rounded-xl bg-white/80 p-3 border border-[var(--border)]">
                  <div className="flex justify-between text-[var(--muted-foreground)]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[var(--muted-foreground)]">
                    <span>Tax ({taxRate}%)</span>
                    <span className="font-mono tabular-nums">{formatCurrency(taxAmount)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[#172554] border-t border-[var(--border)] pt-1.5">
                    <span>Grand Total</span>
                    <span className="font-mono tabular-nums">{formatCurrency(grandTotal)}</span>
                  </div>
                  {remainingBalance > 0 && (
                    <div className="flex justify-between text-rose-600 font-semibold">
                      <span>Balance Due</span>
                      <span className="font-mono tabular-nums">{formatCurrency(remainingBalance)}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={checkingOut || cart.length === 0}
                  onClick={() => void handleCheckout()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:opacity-55"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {checkingOut ? 'Processing Checkout...' : 'Complete Sale & Print Receipt'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Recent POS Receipts Table */}
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-white/60 px-4 py-3">
            <h2 className="font-display text-sm font-semibold text-[#172554]">Recent POS Counter Receipts</h2>
            <span className="text-xs text-[var(--muted-foreground)]">{transactions.length} transactions</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-white/50 text-[var(--muted-foreground)]">
                  <th className="px-4 py-2.5">Receipt #</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-white/55">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-blue-50/45">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#2563EB]">{tx.receipt_number}</td>
                    <td className="px-4 py-2.5"><StatusTag tone="primary">{tx.transaction_type}</StatusTag></td>
                    <td className="px-4 py-2.5 font-medium text-[#172554]">{tx.client_name}</td>
                    <td className="px-4 py-2.5">{tx.payment_method}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCurrency(tx.total_amount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                      {formatCurrency(tx.paid_amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openReceiptModalForTx(tx)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#2563EB] hover:bg-blue-100"
                      >
                        <Printer className="h-3 w-3" />
                        Receipt / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <CameraScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="POS Barcode & QR Quick Add"
        onProductOrRecordFound={handleCameraScan}
      />

      <ReceiptPreviewModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receipt={activeReceipt}
      />
    </div>
  );
}
