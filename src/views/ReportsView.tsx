import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  convertBaseToDisplay,
  formatPKR,
  toDateObj,
  toLocalDateString,
  type Category,
  type Customer,
  type DailyClosing,
  type Expense,
  type Product,
  type ProductionBatch,
  type Purchase,
  type RawMaterial,
  type Sale,
  type SaleItem,
  type SaleReturn,
  type StockMovement,
  type Supplier,
  type UserProfile,
} from '@/src/types/pos';

type ReportType =
  | 'pnl'
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'custom_sales'
  | 'product_sales'
  | 'category_sales'
  | 'employee_sales'
  | 'payment_method'
  | 'purchases'
  | 'supplier_balance'
  | 'raw_inventory'
  | 'finished_inventory'
  | 'production'
  | 'wastage'
  | 'expenses'
  | 'customer_outstanding'
  | 'cash_closing';

const REPORT_LIST: Array<{ id: ReportType; label: string }> = [
  { id: 'pnl', label: 'Profit & Loss Statement' },
  { id: 'daily_sales', label: '1. Daily Sales Report' },
  { id: 'weekly_sales', label: '2. Weekly Sales Report' },
  { id: 'monthly_sales', label: '3. Monthly Sales Report' },
  { id: 'custom_sales', label: '4. Custom Date Range Sales' },
  { id: 'product_sales', label: '5. Product-wise Sales' },
  { id: 'category_sales', label: '6. Category-wise Sales' },
  { id: 'employee_sales', label: '7. Employee-wise Sales' },
  { id: 'payment_method', label: '8. Payment Method Report' },
  { id: 'purchases', label: '9. Purchase Report' },
  { id: 'supplier_balance', label: '10. Supplier Balance Report' },
  { id: 'raw_inventory', label: '11. Raw Material Inventory' },
  { id: 'finished_inventory', label: '12. Finished Product Inventory' },
  { id: 'production', label: '13. Production Report' },
  { id: 'wastage', label: '14. Wastage Report' },
  { id: 'expenses', label: '15. Expenses Report' },
  { id: 'customer_outstanding', label: '16. Customer Outstanding' },
  { id: 'cash_closing', label: '18. Cash Closing Report' },
];

interface ReportsViewProps {
  sales: Sale[];
  saleItems: SaleItem[];
  saleReturns: SaleReturn[];
  expenses: Expense[];
  products: Product[];
  categories: Category[];
  rawMaterials: RawMaterial[];
  productionBatches: ProductionBatch[];
  purchases: Purchase[];
  suppliers: Supplier[];
  customers: Customer[];
  dailyClosings: DailyClosing[];
  stockMovements: StockMovement[];
  users: UserProfile[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  sales,
  saleItems,
  saleReturns,
  expenses,
  products,
  categories,
  rawMaterials,
  productionBatches,
  purchases,
  suppliers,
  customers,
  dailyClosings,
  stockMovements,
  users,
}) => {
  const today = toLocalDateString();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [reportType, setReportType] = useState<ReportType>('pnl');
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [productFilter, setProductFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');

  // Effective date window based on report presets
  const effectiveRange = useMemo(() => {
    const now = new Date();
    if (reportType === 'daily_sales') {
      return { start: today, end: today };
    }
    if (reportType === 'weekly_sales') {
      const d = new Date(now);
      d.setDate(now.getDate() - 6);
      return { start: toLocalDateString(d), end: today };
    }
    if (reportType === 'monthly_sales') {
      return { start: `${today.slice(0, 7)}-01`, end: today };
    }
    return { start: startDate, end: endDate };
  }, [reportType, startDate, endDate, today]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const d = toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt));
      if (d < effectiveRange.start || d > effectiveRange.end) return false;
      if (employeeFilter !== 'ALL' && s.cashierId !== employeeFilter) return false;
      if (paymentFilter !== 'ALL' && s.paymentMethod !== paymentFilter) return false;
      return true;
    });
  }, [sales, effectiveRange, employeeFilter, paymentFilter]);

  const filteredSaleIds = useMemo(() => new Set(filteredSales.map((s) => s.id)), [filteredSales]);

  const filteredSaleItems = useMemo(() => {
    return saleItems.filter((si) => {
      if (!filteredSaleIds.has(si.saleId)) return false;
      if (productFilter !== 'ALL' && si.productId !== productFilter) return false;
      if (categoryFilter !== 'ALL' && si.categoryName !== categoryFilter) return false;
      return true;
    });
  }, [saleItems, filteredSaleIds, productFilter, categoryFilter]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (e.expenseDate < effectiveRange.start || e.expenseDate > effectiveRange.end) return false;
      if (paymentFilter !== 'ALL' && e.paymentMethod !== paymentFilter) return false;
      return true;
    });
  }, [expenses, effectiveRange, paymentFilter]);

  const filteredReturns = useMemo(() => {
    return saleReturns.filter((sr) => {
      const d = toLocalDateString(toDateObj(sr.createdAt));
      return d >= effectiveRange.start && d <= effectiveRange.end;
    });
  }, [saleReturns, effectiveRange]);

  // Exact Profit & Loss Calculation per Section 14
  const pnl = useMemo(() => {
    const grossSales = filteredSales.reduce((sum, s) => sum + Number(s.subtotal || 0), 0);
    const totalDiscounts = filteredSales.reduce(
      (sum, s) => sum + Number(s.itemDiscountTotal || 0) + Number(s.orderDiscount || 0),
      0
    );
    const totalReturns = filteredReturns.reduce((sum, r) => sum + Number(r.totalRefund || 0), 0);
    const taxCollected = filteredSales.reduce((sum, s) => sum + Number(s.taxAmount || 0), 0);
    const netSales = Number((grossSales - totalDiscounts - totalReturns).toFixed(2));

    // COGS of sold items excluding returned resellable cost
    const totalCogsSold = filteredSales.reduce((sum, s) => sum + Number(s.totalCogs || 0), 0);
    const returnedCogs = filteredSaleItems.reduce(
      (sum, si) => sum + Number(si.returnedQty || 0) * Number(si.unitCost || 0),
      0
    );
    const cogs = Math.max(0, Number((totalCogsSold - returnedCogs).toFixed(2)));
    const grossProfit = Number((netSales - cogs).toFixed(2));
    const operatingExpenses = Number(filteredExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0).toFixed(2));
    const netOperatingProfit = Number((grossProfit - operatingExpenses).toFixed(2));

    return {
      grossSales,
      totalDiscounts,
      totalReturns,
      taxCollected,
      netSales,
      cogs,
      grossProfit,
      operatingExpenses,
      netOperatingProfit,
    };
  }, [filteredSales, filteredSaleItems, filteredReturns, filteredExpenses]);

  // Unified Table Data (headers + rows) for viewing and exporting to PDF/Excel/CSV
  const tableData = useMemo((): { title: string; headers: string[]; rows: Array<Array<string | number>> } => {
    switch (reportType) {
      case 'pnl':
        return {
          title: `Profit & Loss Statement (${effectiveRange.start} to ${effectiveRange.end})`,
          headers: ['Accounting Line Item', 'Formula / Basis', 'Amount (PKR)'],
          rows: [
            ['Gross Sales', 'Total Sales Before Discounts', pnl.grossSales.toFixed(2)],
            ['Less: Discounts', 'Item + Order Discounts', `-${pnl.totalDiscounts.toFixed(2)}`],
            ['Less: Sales Returns', 'Approved Refunds', `-${pnl.totalReturns.toFixed(2)}`],
            ['Net Sales', 'Gross Sales - Discounts - Returns', pnl.netSales.toFixed(2)],
            ['Less: Cost of Goods Sold (COGS)', 'Weighted Average / Recipe Cost', `-${pnl.cogs.toFixed(2)}`],
            ['Gross Profit', 'Net Sales - COGS', pnl.grossProfit.toFixed(2)],
            ['Less: Operating Expenses', 'Rent, Utilities, Salaries, etc.', `-${pnl.operatingExpenses.toFixed(2)}`],
            ['Net Operating Profit', 'Gross Profit - Operating Expenses', pnl.netOperatingProfit.toFixed(2)],
          ],
        };

      case 'daily_sales':
      case 'weekly_sales':
      case 'monthly_sales':
      case 'custom_sales':
        return {
          title: `Sales Report (${effectiveRange.start} to ${effectiveRange.end})`,
          headers: ['Invoice #', 'Date', 'Cashier', 'Payment', 'Subtotal', 'Discount', 'Grand Total', 'COGS', 'Gross Profit'],
          rows: filteredSales.map((s) => [
            s.invoiceNumber,
            toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt)),
            s.cashierName,
            s.paymentMethod,
            s.subtotal.toFixed(2),
            (s.itemDiscountTotal + s.orderDiscount).toFixed(2),
            s.grandTotal.toFixed(2),
            s.totalCogs.toFixed(2),
            s.grossProfit.toFixed(2),
          ]),
        };

      case 'product_sales': {
        const map = new Map<string, { name: string; cat: string; qty: number; rev: number; cost: number }>();
        filteredSaleItems.forEach((si) => {
          const netQty = Math.max(0, si.qty - (si.returnedQty || 0));
          const cur = map.get(si.productId) || { name: si.productName, cat: si.categoryName, qty: 0, rev: 0, cost: 0 };
          cur.qty += netQty;
          cur.rev += si.lineTotal;
          cur.cost += netQty * si.unitCost;
          map.set(si.productId, cur);
        });
        return {
          title: 'Product-wise Sales Report',
          headers: ['Product', 'Category', 'Net Qty Sold', 'Revenue (PKR)', 'COGS (PKR)', 'Gross Profit (PKR)'],
          rows: Array.from(map.values()).map((r) => [
            r.name,
            r.cat,
            r.qty,
            r.rev.toFixed(2),
            r.cost.toFixed(2),
            (r.rev - r.cost).toFixed(2),
          ]),
        };
      }

      case 'category_sales': {
        const map = new Map<string, { cat: string; qty: number; rev: number }>();
        filteredSaleItems.forEach((si) => {
          const cur = map.get(si.categoryName) || { cat: si.categoryName, qty: 0, rev: 0 };
          cur.qty += Math.max(0, si.qty - (si.returnedQty || 0));
          cur.rev += si.lineTotal;
          map.set(si.categoryName, cur);
        });
        return {
          title: 'Category-wise Sales Report',
          headers: ['Category', 'Units Sold', 'Total Revenue (PKR)'],
          rows: Array.from(map.values()).map((r) => [r.cat, r.qty, r.rev.toFixed(2)]),
        };
      }

      case 'employee_sales': {
        const map = new Map<string, { name: string; orders: number; total: number }>();
        filteredSales.forEach((s) => {
          const cur = map.get(s.cashierId) || { name: s.cashierName, orders: 0, total: 0 };
          cur.orders += 1;
          cur.total += s.grandTotal;
          map.set(s.cashierId, cur);
        });
        return {
          title: 'Employee-wise Sales Report',
          headers: ['Employee', 'Orders Processed', 'Total Sales (PKR)'],
          rows: Array.from(map.values()).map((r) => [r.name, r.orders, r.total.toFixed(2)]),
        };
      }

      case 'payment_method': {
        const map = new Map<string, number>();
        filteredSales.forEach((s) => {
          if (s.payments && s.payments.length > 0) {
            s.payments.forEach((p) => map.set(p.method, (map.get(p.method) || 0) + p.amount));
          } else {
            map.set(s.paymentMethod, (map.get(s.paymentMethod) || 0) + s.grandTotal);
          }
        });
        return {
          title: 'Payment Method Breakdown Report',
          headers: ['Payment Method', 'Total Collected (PKR)'],
          rows: Array.from(map.entries()).map(([m, amt]) => [m, amt.toFixed(2)]),
        };
      }

      case 'purchases':
        return {
          title: 'Purchase Invoices Report',
          headers: ['Invoice #', 'Date', 'Supplier', 'Total', 'Paid', 'Balance', 'Status'],
          rows: purchases
            .filter((p) => p.purchaseDate >= effectiveRange.start && p.purchaseDate <= effectiveRange.end)
            .map((p) => [
              p.invoiceNumber,
              p.purchaseDate,
              p.supplierName,
              p.totalAmount.toFixed(2),
              p.paidAmount.toFixed(2),
              p.remainingBalance.toFixed(2),
              p.paymentStatus,
            ]),
        };

      case 'supplier_balance':
        return {
          title: 'Supplier Balance Report',
          headers: ['Supplier', 'Phone', 'Total Purchases', 'Total Paid', 'Outstanding Balance'],
          rows: suppliers.map((s) => [s.name, s.phone, s.totalPurchases.toFixed(2), s.totalPaid.toFixed(2), s.balance.toFixed(2)]),
        };

      case 'raw_inventory':
        return {
          title: 'Raw Material Inventory Report',
          headers: ['Material', 'SKU', 'Stock', 'Cost / Base Unit', 'Valuation (PKR)'],
          rows: rawMaterials.map((r) => [
            r.name,
            r.sku,
            convertBaseToDisplay(r.currentStockBase, r.baseUnit),
            `${r.costPerBaseUnit.toFixed(2)}/${r.baseUnit}`,
            (r.currentStockBase * r.costPerBaseUnit).toFixed(2),
          ]),
        };

      case 'finished_inventory':
        return {
          title: 'Finished Product Inventory Report',
          headers: ['Product', 'Category', 'SKU', 'Stock', 'Unit Cost', 'Selling Price', 'Cost Valuation'],
          rows: products.map((p) => [
            p.name,
            p.categoryName,
            p.sku,
            `${p.currentStock} ${p.unit}`,
            p.purchaseCost.toFixed(2),
            p.sellingPrice.toFixed(2),
            (p.currentStock * p.purchaseCost).toFixed(2),
          ]),
        };

      case 'production':
        return {
          title: 'Bakery Production Report',
          headers: ['Batch #', 'Date', 'Product', 'Produced', 'Waste/Dmg', 'Sellable', 'Batch Cost'],
          rows: productionBatches
            .filter((b) => b.productionDate >= effectiveRange.start && b.productionDate <= effectiveRange.end)
            .map((b) => [b.batchNumber, b.productionDate, b.productName, b.producedQty, b.wastageQty + b.damagedQty, b.sellableQty, b.totalCost.toFixed(2)]),
        };

      case 'wastage':
        return {
          title: 'Wastage & Damaged Stock Report',
          headers: ['Date', 'Item', 'Qty Lost', 'Unit Cost', 'Loss Value (PKR)', 'Notes'],
          rows: stockMovements
            .filter((m) => m.movementType === 'WASTAGE')
            .map((m) => [
              toLocalDateString(toDateObj(m.createdAt)),
              m.itemName,
              Math.abs(m.quantityDelta),
              m.unitCost.toFixed(2),
              (Math.abs(m.quantityDelta) * m.unitCost).toFixed(2),
              m.notes || '-',
            ]),
        };

      case 'expenses':
        return {
          title: 'Operating Expenses Report',
          headers: ['Date', 'Title', 'Category', 'Method', 'Amount (PKR)'],
          rows: filteredExpenses.map((e) => [e.expenseDate, e.title, e.category, e.paymentMethod, e.amount.toFixed(2)]),
        };

      case 'customer_outstanding':
        return {
          title: 'Customer Outstanding Balances Report',
          headers: ['Customer', 'Phone', 'Total Purchases', 'Outstanding Balance (PKR)'],
          rows: customers.map((c) => [c.name, c.phone, c.totalPurchases.toFixed(2), c.outstandingBalance.toFixed(2)]),
        };

      case 'cash_closing':
        return {
          title: 'Cash Closing Report',
          headers: ['Date', 'Closed By', 'Opening', 'Cash Sales', 'Expected Cash', 'Counted Cash', 'Difference'],
          rows: dailyClosings.map((dc) => [
            dc.closingDate,
            dc.closedByName,
            dc.openingCash.toFixed(2),
            dc.cashSales.toFixed(2),
            dc.expectedClosingCash.toFixed(2),
            dc.actualCashCounted.toFixed(2),
            dc.cashDifference.toFixed(2),
          ]),
        };
    }
  }, [
    reportType,
    effectiveRange,
    pnl,
    filteredSales,
    filteredSaleItems,
    filteredExpenses,
    purchases,
    suppliers,
    rawMaterials,
    products,
    productionBatches,
    stockMovements,
    customers,
    dailyClosings,
  ]);

  const exportCSV = () => {
    const csvLines = [
      tableData.headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...tableData.rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dubai-mart-${reportType}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([tableData.headers, ...tableData.rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `dubai-mart-${reportType}-${today}.xlsx`);
  };

  const exportPDF = () => {
    const docPdf = new jsPDF();
    docPdf.setFontSize(14);
    docPdf.text('DUBAI MART SWEETS & BAKERS', 14, 15);
    docPdf.setFontSize(11);
    docPdf.text(tableData.title, 14, 23);
    autoTable(docPdf, {
      startY: 28,
      head: [tableData.headers],
      body: tableData.rows.map((r) => r.map(String)),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [36, 20, 14] },
    });
    docPdf.save(`dubai-mart-${reportType}-${today}.pdf`);
  };

  return (
    <div className="space-y-5">
      {/* P&L Quick Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Gross Sales</div>
          <div className="font-mono-num font-bold text-base mt-1">{formatPKR(pnl.grossSales)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Net Sales</div>
          <div className="font-mono-num font-bold text-base mt-1">{formatPKR(pnl.netSales)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">COGS</div>
          <div className="font-mono-num font-bold text-base mt-1">{formatPKR(pnl.cogs)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Gross Profit</div>
          <div className="font-mono-num font-bold text-base mt-1 text-emerald-800">{formatPKR(pnl.grossProfit)}</div>
        </div>
        <div className="bg-[#24140E] text-[#FAF6F0] rounded-xl p-4">
          <div className="text-xs text-[#C6922C]">Net Operating Profit</div>
          <div className="font-mono-num font-bold text-base mt-1">{formatPKR(pnl.netOperatingProfit)}</div>
        </div>
      </div>

      {/* Filters & Report Picker */}
      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2 font-semibold text-[#24140E]"
            >
              {REPORT_LIST.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2" />
            <span className="text-[#6E584B]">to</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={exportPDF} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button type="button" onClick={exportExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] font-semibold">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-800" /> Excel
            </button>
            <button type="button" onClick={exportCSV} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] font-semibold">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2 border-t border-[#E6DDD0]/60">
          <select value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2">
            <option value="ALL">All Products</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2">
            <option value="ALL">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
          <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2">
            <option value="ALL">All Employees</option>
            {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName}</option>)}
          </select>
          <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2">
            <option value="ALL">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="SPLIT">Split</option>
            <option value="CREDIT">Credit</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
        <h3 className="font-display text-lg font-bold text-[#24140E]">{tableData.title}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                {tableData.headers.map((h) => (
                  <th key={h} className="py-2 text-left font-semibold pr-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableData.rows.length === 0 ? (
                <tr>
                  <td colSpan={tableData.headers.length} className="py-8 text-center text-[#6E584B]">
                    No records match the selected filters and date range.
                  </td>
                </tr>
              ) : (
                tableData.rows.map((row, idx) => (
                  <tr key={idx} className="border-b border-[#E6DDD0]/60">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2.5 pr-4 font-mono-num text-[#24140E]">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
