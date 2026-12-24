import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Printer, Sparkles } from 'lucide-react';
import {
  convertBaseToDisplay,
  formatPKR,
  toDateObj,
  toLocalDateString,
  type Customer,
  type Expense,
  type Product,
  type RawMaterial,
  type Sale,
  type SaleItem,
  type Supplier,
} from '@/src/types/pos';

interface DashboardViewProps {
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  products: Product[];
  rawMaterials: RawMaterial[];
  suppliers: Supplier[];
  customers: Customer[];
  hasCategories: boolean;
  onSeedCatalog: () => Promise<void>;
  onNavigate: (tab: string) => void;
  onReprintSale: (sale: Sale) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  sales,
  saleItems,
  expenses,
  products,
  rawMaterials,
  suppliers,
  customers,
  hasCategories,
  onSeedCatalog,
  onNavigate,
  onReprintSale,
}) => {
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [seeding, setSeeding] = useState(false);

  const todayStr = toLocalDateString(new Date());

  const stats = useMemo(() => {
    const todaySales = sales.filter((s) => toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt)) === todayStr);
    const todayExpenses = expenses.filter((e) => e.expenseDate === todayStr);

    let cashSales = 0;
    let cardSales = 0;
    let otherSales = 0;
    let totalSalesToday = 0;
    let totalGrossProfitToday = 0;

    todaySales.forEach((s) => {
      totalSalesToday += Number(s.grandTotal || 0);
      totalGrossProfitToday += Number(s.grossProfit || 0);
      if (Array.isArray(s.payments) && s.payments.length > 0) {
        s.payments.forEach((p) => {
          const amt = Number(p.amount || 0);
          if (p.method === 'CASH') cashSales += amt;
          else if (p.method === 'CARD') cardSales += amt;
          else otherSales += amt;
        });
      } else {
        if (s.paymentMethod === 'CASH') cashSales += Number(s.grandTotal || 0);
        else if (s.paymentMethod === 'CARD') cardSales += Number(s.grandTotal || 0);
        else otherSales += Number(s.grandTotal || 0);
      }
    });

    const totalExpensesToday = todayExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const netProfitToday = totalGrossProfitToday - totalExpensesToday;

    const finishedValue = products.reduce(
      (sum, p) => sum + Number(p.currentStock || 0) * Number(p.purchaseCost || 0),
      0
    );
    const rawValue = rawMaterials.reduce(
      (sum, r) => sum + Number(r.currentStockBase || 0) * Number(r.costPerBaseUnit || 0),
      0
    );

    const lowStockProducts = products.filter((p) => p.active && p.currentStock <= p.minStock);
    const lowStockRaw = rawMaterials.filter((r) => r.active && r.currentStockBase <= r.minStockBase);

    const pendingSupplierPayments = suppliers.reduce((sum, s) => sum + Math.max(0, Number(s.balance || 0)), 0);
    const customerOutstanding = customers.reduce((sum, c) => sum + Math.max(0, Number(c.outstandingBalance || 0)), 0);

    return {
      totalSalesToday,
      todayOrders: todaySales.length,
      cashSales,
      cardSales,
      otherSales,
      totalExpensesToday,
      grossProfitToday: totalGrossProfitToday,
      netProfitToday,
      totalInventoryValue: finishedValue + rawValue,
      finishedValue,
      rawValue,
      lowStockProducts,
      lowStockRaw,
      pendingSupplierPayments,
      customerOutstanding,
    };
  }, [sales, expenses, products, rawMaterials, suppliers, customers, todayStr]);

  const chartData = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ label: string; key: string; sales: number; expenses: number; profit: number }> = [];

    if (chartPeriod === 'daily') {
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = toLocalDateString(d);
        buckets.push({
          label: d.toLocaleDateString('en-PK', { month: 'short', day: 'numeric' }),
          key,
          sales: 0,
          expenses: 0,
          profit: 0,
        });
      }
      sales.forEach((s) => {
        const k = toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt));
        const b = buckets.find((x) => x.key === k);
        if (b) {
          b.sales += Number(s.grandTotal || 0);
          b.profit += Number(s.grossProfit || 0);
        }
      });
      expenses.forEach((e) => {
        const b = buckets.find((x) => x.key === e.expenseDate);
        if (b) {
          b.expenses += Number(e.amount || 0);
          b.profit -= Number(e.amount || 0);
        }
      });
    } else if (chartPeriod === 'weekly') {
      for (let w = 7; w >= 0; w--) {
        const end = new Date(now);
        end.setDate(now.getDate() - w * 7);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        buckets.push({
          label: `${start.getDate()}/${start.getMonth() + 1}`,
          key: `${toLocalDateString(start)}_${toLocalDateString(end)}`,
          sales: 0,
          expenses: 0,
          profit: 0,
        });
      }
      sales.forEach((s) => {
        const k = toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt));
        buckets.forEach((b) => {
          const [start, end] = b.key.split('_');
          if (k >= start && k <= end) {
            b.sales += Number(s.grandTotal || 0);
            b.profit += Number(s.grossProfit || 0);
          }
        });
      });
      expenses.forEach((e) => {
        buckets.forEach((b) => {
          const [start, end] = b.key.split('_');
          if (e.expenseDate >= start && e.expenseDate <= end) {
            b.expenses += Number(e.amount || 0);
            b.profit -= Number(e.amount || 0);
          }
        });
      });
    } else {
      for (let m = 5; m >= 0; m--) {
        const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          label: d.toLocaleDateString('en-PK', { month: 'short', year: '2-digit' }),
          key: ym,
          sales: 0,
          expenses: 0,
          profit: 0,
        });
      }
      sales.forEach((s) => {
        const d = toDateObj(s.createdAt || s.clientCreatedAt);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const b = buckets.find((x) => x.key === ym);
        if (b) {
          b.sales += Number(s.grandTotal || 0);
          b.profit += Number(s.grossProfit || 0);
        }
      });
      expenses.forEach((e) => {
        const ym = e.expenseDate.slice(0, 7);
        const b = buckets.find((x) => x.key === ym);
        if (b) {
          b.expenses += Number(e.amount || 0);
          b.profit -= Number(e.amount || 0);
        }
      });
    }

    return buckets.map((b) => ({
      ...b,
      sales: Math.round(b.sales),
      expenses: Math.round(b.expenses),
      profit: Math.round(b.profit),
    }));
  }, [chartPeriod, sales, expenses]);

  const bestSelling = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    saleItems.forEach((si) => {
      const netQty = Math.max(0, si.qty - (si.returnedQty || 0));
      if (netQty <= 0) return;
      const prev = map.get(si.productId) || { name: si.productName, qty: 0, revenue: 0 };
      prev.qty += netQty;
      prev.revenue += Number(si.lineTotal || 0);
      map.set(si.productId, prev);
    });
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [saleItems]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedCatalog();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {!hasCategories && products.length === 0 && (
        <div className="bg-[#24140E] text-[#FAF6F0] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#C6922C]">First-Time Setup</div>
            <h3 className="font-display text-xl font-bold mt-1">Initialize Dubai Mart Bakery Catalog</h3>
            <p className="text-xs text-[#FAF6F0]/75 mt-1 max-w-2xl">
              Load the 9 default bakery categories, sample finished products, essential raw ingredients, and a Chocolate Cake recipe to start billing and testing right away.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C6922C] text-[#24140E] text-sm font-semibold hover:bg-[#d8a33c] whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'Initializing...' : 'Load Starter Bakery Catalog'}
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Today&apos;s Total Sales</div>
          <div className="mt-1.5 font-mono-num text-xl md:text-2xl font-bold text-[#24140E]">
            {formatPKR(stats.totalSalesToday)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B] tabular-nums">{stats.todayOrders} orders today</div>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Today&apos;s Payment Split</div>
          <div className="mt-1.5 font-mono-num text-xl md:text-2xl font-bold text-[#24140E]">
            {formatPKR(stats.cashSales)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B] tabular-nums">
            Card {formatPKR(stats.cardSales)} · Other {formatPKR(stats.otherSales)}
          </div>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Today&apos;s Expenses</div>
          <div className="mt-1.5 font-mono-num text-xl md:text-2xl font-bold text-[#B91C1C]">
            {formatPKR(stats.totalExpensesToday)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B]">Operating cash &amp; bank outflows</div>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Today&apos;s Gross &amp; Net Profit</div>
          <div className={`mt-1.5 font-mono-num text-xl md:text-2xl font-bold ${stats.netProfitToday >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
            {formatPKR(stats.netProfitToday)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B] tabular-nums">
            Gross Profit: {formatPKR(stats.grossProfitToday)}
          </div>
        </div>
      </div>

      {/* Secondary KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Total Inventory Value</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-[#24140E]">
            {formatPKR(stats.totalInventoryValue)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B] tabular-nums">
            Finished {formatPKR(stats.finishedValue)} · Raw {formatPKR(stats.rawValue)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 hover:border-[#C6922C] transition-colors"
        >
          <div className="text-xs text-[#6E584B]">Low Stock Alerts</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-amber-800">
            {stats.lowStockProducts.length + stats.lowStockRaw.length} items
          </div>
          <div className="mt-1 text-xs text-[#6E584B] tabular-nums">
            {stats.lowStockProducts.length} finished · {stats.lowStockRaw.length} raw materials
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="text-left bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 hover:border-[#C6922C] transition-colors"
        >
          <div className="text-xs text-[#6E584B]">Pending Supplier Payments</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-[#24140E]">
            {formatPKR(stats.pendingSupplierPayments)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B]">Payable across active suppliers</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 hover:border-[#C6922C] transition-colors"
        >
          <div className="text-xs text-[#6E584B]">Customer Outstanding</div>
          <div className="mt-1 font-mono-num text-lg font-bold text-[#24140E]">
            {formatPKR(stats.customerOutstanding)}
          </div>
          <div className="mt-1 text-xs text-[#6E584B]">Receivable credit balances</div>
        </button>
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-semibold text-base text-[#24140E]">Sales vs Expenses</h3>
              <p className="text-xs text-[#6E584B]">Live revenue and operating expense comparison</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setChartPeriod(period)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-colors ${
                    chartPeriod === period
                      ? 'bg-[#24140E] text-[#FAF6F0]'
                      : 'text-[#6E584B] hover:text-[#24140E]'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6E584B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6E584B' }} />
                <Tooltip
                  formatter={(value: unknown) => formatPKR(Number(value || 0))}
                  contentStyle={{ backgroundColor: '#FFFDF9', borderColor: '#E6DDD0', fontSize: 12 }}
                />
                <Bar dataKey="sales" name="Sales" fill="#24140E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#C6922C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-semibold text-base text-[#24140E]">Net Profit Trend</h3>
            <p className="text-xs text-[#6E584B]">Gross profit minus operating expenses</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6DDD0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6E584B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6E584B' }} />
                <Tooltip
                  formatter={(value: unknown) => formatPKR(Number(value || 0))}
                  contentStyle={{ backgroundColor: '#FFFDF9', borderColor: '#E6DDD0', fontSize: 12 }}
                />
                <Line
                  type="monotone"
                  dataKey="profit"
                  name="Net Profit"
                  stroke="#15803D"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#15803D' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Tables: Best Sellers, Recent Transactions & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5">
          <h3 className="font-semibold text-base text-[#24140E] mb-3">Best-Selling Products</h3>
          {bestSelling.length === 0 ? (
            <p className="text-xs text-[#6E584B] py-6">Complete POS sales to see product rankings.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                    <th className="py-2 text-left font-semibold">Product</th>
                    <th className="py-2 text-right font-semibold">Qty Sold</th>
                    <th className="py-2 text-right font-semibold">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {bestSelling.map((item) => (
                    <tr key={item.name} className="border-b border-[#E6DDD0]/50">
                      <td className="py-2.5 font-medium text-[#24140E]">{item.name}</td>
                      <td className="py-2.5 text-right font-mono-num">{item.qty}</td>
                      <td className="py-2.5 text-right font-mono-num font-semibold">{formatPKR(item.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-base text-[#24140E]">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="text-xs font-semibold text-[#A87718] hover:underline"
            >
              Open POS Terminal
            </button>
          </div>
          {sales.length === 0 ? (
            <p className="text-xs text-[#6E584B] py-6">No transactions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                    <th className="py-2 text-left font-semibold">Invoice</th>
                    <th className="py-2 text-left font-semibold">Cashier · Method</th>
                    <th className="py-2 text-right font-semibold">Total</th>
                    <th className="py-2 text-right font-semibold">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.slice(0, 7).map((sale) => (
                    <tr key={sale.id} className="border-b border-[#E6DDD0]/50">
                      <td className="py-2.5 font-mono-num font-semibold text-[#24140E]">
                        {sale.invoiceNumber}
                        <div className="text-[11px] font-sans font-normal text-[#6E584B]">
                          {toDateObj(sale.createdAt || sale.clientCreatedAt).toLocaleString('en-PK', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 text-[#6E584B]">
                        {sale.cashierName} · {sale.paymentMethod}
                      </td>
                      <td className="py-2.5 text-right font-mono-num font-semibold text-[#24140E]">
                        {formatPKR(sale.grandTotal)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onReprintSale(sale)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E6DDD0] hover:bg-[#FAF6F0] text-[#24140E]"
                        >
                          <Printer className="w-3 h-3" />
                          Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {(stats.lowStockProducts.length > 0 || stats.lowStockRaw.length > 0) && (
        <div className="bg-[#FFFDF9] border border-amber-300 rounded-xl p-5">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            <span>Low Stock Alerts</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {stats.lowStockProducts.map((p) => (
              <div key={p.id} className="flex items-center justify-between border border-[#E6DDD0] rounded-lg px-3 py-2">
                <span className="font-medium text-[#24140E]">{p.name} (Finished)</span>
                <span className="font-mono-num text-amber-800 font-semibold">
                  {p.currentStock} {p.unit} (Min: {p.minStock})
                </span>
              </div>
            ))}
            {stats.lowStockRaw.map((r) => (
              <div key={r.id} className="flex items-center justify-between border border-[#E6DDD0] rounded-lg px-3 py-2">
                <span className="font-medium text-[#24140E]">{r.name} (Raw)</span>
                <span className="font-mono-num text-amber-800 font-semibold">
                  {convertBaseToDisplay(r.currentStockBase, r.baseUnit)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
