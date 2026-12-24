import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createPurchaseInvoice, paySupplierInvoice, saveSupplier } from '@/src/services/posService';
import {
  compatibleRawUnits,
  formatPKR,
  toLocalDateString,
  type CashRegister,
  type Product,
  type Purchase,
  type PurchaseItemLine,
  type PurchasePayment,
  type RawMaterial,
  type SinglePaymentMethod,
  type Supplier,
  type UserProfile,
} from '@/src/types/pos';

interface PurchasesSuppliersViewProps {
  user: UserProfile;
  suppliers: Supplier[];
  purchases: Purchase[];
  purchasePayments: PurchasePayment[];
  rawMaterials: RawMaterial[];
  products: Product[];
  activeRegister: CashRegister | null;
}

export const PurchasesSuppliersView: React.FC<PurchasesSuppliersViewProps> = ({
  user,
  suppliers,
  purchases,
  purchasePayments,
  rawMaterials,
  products,
  activeRegister,
}) => {
  const [tab, setTab] = useState<'purchases' | 'suppliers' | 'payments'>('purchases');
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [payModalPurchase, setPayModalPurchase] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<SinglePaymentMethod>('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [supForm, setSupForm] = useState({ name: '', phone: '', email: '', address: '', notes: '', active: true });
  const [purForm, setPurForm] = useState<{
    supplierId: string;
    purchaseDate: string;
    paidAmount: number;
    paymentMethod: SinglePaymentMethod;
    notes: string;
    lines: PurchaseItemLine[];
  }>({
    supplierId: '',
    purchaseDate: toLocalDateString(),
    paidAmount: 0,
    paymentMethod: 'CASH',
    notes: '',
    lines: [],
  });

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await saveSupplier(supForm, null, user);
      setShowSupplierModal(false);
      setSupForm({ name: '', phone: '', email: '', address: '', notes: '', active: true });
      setMsg('Supplier added.');
    } finally {
      setSubmitting(false);
    }
  };

  const openNewPurchase = () => {
    const firstSup = suppliers[0];
    const firstRaw = rawMaterials[0];
    setPurForm({
      supplierId: firstSup?.id || '',
      purchaseDate: toLocalDateString(),
      paidAmount: 0,
      paymentMethod: 'CASH',
      notes: '',
      lines: firstRaw
        ? [
            {
              itemType: 'raw',
              itemId: firstRaw.id,
              itemName: firstRaw.name,
              qty: 10,
              unit: firstRaw.purchaseUnit,
              unitPrice: firstRaw.purchasePrice / Math.max(1, firstRaw.purchaseQty || 1),
              lineTotal: Number(((firstRaw.purchasePrice / Math.max(1, firstRaw.purchaseQty || 1)) * 10).toFixed(2)),
            },
          ]
        : [],
    });
    setShowPurchaseModal(true);
  };

  const totalPurchaseAmount = purForm.lines.reduce((s, l) => s + l.lineTotal, 0);

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === purForm.supplierId);
    if (!sup || purForm.lines.length === 0) return;
    setSubmitting(true);
    try {
      await createPurchaseInvoice(
        {
          supplierId: sup.id,
          supplierName: sup.name,
          items: purForm.lines,
          paidAmount: purForm.paidAmount,
          paymentMethod: purForm.paymentMethod,
          purchaseDate: purForm.purchaseDate,
          notes: purForm.notes,
          registerId: activeRegister?.id,
        },
        user
      );
      setShowPurchaseModal(false);
      setMsg('Purchase recorded and inventory updated automatically.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalPurchase || payAmount <= 0) return;
    setSubmitting(true);
    try {
      await paySupplierInvoice(
        {
          purchaseId: payModalPurchase.id,
          supplierId: payModalPurchase.supplierId,
          supplierName: payModalPurchase.supplierName,
          amount: payAmount,
          paymentMethod: payMethod,
          paymentDate: toLocalDateString(),
          registerId: activeRegister?.id,
        },
        user
      );
      setPayModalPurchase(null);
      setMsg('Supplier payment recorded.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg">
          <button type="button" onClick={() => setTab('purchases')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'purchases' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Purchase Invoices ({purchases.length})
          </button>
          <button type="button" onClick={() => setTab('suppliers')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'suppliers' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Suppliers ({suppliers.length})
          </button>
          <button type="button" onClick={() => setTab('payments')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'payments' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Payment History ({purchasePayments.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowSupplierModal(true)} className="px-3.5 py-2 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] text-xs font-semibold">
            + Add Supplier
          </button>
          <button type="button" onClick={openNewPurchase} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6922C] text-[#24140E] text-xs font-bold">
            <Plus className="w-4 h-4" />
            New Purchase Invoice
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline">Dismiss</button>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Invoice #</th>
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Supplier</th>
                <th className="py-2 text-right font-semibold">Total</th>
                <th className="py-2 text-right font-semibold">Paid</th>
                <th className="py-2 text-right font-semibold">Balance</th>
                <th className="py-2 text-right font-semibold">Status</th>
                <th className="py-2 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-mono-num font-bold">{p.invoiceNumber}</td>
                  <td className="py-2.5 font-mono-num text-[#6E584B]">{p.purchaseDate}</td>
                  <td className="py-2.5 font-semibold">{p.supplierName}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(p.totalAmount)}</td>
                  <td className="py-2.5 text-right font-mono-num text-emerald-800">{formatPKR(p.paidAmount)}</td>
                  <td className="py-2.5 text-right font-mono-num text-red-700 font-semibold">{formatPKR(p.remainingBalance)}</td>
                  <td className="py-2.5 text-right">{p.paymentStatus}</td>
                  <td className="py-2.5 text-right">
                    {p.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayModalPurchase(p);
                          setPayAmount(p.remainingBalance);
                        }}
                        className="px-2.5 py-1 rounded bg-[#24140E] text-[#FAF6F0] font-semibold"
                      >
                        Pay
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Supplier</th>
                <th className="py-2 text-left font-semibold">Contact</th>
                <th className="py-2 text-right font-semibold">Total Purchases</th>
                <th className="py-2 text-right font-semibold">Total Paid</th>
                <th className="py-2 text-right font-semibold">Payable Balance</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-semibold">{s.name}</td>
                  <td className="py-2.5 text-[#6E584B]">{s.phone}{s.address ? ` · ${s.address}` : ''}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(s.totalPurchases)}</td>
                  <td className="py-2.5 text-right font-mono-num text-emerald-800">{formatPKR(s.totalPaid)}</td>
                  <td className="py-2.5 text-right font-mono-num font-bold text-red-700">{formatPKR(s.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Supplier</th>
                <th className="py-2 text-left font-semibold">Method</th>
                <th className="py-2 text-right font-semibold">Amount Paid</th>
                <th className="py-2 text-left font-semibold pl-4">Notes</th>
              </tr>
            </thead>
            <tbody>
              {purchasePayments.map((pp) => (
                <tr key={pp.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2 font-mono-num text-[#6E584B]">{pp.paymentDate}</td>
                  <td className="py-2 font-semibold">{pp.supplierName}</td>
                  <td className="py-2">{pp.paymentMethod}</td>
                  <td className="py-2 text-right font-mono-num font-bold text-emerald-800">{formatPKR(pp.amount)}</td>
                  <td className="py-2 pl-4 text-[#6E584B]">{pp.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showSupplierModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveSupplier} className="w-full max-w-md bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3 text-xs">
            <h3 className="font-display text-lg font-bold">Add Supplier</h3>
            <input required placeholder="Supplier Name *" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <input required placeholder="Phone Number *" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <input placeholder="Email (optional)" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <input placeholder="Address (optional)" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSupplierModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Save Supplier</button>
            </div>
          </form>
        </div>
      )}

      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleCreatePurchase} className="w-full max-w-3xl bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4 my-8 text-xs">
            <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
              <h3 className="font-display text-xl font-bold">Create Purchase Invoice</h3>
              <button type="button" onClick={() => setShowPurchaseModal(false)} className="font-semibold text-[#6E584B]">Cancel</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Supplier *</label>
                <select required value={purForm.supplierId} onChange={(e) => setPurForm({ ...purForm, supplierId: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Purchase Date *</label>
                <input type="date" required value={purForm.purchaseDate} onChange={(e) => setPurForm({ ...purForm, purchaseDate: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Purchased Items</span>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const rm = rawMaterials[0];
                      if (!rm) return;
                      setPurForm((f) => ({
                        ...f,
                        lines: [...f.lines, { itemType: 'raw', itemId: rm.id, itemName: rm.name, qty: 1, unit: rm.purchaseUnit, unitPrice: 0, lineTotal: 0 }],
                      }));
                    }}
                    className="font-semibold text-[#A87718] hover:underline"
                  >
                    + Add Raw Material
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const prod = products[0];
                      if (!prod) return;
                      setPurForm((f) => ({
                        ...f,
                        lines: [...f.lines, { itemType: 'finished', itemId: prod.id, itemName: prod.name, qty: 1, unit: prod.unit, unitPrice: prod.purchaseCost, lineTotal: prod.purchaseCost }],
                      }));
                    }}
                    className="font-semibold text-[#24140E] hover:underline"
                  >
                    + Add Finished Product
                  </button>
                </div>
              </div>

              {purForm.lines.map((line, idx) => {
                const rm = line.itemType === 'raw' ? rawMaterials.find((r) => r.id === line.itemId) : null;
                const prod = line.itemType === 'finished' ? products.find((p) => p.id === line.itemId) : null;
                const units = rm ? compatibleRawUnits(rm.baseUnit) : [prod?.unit || 'piece'];
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-2 bg-[#FAF6F0] p-2 rounded-lg border border-[#E6DDD0]">
                    <span className="font-semibold uppercase text-[10px] w-14">{line.itemType}</span>
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const next = [...purForm.lines];
                        if (line.itemType === 'raw') {
                          const target = rawMaterials.find((r) => r.id === e.target.value);
                          next[idx] = { ...line, itemId: e.target.value, itemName: target?.name || '', unit: target?.purchaseUnit || 'kg' };
                        } else {
                          const target = products.find((p) => p.id === e.target.value);
                          next[idx] = { ...line, itemId: e.target.value, itemName: target?.name || '', unit: target?.unit || 'piece' };
                        }
                        setPurForm({ ...purForm, lines: next });
                      }}
                      className="flex-1 min-w-[150px] bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      {(line.itemType === 'raw' ? rawMaterials : products).map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={line.qty}
                      onChange={(e) => {
                        const qty = Number(e.target.value) || 0;
                        const next = [...purForm.lines];
                        next[idx] = { ...line, qty, lineTotal: Number((qty * line.unitPrice).toFixed(2)) };
                        setPurForm({ ...purForm, lines: next });
                      }}
                      className="w-20 font-mono-num bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    />
                    <select
                      value={line.unit}
                      onChange={(e) => {
                        const next = [...purForm.lines];
                        next[idx] = { ...line, unit: e.target.value };
                        setPurForm({ ...purForm, lines: next });
                      }}
                      className="w-20 bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      {units.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="Unit Price"
                      value={line.unitPrice}
                      onChange={(e) => {
                        const unitPrice = Number(e.target.value) || 0;
                        const next = [...purForm.lines];
                        next[idx] = { ...line, unitPrice, lineTotal: Number((line.qty * unitPrice).toFixed(2)) };
                        setPurForm({ ...purForm, lines: next });
                      }}
                      className="w-24 font-mono-num bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    />
                    <span className="w-24 text-right font-mono-num font-bold">{formatPKR(line.lineTotal)}</span>
                    <button type="button" onClick={() => setPurForm({ ...purForm, lines: purForm.lines.filter((_, i) => i !== idx) })} className="text-red-700 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E6DDD0]">
              <div>
                <label className="block font-semibold mb-1">Total Invoice</label>
                <div className="font-mono-num text-base font-bold py-1.5">{formatPKR(totalPurchaseAmount)}</div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Paid Amount (PKR)</label>
                <input type="number" step="any" min="0" max={totalPurchaseAmount} value={purForm.paidAmount} onChange={(e) => setPurForm({ ...purForm, paidAmount: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Method</label>
                <select value={purForm.paymentMethod} onChange={(e) => setPurForm({ ...purForm, paymentMethod: e.target.value as SinglePaymentMethod })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E6DDD0]">
              <button type="button" onClick={() => setShowPurchaseModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Confirm Purchase &amp; Update Stock</button>
            </div>
          </form>
        </div>
      )}

      {payModalPurchase && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} className="w-full max-w-sm bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3 text-xs">
            <h3 className="font-display text-lg font-bold">Pay {payModalPurchase.supplierName}</h3>
            <div className="text-[#6E584B]">Invoice {payModalPurchase.invoiceNumber} · Remaining: <strong className="font-mono-num text-red-700">{formatPKR(payModalPurchase.remainingBalance)}</strong></div>
            <input type="number" step="any" min="1" max={payModalPurchase.remainingBalance} required value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as SinglePaymentMethod)} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="OTHER">Other</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayModalPurchase(null)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Record Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
