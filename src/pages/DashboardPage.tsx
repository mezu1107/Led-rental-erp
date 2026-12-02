import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  Building2,
  CheckCircle2,
  CreditCard,
  Factory,
  Monitor,
  Receipt,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Truck,
  Warehouse,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface DashboardData {
  kpis: {
    totalProducts: number;
    totalRawMaterials: number;
    availableStock: number;
    lowStockAlerts: number;
    totalSuppliers: number;
    totalCustomers: number;
    activePurchaseOrders: number;
    pendingSalesOrders: number;
    productionOrders: number;
    productionProgress: number;
    completedManufacturingOrders: number;
    qcPassRate: number;
    rejectedUnits: number;
    totalRevenue: number;
    totalExpenses: number;
    outstandingInvoices: number;
    pendingPayments: number;
  };
  alerts: {
    lowStockProducts: Array<{ id: string; sku: string; name: string; qty: number; reorder: number }>;
    lowStockMaterials: Array<{ id: string; sku: string; name: string; qty: number; reorder: number; unit: string }>;
  };
  charts: {
    monthlyTrend: Array<{ month: string; revenue: number; expenses: number; outputUnits: number }>;
    topProducts: Array<{ name: string; pitch: string; stock: number; soldQty: number; salesRevenue: number }>;
    inventoryLevels: Array<{ sku: string; name: string; onHand: number; reorder: number }>;
    qcStats: Array<{ label: string; value: number }>;
  };
  recentOrders: Array<{
    id: string;
    so_number: string;
    customer_name: string;
    product_name: string;
    qty: number;
    total_amount: number;
    delivery_date: string;
    status: string;
  }>;
  recentMos: Array<{
    id: string;
    mo_number: string;
    product_name: string;
    quantity: number;
    completed_qty: number;
    priority: string;
    due_date: string;
    status: string;
  }>;
}

const QC_COLORS = ['#10b981', '#f43f5e'];

function getOrderTone(status: string): 'neutral' | 'primary' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'Dispatched':
    case 'Delivered':
    case 'Completed':
      return 'success';
    case 'In Production':
    case 'In Progress':
    case 'Confirmed':
      return 'primary';
    case 'QC Pending':
    case 'Planned':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function DashboardPage({ navigate }: { navigate: (path: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<DashboardData>('/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-44 animate-pulse rounded-2xl bg-[var(--muted)]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-[var(--muted)]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6">
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-5 text-sm text-rose-700 dark:text-rose-300">
          {error || 'Dashboard data unavailable'}
        </div>
      </div>
    );
  }

  const { kpis, alerts, charts, recentOrders, recentMos } = data;

  const primaryKpis = [
    { label: 'Total Revenue', value: formatCompactCurrency(kpis.totalRevenue), sub: `${kpis.pendingSalesOrders} pending SOs`, icon: TrendingUp },
    { label: 'Total Expenses', value: formatCompactCurrency(kpis.totalExpenses), sub: `${kpis.activePurchaseOrders} open POs`, icon: CreditCard },
    { label: 'Pending Payments', value: formatCompactCurrency(kpis.pendingPayments), sub: `${kpis.outstandingInvoices} unpaid invoices`, icon: Receipt },
    { label: 'QC Pass Rate', value: `${kpis.qcPassRate}%`, sub: `${kpis.rejectedUnits} rejected/rework units`, icon: CheckCircle2 },
  ];

  const secondaryKpis = [
    { label: 'LED Models', value: String(kpis.totalProducts), icon: Monitor, path: '/products' },
    { label: 'Finished Stock', value: `${kpis.availableStock} units`, icon: Warehouse, path: '/warehouse' },
    { label: 'Raw Materials', value: String(kpis.totalRawMaterials), icon: Boxes, path: '/raw-materials' },
    { label: 'Low Stock Alerts', value: String(kpis.lowStockAlerts), icon: AlertTriangle, path: '/raw-materials' },
    { label: 'Production Orders', value: `${kpis.productionOrders} (${kpis.completedManufacturingOrders} done)`, icon: Factory, path: '/manufacturing-orders' },
    { label: 'Line Progress', value: `${kpis.productionProgress}% avg`, icon: Activity, path: '/work-orders' },
    { label: 'Suppliers', value: String(kpis.totalSuppliers), icon: Truck, path: '/purchasing' },
    { label: 'Customers', value: String(kpis.totalCustomers), icon: Building2, path: '/customers' },
  ];

  return (
    <div>
      <PageHeader
        title="Manufacturing & Supply Chain Dashboard"
        subtitle="Real-time SMT production throughput, BOM material stock, QC yields, and B2B order cashflow"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Metrics
            </button>
            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)] whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Counter POS
            </button>
            <button
              type="button"
              onClick={() => navigate('/manufacturing-orders')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Factory className="h-3.5 w-3.5" />
              Manufacturing Orders
            </button>
          </div>
        }
      />

      <div className="space-y-6 p-4 md:p-6">
        {/* Hero Facility Banner (Glassmorphism over LED Manufacturing Facility Image) */}
        <section className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-slate-950 text-white">
          <img
            src="/src/assets/images/led_facility_hero_1796220589852.jpg"
            alt="LumenForge SMT LED Assembly Floor"
            className="h-56 w-full object-cover opacity-50 sm:h-48"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/30" />
          <div className="absolute inset-0 flex flex-col justify-between p-5 sm:flex-row sm:items-end sm:p-6">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-sky-200 backdrop-blur-md">
                <Factory className="h-3.5 w-3.5" />
                Live Production Floor Telemetry
              </div>
              <h2 className="mt-2.5 font-display text-xl font-semibold tracking-tight sm:text-2xl">
                End-to-End LED Cabinet Fabrication & Distribution
              </h2>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                {kpis.availableStock} finished LED cabinets ready for dispatch · {kpis.productionOrders} active production batches · {kpis.lowStockAlerts} inventory threshold alerts.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 sm:mt-0">
              <button
                type="button"
                onClick={() => navigate('/sales-orders')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Sales & Dispatch
              </button>
              <button
                type="button"
                onClick={() => navigate('/quality-control')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                72h Burn-in QC
              </button>
            </div>
          </div>
        </section>

        {/* Primary Financial & Quality KPIs (Subtle Glass Surface Strip) */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryKpis.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="glass-surface rounded-xl border p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--muted-foreground)]">{item.label}</span>
                  <Icon className="h-4 w-4 text-[var(--primary)]" />
                </div>
                <div className="mt-2 font-display text-2xl font-semibold tabular-nums">{item.value}</div>
                <div className="mt-1 text-xs text-[var(--muted-foreground)]">{item.sub}</div>
              </div>
            );
          })}
        </section>

        {/* Operational KPI Matrix */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {secondaryKpis.map((k) => {
            const Icon = k.icon;
            return (
              <button
                key={k.label}
                type="button"
                onClick={() => navigate(k.path)}
                className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-left transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--accent)]/40"
              >
                <Icon className="h-4 w-4 text-[var(--muted-foreground)]" />
                <div className="mt-2 font-display text-base font-semibold tabular-nums truncate">
                  {k.value}
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)] truncate">{k.label}</div>
              </button>
            );
          })}
        </section>

        {/* Analytics Charts Row 1 */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold">Revenue vs Manufacturing Expenses</h3>
                <p className="text-xs text-[var(--muted-foreground)]">6-month cashflow trajectory across invoices, POS & factory costs</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/reports')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Full Reports <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.18} strokeWidth={2} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.14} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold">Cabinet Output Trend & QC Split</h3>
                <p className="text-xs text-[var(--muted-foreground)]">Monthly finished cabinet volume & pass ratio</p>
              </div>
              <StatusTag tone="success">{kpis.qcPassRate}% Yield</StatusTag>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={charts.monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="outputUnits" name="Cabinets" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="h-56 w-full flex flex-col items-center justify-center">
                <ResponsiveContainer width="100%" height="85%">
                  <PieChart>
                    <Pie data={charts.qcStats} dataKey="value" nameKey="label" innerRadius={42} outerRadius={68} paddingAngle={3}>
                      {charts.qcStats.map((entry, idx) => (
                        <Cell key={entry.label} fill={QC_COLORS[idx % QC_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />Passed</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" />Rejected</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Analytics Charts Row 2 */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-6">
            <h3 className="font-display text-base font-semibold">Top LED Cabinet Models by Sales</h3>
            <p className="mb-4 text-xs text-[var(--muted-foreground)]">Revenue contribution & warehouse stock across LED display lines</p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.topProducts}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="pitch" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Bar dataKey="salesRevenue" name="Sales Revenue" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-6">
            <h3 className="font-display text-base font-semibold">Raw Material & SMD Component Stock</h3>
            <p className="mb-4 text-xs text-[var(--muted-foreground)]">Lowest on-hand electronic & cabinet components vs reorder threshold</p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.inventoryLevels}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="sku" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="onHand" name="On Hand" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="reorder" name="Reorder Min" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Alerts & Operational Queues */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Urgent Threshold Alerts</h3>
              <StatusTag tone={kpis.lowStockAlerts > 0 ? 'warning' : 'success'}>
                {kpis.lowStockAlerts} flagged
              </StatusTag>
            </div>
            {kpis.lowStockAlerts === 0 ? (
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/8 p-4 text-xs text-emerald-700 dark:text-emerald-300">
                All LED cabinets and SMD raw materials are above safety stock levels.
              </div>
            ) : (
              <div className="space-y-2.5">
                {alerts.lowStockMaterials.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-semibold">{m.name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {m.sku} · Min {m.reorder} {m.unit}
                      </div>
                    </div>
                    <StatusTag tone="danger">
                      {m.qty} {m.unit}
                    </StatusTag>
                  </div>
                ))}
                {alerts.lowStockProducts.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-semibold">{p.name}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {p.sku} · Reorder {p.reorder}
                      </div>
                    </div>
                    <StatusTag tone="warning">{p.qty} left</StatusTag>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => navigate('/purchasing')}
                  className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-xs font-medium hover:bg-[var(--accent)]"
                >
                  Open Procurement & Issue PO →
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Recent Manufacturing Orders</h3>
              <button type="button" onClick={() => navigate('/manufacturing-orders')} className="text-xs font-medium text-[var(--primary)] hover:underline">
                View All
              </button>
            </div>
            <div className="space-y-2.5">
              {recentMos.map((mo) => (
                <div key={mo.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-semibold">{mo.mo_number} · {mo.product_name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {mo.completed_qty}/{mo.quantity} units · Due {mo.due_date}
                    </div>
                  </div>
                  <StatusTag tone={getOrderTone(mo.status)}>{mo.status}</StatusTag>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Recent Sales Orders</h3>
              <button type="button" onClick={() => navigate('/sales-orders')} className="text-xs font-medium text-[var(--primary)] hover:underline">
                View All
              </button>
            </div>
            <div className="space-y-2.5">
              {recentOrders.map((so) => (
                <div key={so.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3">
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-xs font-semibold">{so.so_number} · {so.customer_name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
                      {so.qty} × {so.product_name} · {formatCompactCurrency(so.total_amount)}
                    </div>
                  </div>
                  <StatusTag tone={getOrderTone(so.status)}>{so.status}</StatusTag>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
