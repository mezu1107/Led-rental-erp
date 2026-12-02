import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarCheck,
  CreditCard,
  Monitor,
  Package,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface DashboardPayload {
  kpis: {
    activeBookings: number;
    totalBookings: number;
    deployedSqft: number;
    totalProducts: number;
    totalOwnedUnits: number;
    reservedUnits: number;
    availableUnits: number;
    utilizationPct: number;
    damagedUnits: number;
    totalClients: number;
    openLeads: number;
    openQuotations: number;
    totalRevenue: number;
    paymentsCollected: number;
    outstandingReceivables: number;
    totalExpenses: number;
    netProfit: number;
  };
  charts: {
    monthlyTrend: Array<{ month: string; revenue: number; expenses: number }>;
    categoryBreakdown: Array<{ category: string; owned: number; reserved: number; available: number }>;
    bookingPipeline: Array<{ status: string; count: number; value: number }>;
  };
  alerts: Array<{
    id: string;
    product_code: string;
    name: string;
    available_quantity: number;
    stock_quantity: number;
  }>;
  recentBookings: Array<{
    id: string;
    booking_number: string;
    event_name: string;
    client_name: string;
    venue: string;
    start_date: string;
    total_sqft: number;
    total_amount: number;
    status: string;
  }>;
  recentPayments: Array<{
    id: string;
    receipt_number: string;
    client_name: string;
    payment_date: string;
    payment_method: string;
    paid_amount: number;
    status: string;
  }>;
}

const PIE_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1'];

export function DashboardPage({ navigate }: { navigate: (path: string) => void }) {
  const { notify } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardPayload>('/dashboard');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load overview metrics', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = data?.kpis;

  return (
    <div>
      <PageHeader
        title="Executive LED Rental Dashboard"
        subtitle="Real-time screen deployment, fleet readiness, revenue collection, and stock availability"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-2 text-xs font-medium text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => navigate('/bookings')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-90 whitespace-nowrap"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              Event Bookings
            </button>
            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 whitespace-nowrap"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Open POS
            </button>
          </div>
        }
      />

      <div className="space-y-5 p-4 md:p-6">
        {/* Hero Operational Strip */}
        <div className="glass-card grid grid-cols-1 overflow-hidden rounded-2xl lg:grid-cols-12">
          <div className="relative min-h-[190px] lg:col-span-4">
            <img
              src="/src/assets/images/led_outdoor_p39_1796220589763.jpg"
              alt="VisionTech Outdoor LED Screen Stage Setup"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#172554]/85 via-[#172554]/25 to-transparent" />
            <div className="absolute inset-x-4 bottom-4 text-white">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                Fleet Utilization
              </div>
              <div className="mt-0.5 font-display text-2xl font-bold tabular-nums">
                {kpis ? `${kpis.utilizationPct}% Active Deployment` : 'Loading...'}
              </div>
              <div className="text-xs text-blue-100 tabular-nums">
                {kpis ? `${kpis.deployedSqft.toLocaleString()} Sq.Ft live on stages` : ''}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 lg:col-span-8 lg:p-5">
            <div className="rounded-xl border border-[var(--border)] bg-white/80 p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>Active Events</span>
                <CalendarCheck className="h-4 w-4 text-[#2563EB]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#172554] tabular-nums">
                {kpis?.activeBookings ?? '—'}
              </div>
              <div className="mt-1 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {kpis?.totalBookings ?? 0} total bookings
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-white/80 p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>Revenue Billed</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#172554] tabular-nums">
                {kpis ? formatCompactCurrency(kpis.totalRevenue) : '—'}
              </div>
              <div className="mt-1 text-[11px] text-emerald-700 tabular-nums">
                Net: {kpis ? formatCompactCurrency(kpis.netProfit) : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-white/80 p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>Receivables Due</span>
                <CreditCard className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#172554] tabular-nums">
                {kpis ? formatCompactCurrency(kpis.outstandingReceivables) : '—'}
              </div>
              <div className="mt-1 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                Collected: {kpis ? formatCompactCurrency(kpis.paymentsCollected) : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-white/80 p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                <span>Available Stock</span>
                <Package className="h-4 w-4 text-[#2563EB]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-[#172554] tabular-nums">
                {kpis?.availableUnits ?? '—'}
              </div>
              <div className="mt-1 text-[11px] text-[var(--muted-foreground)] tabular-nums">
                {kpis?.reservedUnits ?? 0} reserved · {kpis?.damagedUnits ?? 0} damaged
              </div>
            </div>
          </div>
        </div>

        {/* Secondary KPI Row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => navigate('/products')}
            className="glass-card rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Catalog SKUs</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums">{kpis?.totalProducts ?? 0}</div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {kpis?.totalOwnedUnits ?? 0} total LED panels & controllers
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="glass-card rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Active Clients</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums">{kpis?.totalClients ?? 0}</div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Corporate, Wedding & Expo</div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/leads')}
            className="glass-card rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Open Leads</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums">{kpis?.openLeads ?? 0}</div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {kpis?.openQuotations ?? 0} active quotations pending
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/event-expenses')}
            className="glass-card rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
              <span>Total Operating Cost</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums">
              {kpis ? formatCompactCurrency(kpis.totalExpenses) : '—'}
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Events, Fleet, Payroll & Rent</div>
          </button>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="glass-card rounded-2xl p-4 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#172554]">
                  Revenue vs Operating Expenses (6 Months)
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Combined event invoices + POS counter turnover against operating costs
                </p>
              </div>
              <Monitor className="h-4 w-4 text-[#2563EB]" />
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.monthlyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}K`} />
                  <Tooltip
                    formatter={(val: unknown) => formatCurrency(Number(val) || 0)}
                    contentStyle={{
                      backgroundColor: 'rgba(255,255,255,0.95)',
                      borderRadius: '12px',
                      border: '1px solid rgba(148,163,184,0.25)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" name="Revenue" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4 lg:col-span-5">
            <div className="mb-3">
              <h2 className="font-display text-sm font-semibold text-[#172554]">
                Equipment Inventory by Category
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">Owned LED panels, controllers & trussing share</p>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.charts.categoryBreakdown || []}
                    dataKey="owned"
                    nameKey="category"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {(data?.charts.categoryBreakdown || []).map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(255,255,255,0.95)',
                      borderRadius: '12px',
                      border: '1px solid rgba(148,163,184,0.25)',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(data?.charts.categoryBreakdown || []).map((c, idx) => (
                <div key={c.category} className="inline-flex items-center gap-1.5 text-[11px] text-[#172554]">
                  <span
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  <span>{c.category}:</span>
                  <span className="font-mono font-semibold tabular-nums">{c.owned}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Bookings, Recent Payments & Alerts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="glass-card rounded-2xl p-4 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#172554]">Recent Event Bookings</h2>
              <button
                type="button"
                onClick={() => navigate('/bookings')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                View All
              </button>
            </div>
            <div className="space-y-2">
              {(data?.recentBookings || []).map((bk) => (
                <div
                  key={bk.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-white/75 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#172554]">
                      {bk.event_name}
                    </div>
                    <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                      {bk.booking_number} · {bk.client_name} · {bk.start_date}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xs font-semibold tabular-nums">
                      {formatCurrency(bk.total_amount)}
                    </div>
                    <StatusTag
                      tone={
                        bk.status === 'Returned' || bk.status === 'Completed'
                          ? 'success'
                          : bk.status === 'Dispatched' || bk.status === 'Live Event'
                          ? 'warning'
                          : 'primary'
                      }
                    >
                      {bk.status}
                    </StatusTag>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4 lg:col-span-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#172554]">Latest Payment Receipts</h2>
              <button
                type="button"
                onClick={() => navigate('/payments')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                View All
              </button>
            </div>
            <div className="space-y-2">
              {(data?.recentPayments || []).map((pm) => (
                <div
                  key={pm.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-white/75 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#172554]">{pm.client_name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {pm.receipt_number} · {pm.payment_method}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                      +{formatCurrency(pm.paid_amount)}
                    </div>
                    <div className="text-[10px] text-[var(--muted-foreground)]">{pm.payment_date.slice(0, 10)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4 lg:col-span-3">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h2 className="font-display text-sm font-semibold text-[#172554]">Stock & Dispatch Alerts</h2>
            </div>
            {data?.alerts && data.alerts.length > 0 ? (
              <div className="space-y-2">
                {data.alerts.map((al) => (
                  <div
                    key={al.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs"
                  >
                    <div className="font-semibold text-amber-900">{al.name}</div>
                    <div className="mt-0.5 flex justify-between font-mono text-[11px] text-amber-800">
                      <span>{al.product_code}</span>
                      <span>
                        {al.available_quantity} / {al.stock_quantity} avail
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-800">
                All LED screen blocks & controllers have healthy unreserved warehouse stock.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
