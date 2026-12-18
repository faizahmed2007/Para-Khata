import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useKhata } from '../context/KhataContext';
import { formatINR } from '../data/seedData';
import { exportCustomerKhataPdf, exportMonthlyLedgerPdf } from '../lib/pdfExport';
import { AppRoute, Customer, TimelineEntry } from '../types/khata';
import { AppShell } from './AppShell';

interface ReportsViewProps {
  onNavigate: (route: AppRoute) => void;
}

const MONTH_SHORT_TO_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function toMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = new Date(y, m, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function extractEntryMonthKey(entry: TimelineEntry): string {
  const ts = entry.createdAt as { toDate?: () => Date } | undefined;
  if (ts && typeof ts.toDate === 'function') {
    const d = ts.toDate();
    if (!Number.isNaN(d.getTime())) {
      return toMonthKey(d);
    }
  }
  const parts = (entry.dateLabel || '').trim().split(/\s+/);
  if (parts.length >= 2) {
    const monthIdx = MONTH_SHORT_TO_INDEX[parts[1].slice(0, 3).toLowerCase()];
    if (typeof monthIdx === 'number') {
      const now = new Date();
      return `${now.getFullYear()}-${String(monthIdx + 1).padStart(2, '0')}`;
    }
  }
  return toMonthKey(new Date());
}

function buildRollingMonthKeys(count = 6): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(toMonthKey(d));
  }
  return keys;
}

interface MonthlyChartTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
  }>;
  label?: string;
}

function MonthlyChartTooltip({ active, payload, label }: MonthlyChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const revenue = Number(payload.find((p) => p.name === 'Revenue (Billed)')?.value || 0);
  const collected = Number(payload.find((p) => p.name === 'Collections')?.value || 0);
  return (
    <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-3 shadow-md text-xs font-body text-light-on-surface">
      <p className="font-title font-semibold mb-1.5">{label}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-light-primary font-semibold">Revenue (Billed):</span>
        <span className="font-mono font-semibold tabular-nums">{formatINR(revenue)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 mt-0.5">
        <span className="text-paid font-semibold">Collections:</span>
        <span className="font-mono font-semibold tabular-nums">{formatINR(collected)}</span>
      </div>
      <div className="border-t border-light-surface-container mt-1.5 pt-1 flex items-center justify-between gap-4 text-due">
        <span>Net Uncollected:</span>
        <span className="font-mono font-semibold tabular-nums">
          {formatINR(Math.max(0, revenue - collected))}
        </span>
      </div>
    </div>
  );
}

export function ReportsView({ onNavigate }: ReportsViewProps) {
  const { activeShop, customers, deliveries, timelines, loadAllTimelinesForReport } = useKhata();
  const [loading, setLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const refreshReport = useCallback(async () => {
    setLoading(true);
    try {
      await loadAllTimelinesForReport();
    } finally {
      setLoading(false);
    }
  }, [loadAllTimelinesForReport]);

  useEffect(() => {
    refreshReport();
  }, [refreshReport, activeShop.shopKey]);

  const rollingMonths = useMemo(() => buildRollingMonthKeys(6), []);

  const reportData = useMemo(() => {
    const monthlyMap = new Map<string, { revenue: number; collected: number; ordersCount: number }>();
    for (const m of rollingMonths) {
      monthlyMap.set(m, { revenue: 0, collected: 0, ordersCount: 0 });
    }

    const perCustomerMap = new Map<
      string,
      { billed: number; collected: number; ordersCount: number }
    >();
    for (const c of customers) {
      perCustomerMap.set(c.id, { billed: 0, collected: 0, ordersCount: 0 });
    }

    const allEntries: TimelineEntry[] = Object.values(timelines).flat();
    let hasTimelineOrders = false;

    for (const entry of allEntries) {
      const mKey = extractEntryMonthKey(entry);
      if (!monthlyMap.has(mKey)) {
        monthlyMap.set(mKey, { revenue: 0, collected: 0, ordersCount: 0 });
      }
      const bucket = monthlyMap.get(mKey)!;
      const custBucket = perCustomerMap.get(entry.customerId) || {
        billed: 0,
        collected: 0,
        ordersCount: 0,
      };

      if (entry.entryType === 'order' || entry.entryType === 'order_due') {
        const amt = Math.max(0, Math.round(entry.amount || 0));
        if (selectedMonth === 'all' || selectedMonth === mKey) {
          custBucket.billed += amt;
          custBucket.ordersCount += 1;
        }
        bucket.revenue += amt;
        bucket.ordersCount += 1;
        hasTimelineOrders = true;
      } else if (entry.entryType === 'payment') {
        const amt = Math.abs(Math.round(entry.amount || 0));
        if (selectedMonth === 'all' || selectedMonth === mKey) {
          custBucket.collected += amt;
        }
        bucket.collected += amt;
      }

      perCustomerMap.set(entry.customerId, custBucket);
    }

    // Include delivery fallback if timelines haven't populated order rows yet
    if (!hasTimelineOrders && deliveries.length > 0) {
      for (const d of deliveries) {
        const mKey = d.deliveryDate?.slice(0, 7) || toMonthKey(new Date());
        if (!monthlyMap.has(mKey)) {
          monthlyMap.set(mKey, { revenue: 0, collected: 0, ordersCount: 0 });
        }
        const bucket = monthlyMap.get(mKey)!;
        bucket.revenue += Math.max(0, Math.round(d.amount || 0));
        bucket.ordersCount += 1;
        if (selectedMonth === 'all' || selectedMonth === mKey) {
          const custBucket = perCustomerMap.get(d.customerId) || {
            billed: 0,
            collected: 0,
            ordersCount: 0,
          };
          custBucket.billed += Math.max(0, Math.round(d.amount || 0));
          custBucket.ordersCount += 1;
          perCustomerMap.set(d.customerId, custBucket);
        }
      }
    }

    const sortedKeys = Array.from(monthlyMap.keys()).sort();
    const monthlySeries = sortedKeys.map((key) => {
      const row = monthlyMap.get(key)!;
      return {
        monthKey: key,
        month: formatMonthLabel(key),
        revenue: row.revenue,
        collected: row.collected,
        ordersCount: row.ordersCount,
      };
    });

    const filteredRows =
      selectedMonth === 'all'
        ? monthlySeries
        : monthlySeries.filter((r) => r.monthKey === selectedMonth);

    const totalRevenue = filteredRows.reduce((s, r) => s + r.revenue, 0);
    const totalCollected = filteredRows.reduce((s, r) => s + r.collected, 0);
    const totalOrders = filteredRows.reduce((s, r) => s + r.ordersCount, 0);
    const totalOutstanding = customers.reduce((s, c) => s + Math.max(0, c.balanceDue), 0);
    const collectionRate =
      totalRevenue > 0 ? Math.min(100, Math.round((totalCollected / totalRevenue) * 100)) : 0;

    const ledgerPieData = [
      { name: 'Collected', value: totalCollected, color: '#156E3F' },
      { name: 'Outstanding Due', value: totalOutstanding, color: '#9A5200' },
    ].filter((d) => d.value > 0);

    const customerBreakdown = customers
      .map((c) => {
        const stats = perCustomerMap.get(c.id) || { billed: 0, collected: 0, ordersCount: 0 };
        return {
          customer: c,
          billed: stats.billed,
          collected: stats.collected,
          ordersCount: stats.ordersCount,
        };
      })
      .sort((a, b) => b.customer.balanceDue - a.customer.balanceDue || b.billed - a.billed);

    return {
      monthlySeries,
      totalRevenue,
      totalCollected,
      totalOrders,
      totalOutstanding,
      collectionRate,
      ledgerPieData,
      customerBreakdown,
    };
  }, [rollingMonths, customers, timelines, deliveries, selectedMonth]);

  return (
    <AppShell
      route={{ name: 'reports' }}
      onNavigate={onNavigate}
      title="Monthly Summary"
      subtitle={`${activeShop.shopName} · Revenue & Ledger`}
    >
      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2">
            <span className="font-label text-xs font-semibold text-light-on-surface-variant">
              Period:
            </span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-10 px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-label text-sm font-semibold focus:border-light-primary outline-none"
            >
              <option value="all">Last 6 months</option>
              {reportData.monthlySeries.map((m) => (
                <option key={m.monthKey} value={m.monthKey}>
                  {m.month}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={refreshReport}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-primary font-label text-xs font-semibold hover:bg-light-primary-container transition-colors disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-base ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            >
              refresh
            </span>
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-xs font-semibold hover:bg-light-surface-container-low transition-colors"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              print
            </span>
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const periodLabel =
                selectedMonth === 'all'
                  ? 'Last 6 months'
                  : reportData.monthlySeries.find((m) => m.monthKey === selectedMonth)?.month ||
                    selectedMonth;
              const seriesForPdf =
                selectedMonth === 'all'
                  ? reportData.monthlySeries
                  : reportData.monthlySeries.filter((m) => m.monthKey === selectedMonth);
              exportMonthlyLedgerPdf({
                shop: activeShop,
                periodLabel,
                totalRevenue: reportData.totalRevenue,
                totalCollected: reportData.totalCollected,
                totalOutstanding: reportData.totalOutstanding,
                totalOrders: reportData.totalOrders,
                collectionRate: reportData.collectionRate,
                deliveredCount: deliveries.filter((d) => d.status === 'delivered').length,
                pendingCount: deliveries.filter((d) => d.status === 'pending').length,
                monthlySeries: seriesForPdf,
                customerBreakdown: reportData.customerBreakdown,
              });
            }}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <section aria-label="Revenue and collection metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Monthly revenue
          </span>
          <p className="font-display text-2xl sm:text-[28px] font-bold text-light-primary tabular-nums">
            {formatINR(reportData.totalRevenue)}
          </p>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            {reportData.totalOrders} order{reportData.totalOrders === 1 ? '' : 's'} billed
          </span>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Collected
          </span>
          <p className="font-display text-2xl sm:text-[28px] font-bold text-paid tabular-nums">
            {formatINR(reportData.totalCollected)}
          </p>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            UPI &amp; cash received
          </span>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Outstanding due
          </span>
          <p className="font-display text-2xl sm:text-[28px] font-bold text-due tabular-nums">
            {formatINR(reportData.totalOutstanding)}
          </p>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            Across {customers.filter((c) => c.balanceDue > 0).length} customer khatas
          </span>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Collection rate
          </span>
          <p className="font-display text-2xl sm:text-[28px] font-bold text-light-on-surface tabular-nums">
            {reportData.totalRevenue > 0 ? `${reportData.collectionRate}%` : '—'}
          </p>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            {deliveries.filter((d) => d.status === 'delivered').length} delivered /{' '}
            {deliveries.filter((d) => d.status === 'pending').length} pending
          </span>
        </article>
      </section>

      {reportData.totalRevenue === 0 && reportData.totalCollected === 0 && (
        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-2xl text-light-primary" aria-hidden="true">
              insights
            </span>
            <div>
              <p className="font-title text-base font-semibold text-light-on-surface">
                No transactions recorded yet for {activeShop.shopName}
              </p>
              <p className="font-body text-sm text-light-on-surface-variant">
                Confirm orders or record payments to populate the monthly revenue and collection charts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'new-message' })}
            className="min-h-11 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold"
          >
            Draft first order
          </button>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-6 items-stretch">
        {/* Monthly Revenue vs Collections BarChart */}
        <section
          aria-label="Monthly revenue versus collections chart"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 sm:p-5 flex flex-col gap-3"
        >
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">
                Monthly Revenue vs Collections
              </h2>
              <p className="font-body text-xs text-light-on-surface-variant">
                Orders billed compared against payments received each month
              </p>
            </div>
          </header>

          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={reportData.monthlySeries}
                margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#D5C9BA" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#5A4945', fontSize: 12 }}
                  axisLine={{ stroke: '#D5C9BA' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#5A4945', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val: number) => (val >= 1000 ? `₹${(val / 1000).toFixed(1)}k` : `₹${val}`)}
                />
                <Tooltip content={<MonthlyChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="revenue"
                  name="Revenue (Billed)"
                  fill="#8F141D"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
                <Bar
                  dataKey="collected"
                  name="Collections"
                  fill="#156E3F"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Ledger Collection Mix PieChart */}
        <section
          aria-label="Ledger collection breakdown"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3"
        >
          <div>
            <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">
              Ledger Collection Mix
            </h2>
            <p className="font-body text-xs text-light-on-surface-variant">
              Collected payments vs remaining khata receivables
            </p>
          </div>

          {reportData.ledgerPieData.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-center gap-2 text-light-on-surface-variant">
              <span className="material-symbols-outlined text-3xl text-light-outline" aria-hidden="true">
                donut_large
              </span>
              <p className="font-body text-sm">No ledger balances yet</p>
            </div>
          ) : (
            <div className="w-full h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={reportData.ledgerPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {reportData.ledgerPieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatINR(Number(value) || 0)}
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: '#D5C9BA',
                      backgroundColor: '#FFFFFF',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="border-t border-light-surface-container pt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="px-3 py-2 rounded bg-paid-container text-on-paid-container">
              <span className="block font-label">Collected</span>
              <span className="font-mono font-semibold text-sm tabular-nums">
                {formatINR(reportData.totalCollected)}
              </span>
            </div>
            <div className="px-3 py-2 rounded bg-due-container text-on-due-container">
              <span className="block font-label">Receivable Due</span>
              <span className="font-mono font-semibold text-sm tabular-nums">
                {formatINR(reportData.totalOutstanding)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Customer Ledger Summary Table */}
      <section
        aria-label="Customer ledger summary"
        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl overflow-hidden"
      >
        <header className="px-4 py-3 border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">
            Customer Ledger Summary
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            {reportData.customerBreakdown.length} customer{reportData.customerBreakdown.length === 1 ? '' : 's'}
          </span>
        </header>

        {reportData.customerBreakdown.length === 0 ? (
          <div className="p-6 text-center text-sm text-light-on-surface-variant">
            No customers in {activeShop.shopName} yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-light-surface-container-low text-light-on-surface-variant font-label text-xs border-b border-light-outline-variant">
                  <th className="py-2.5 px-4 font-semibold">Customer</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Billed</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Collected</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Current Due</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right print:hidden">Khata PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {reportData.customerBreakdown.map(({ customer, billed, collected }) => (
                  <tr
                    key={customer.id}
                    onClick={() => onNavigate({ name: 'customer-detail', customerId: customer.id })}
                    className="hover:bg-light-surface-container-low cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-title font-semibold text-light-on-surface">
                      {customer.name}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatINR(billed)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-paid">
                      {formatINR(collected)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                        customer.balanceDue > 0 ? 'text-due' : 'text-paid'
                      }`}
                    >
                      {formatINR(customer.balanceDue)}
                    </td>
                    <td className="py-3 px-4 text-xs text-light-on-surface-variant">
                      {customer.statusText}
                    </td>
                    <td
                      className="py-3 px-4 text-right print:hidden"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const targetCustomer: Customer = customer;
                          exportCustomerKhataPdf({
                            shop: activeShop,
                            customer: targetCustomer,
                            timeline: timelines[targetCustomer.id] || [],
                            pendingDeliveries: deliveries.filter(
                              (d) =>
                                d.customerId === targetCustomer.id && d.status === 'pending',
                            ),
                          });
                        }}
                        aria-label={`Export ${customer.name} khata PDF`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container-low border border-light-outline-variant text-light-primary font-label text-xs font-semibold hover:bg-light-primary-container transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">
                          download
                        </span>
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
