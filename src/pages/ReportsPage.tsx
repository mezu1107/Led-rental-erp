import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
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
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusTag } from '../components/ui/StatusTag';

interface ReportsResponse {
  summary: {
    totalSales: number;
    totalPurchases: number;
    totalExpenses: number;
    totalWastageLoss: number;
    netOperatingMargin: number;
  };
  expenseByCategory: Array<{ category: string; total: number }>;
  productPerformance: Array<{
    sku: string;
    name: string;
    pitch: string;
    finished_stock: number;
    unit_price: number;
    manufacturing_cost: number;
    units_sold: number;
    revenue: number;
  }>;
  productionStats: Array<{
    status: string;
    orders: number;
    target_units: number;
    passed_units: number;
  }>;
  rawConsumption: Array<{ item_name: string; consumed_qty: number }>;
}

const CHART_PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#f43f5e'];

export function ReportsPage() {
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<ReportsResponse>('/reports');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const exportCsv = () => {
    if (!data) return;
    const headers = ['SKU', 'Product', 'Pitch', 'Unit Cost', 'Unit Price', 'Stock', 'Units Sold', 'Revenue'];
    const lines = [
      headers.join(','),
      ...data.productPerformance.map((p) =>
        [p.sku, `"${p.name}"`, p.pitch, p.manufacturing_cost, p.unit_price, p.finished_stock, p.units_sold, p.revenue].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumenforge-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Reports & Manufacturing Analytics"
        subtitle="Cost-of-goods analysis, SMD consumption, expense allocation, and product profitability"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadReports()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium hover:bg-[var(--accent)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        }
      />

      {data && (
        <div className="space-y-6 p-4 md:p-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="glass-surface rounded-xl border p-4">
              <div className="text-xs text-[var(--muted-foreground)]">Total Sales Revenue</div>
              <div className="mt-1.5 font-display text-xl font-semibold tabular-nums">
                {formatCompactCurrency(data.summary.totalSales)}
              </div>
            </div>
            <div className="glass-surface rounded-xl border p-4">
              <div className="text-xs text-[var(--muted-foreground)]">Raw Material Purchases</div>
              <div className="mt-1.5 font-display text-xl font-semibold tabular-nums">
                {formatCompactCurrency(data.summary.totalPurchases)}
              </div>
            </div>
            <div className="glass-surface rounded-xl border p-4">
              <div className="text-xs text-[var(--muted-foreground)]">Operating Expenses</div>
              <div className="mt-1.5 font-display text-xl font-semibold tabular-nums">
                {formatCompactCurrency(data.summary.totalExpenses)}
              </div>
            </div>
            <div className="glass-surface rounded-xl border p-4">
              <div className="text-xs text-[var(--muted-foreground)]">QC Scrap / Rework Loss</div>
              <div className="mt-1.5 font-display text-xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatCompactCurrency(data.summary.totalWastageLoss)}
              </div>
            </div>
            <div className="glass-surface rounded-xl border p-4">
              <div className="text-xs text-[var(--muted-foreground)]">Net Operating Margin</div>
              <div className="mt-1.5 font-display text-xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCompactCurrency(data.summary.netOperatingMargin)}
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-6">
              <h3 className="font-display text-base font-semibold">Expense Allocation by Category</h3>
              <p className="mb-4 text-xs text-[var(--muted-foreground)]">Power, SMT maintenance, freight & facility overheads</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.expenseByCategory}
                      dataKey="total"
                      nameKey="category"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {data.expenseByCategory.map((e, idx) => (
                        <Cell key={e.category} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 lg:col-span-6">
              <h3 className="font-display text-base font-semibold">BOM Raw Material Consumption</h3>
              <p className="mb-4 text-xs text-[var(--muted-foreground)]">Total electronic & cabinet components issued to assembly lines</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.rawConsumption}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="item_name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="consumed_qty" name="Consumed Qty" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">LED Model Margin & Production Output Table</h3>
              <div className="flex flex-wrap gap-2">
                {data.productionStats.map((st) => (
                  <StatusTag key={st.status} tone="neutral">
                    {st.status}: {st.orders} MOs ({st.passed_units}/{st.target_units})
                  </StatusTag>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs text-[var(--muted-foreground)]">
                    <th className="py-2.5 pr-4">SKU</th>
                    <th className="py-2.5 pr-4">LED Model</th>
                    <th className="py-2.5 pr-4">Pitch</th>
                    <th className="py-2.5 pr-4 text-right">Mfg Cost</th>
                    <th className="py-2.5 pr-4 text-right">Sell Price</th>
                    <th className="py-2.5 pr-4 text-right">Margin %</th>
                    <th className="py-2.5 pr-4 text-right">Stock</th>
                    <th className="py-2.5 pr-4 text-right">Sold</th>
                    <th className="py-2.5 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.productPerformance.map((p) => {
                    const margin =
                      p.unit_price > 0
                        ? Math.round(((p.unit_price - p.manufacturing_cost) / p.unit_price) * 100)
                        : 0;
                    return (
                      <tr key={p.sku}>
                        <td className="py-2.5 pr-4 font-mono text-xs">{p.sku}</td>
                        <td className="py-2.5 pr-4 font-medium">{p.name}</td>
                        <td className="py-2.5 pr-4 text-xs">{p.pitch}</td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
                          {formatCurrency(p.manufacturing_cost)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
                          {formatCurrency(p.unit_price)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
                          <StatusTag tone={margin >= 25 ? 'success' : 'warning'}>{margin}%</StatusTag>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums">{p.finished_stock}</td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums">{p.units_sold}</td>
                        <td className="py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatCurrency(p.revenue)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
