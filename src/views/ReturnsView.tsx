import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { fetchSaleItemsForSale, processSaleReturn } from '@/src/services/posService';
import {
  formatPKR,
  toDateObj,
  type CashRegister,
  type ReturnItemLine,
  type Sale,
  type SaleItem,
  type SaleReturn,
  type SinglePaymentMethod,
  type UserProfile,
} from '@/src/types/pos';

interface ReturnsViewProps {
  user: UserProfile;
  sales: Sale[];
  saleReturns: SaleReturn[];
  activeRegister: CashRegister | null;
}

export const ReturnsView: React.FC<ReturnsViewProps> = ({
  user,
  sales,
  saleReturns,
  activeRegister,
}) => {
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [returnEntries, setReturnEntries] = useState<Record<string, { qty: number; condition: 'RESELLABLE' | 'WASTAGE' }>>({});
  const [refundMethod, setRefundMethod] = useState<SinglePaymentMethod>('CASH');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSelectSale = async (sale: Sale) => {
    setSelectedSale(sale);
    const items = await fetchSaleItemsForSale(sale.id);
    setSaleItems(items);
    const init: Record<string, { qty: number; condition: 'RESELLABLE' | 'WASTAGE' }> = {};
    items.forEach((i) => {
      init[i.id] = { qty: 0, condition: 'RESELLABLE' };
    });
    setReturnEntries(init);
    setMsg(null);
  };

  const handleSearchInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = invoiceQuery.trim().toLowerCase();
    const match = sales.find((s) => s.invoiceNumber.toLowerCase() === q || s.invoiceNumber.toLowerCase().includes(q));
    if (!match) {
      setMsg({ type: 'error', text: `No invoice found matching "${invoiceQuery}".` });
      return;
    }
    await handleSelectSale(match);
  };

  const returnLines: ReturnItemLine[] = saleItems
    .filter((si) => (returnEntries[si.id]?.qty || 0) > 0)
    .map((si) => {
      const entry = returnEntries[si.id];
      const perUnitPaid = si.qty > 0 ? si.lineTotal / si.qty : si.unitPrice;
      return {
        saleItemId: si.id,
        productId: si.productId,
        productName: si.productName,
        qty: entry.qty,
        unitPrice: Number(perUnitPaid.toFixed(2)),
        refundAmount: Number((entry.qty * perUnitPaid).toFixed(2)),
        condition: entry.condition,
      };
    });

  const totalRefund = returnLines.reduce((s, l) => s + l.refundAmount, 0);

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale || returnLines.length === 0 || !reason.trim()) return;
    setSubmitting(true);
    try {
      await processSaleReturn(
        {
          sale: selectedSale,
          saleItems,
          returnLines,
          refundMethod,
          reason,
          registerId: activeRegister?.id,
        },
        user
      );
      setMsg({ type: 'success', text: `Return approved & processed for ${selectedSale.invoiceNumber}.` });
      setSelectedSale(null);
      setSaleItems([]);
      setReason('');
    } catch (err) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'Return failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearchInvoice} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#6E584B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={invoiceQuery}
            onChange={(e) => setInvoiceQuery(e.target.value)}
            placeholder="Search original invoice number (e.g., DM-261215-...)"
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold">
          Find Receipt
        </button>
      </form>

      {msg && (
        <div className={`rounded-lg px-4 py-3 text-xs font-medium border ${msg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {msg.text}
        </div>
      )}

      {selectedSale && (
        <form onSubmit={handleProcessReturn} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
            <div>
              <h3 className="font-display text-lg font-bold">Return Items · {selectedSale.invoiceNumber}</h3>
              <p className="text-[#6E584B]">Original Total: {formatPKR(selectedSale.grandTotal)} · Cashier: {selectedSale.cashierName}</p>
            </div>
            <button type="button" onClick={() => setSelectedSale(null)} className="text-[#6E584B] font-semibold">Close</button>
          </div>

          <div className="space-y-2">
            {saleItems.map((si) => {
              const remaining = Math.max(0, si.qty - si.returnedQty);
              const entry = returnEntries[si.id] || { qty: 0, condition: 'RESELLABLE' as const };
              return (
                <div key={si.id} className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-3">
                  <div>
                    <div className="font-semibold text-[#24140E]">{si.productName}</div>
                    <div className="text-[11px] text-[#6E584B]">Sold: {si.qty} · Returned: {si.returnedQty} · Available: {remaining}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={remaining}
                      value={entry.qty}
                      onChange={(e) =>
                        setReturnEntries({
                          ...returnEntries,
                          [si.id]: { ...entry, qty: Math.min(remaining, Math.max(0, Number(e.target.value) || 0)) },
                        })
                      }
                      className="w-20 font-mono-num bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    />
                    <select
                      value={entry.condition}
                      onChange={(e) =>
                        setReturnEntries({
                          ...returnEntries,
                          [si.id]: { ...entry, condition: e.target.value as 'RESELLABLE' | 'WASTAGE' },
                        })
                      }
                      className="bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      <option value="RESELLABLE">Restock (Sellable)</option>
                      <option value="WASTAGE">Damaged (Wastage)</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block font-semibold mb-1">Refund Method</label>
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as SinglePaymentMethod)} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                <option value="CASH">Cash Refund</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card Reversal</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Return Reason *</label>
              <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Quality issue, wrong order..." className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E6DDD0]">
            <div className="font-bold text-sm">Total Refund: <span className="font-mono-num text-red-700">{formatPKR(totalRefund)}</span></div>
            <button type="submit" disabled={submitting || returnLines.length === 0} className="px-5 py-2.5 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold disabled:opacity-50">
              {submitting ? 'Processing...' : 'Approve & Process Return'}
            </button>
          </div>
        </form>
      )}

      {/* Return Audit History */}
      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-sm">Sales Return &amp; Refund Audit Trail</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Return #</th>
                <th className="py-2 text-left font-semibold">Invoice #</th>
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-right font-semibold">Restocked</th>
                <th className="py-2 text-right font-semibold">Wastage</th>
                <th className="py-2 text-right font-semibold">Refund</th>
                <th className="py-2 text-left font-semibold pl-4">Reason</th>
              </tr>
            </thead>
            <tbody>
              {saleReturns.map((sr) => (
                <tr key={sr.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-mono-num font-bold">{sr.returnNumber}</td>
                  <td className="py-2.5 font-mono-num">{sr.invoiceNumber}</td>
                  <td className="py-2.5 font-mono-num text-[#6E584B]">{toDateObj(sr.createdAt).toLocaleDateString('en-PK')}</td>
                  <td className="py-2.5 text-right font-mono-num text-emerald-800">{sr.restockedQty}</td>
                  <td className="py-2.5 text-right font-mono-num text-red-700">{sr.wastageQty}</td>
                  <td className="py-2.5 text-right font-mono-num font-bold">{formatPKR(sr.totalRefund)}</td>
                  <td className="py-2.5 pl-4 text-[#6E584B]">{sr.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
