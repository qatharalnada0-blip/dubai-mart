import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { receiveCustomerPayment, saveCustomer } from '@/src/services/posService';
import {
  formatPKR,
  type CashRegister,
  type Customer,
  type Sale,
  type UserProfile,
} from '@/src/types/pos';

interface CustomersViewProps {
  user: UserProfile;
  customers: Customer[];
  sales: Sale[];
  activeRegister: CashRegister | null;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  user,
  customers,
  sales,
  activeRegister,
}) => {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({ name: '', phone: '', address: '', notes: '', active: true });

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', phone: '', address: '', notes: '', active: true });
    setShowModal(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({ name: c.name, phone: c.phone, address: c.address || '', notes: c.notes || '', active: c.active });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCustomer(form, editing?.id || null, user);
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payCustomer || payAmt <= 0) return;
    setSaving(true);
    try {
      await receiveCustomerPayment(payCustomer.id, payAmt, user, activeRegister?.id);
      setPayCustomer(null);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q));
  }, [customers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#6E584B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name or phone..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C6922C] text-[#24140E] text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
              <th className="py-2 text-left font-semibold">Customer</th>
              <th className="py-2 text-left font-semibold">Phone · Address</th>
              <th className="py-2 text-right font-semibold">Orders</th>
              <th className="py-2 text-right font-semibold">Total Purchases</th>
              <th className="py-2 text-right font-semibold">Outstanding Balance</th>
              <th className="py-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const count = sales.filter((s) => s.customerId === c.id).length;
              return (
                <tr key={c.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-semibold text-[#24140E]">{c.name}</td>
                  <td className="py-2.5 text-[#6E584B]">{c.phone}{c.address ? ` · ${c.address}` : ''}</td>
                  <td className="py-2.5 text-right font-mono-num">{count}</td>
                  <td className="py-2.5 text-right font-mono-num font-semibold">{formatPKR(c.totalPurchases)}</td>
                  <td className={`py-2.5 text-right font-mono-num font-bold ${c.outstandingBalance > 0 ? 'text-red-700' : 'text-emerald-800'}`}>
                    {formatPKR(c.outstandingBalance)}
                  </td>
                  <td className="py-2.5 text-right space-x-2">
                    <button type="button" onClick={() => openEdit(c)} className="px-2.5 py-1 rounded border border-[#E6DDD0]">Edit</button>
                    {c.outstandingBalance > 0 && user.role === 'ADMIN' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayCustomer(c);
                          setPayAmt(c.outstandingBalance);
                        }}
                        className="px-2.5 py-1 rounded bg-[#24140E] text-[#FAF6F0] font-semibold"
                      >
                        Receive Payment
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="w-full max-w-md bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3 text-xs">
            <h3 className="font-display text-lg font-bold">{editing ? 'Edit Customer' : 'Add Customer'}</h3>
            <input required placeholder="Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <input required placeholder="Phone Number *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <input placeholder="Address (optional)" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <textarea rows={2} placeholder="Customer notes..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Save Customer</button>
            </div>
          </form>
        </div>
      )}

      {payCustomer && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleReceivePayment} className="w-full max-w-sm bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3 text-xs">
            <h3 className="font-display text-lg font-bold">Receive Credit Payment</h3>
            <div className="text-[#6E584B]">Customer: <strong>{payCustomer.name}</strong> · Balance: <strong className="font-mono-num text-red-700">{formatPKR(payCustomer.outstandingBalance)}</strong></div>
            <input type="number" step="any" min="1" max={payCustomer.outstandingBalance} required value={payAmt} onChange={(e) => setPayAmt(Number(e.target.value))} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayCustomer(null)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Confirm Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
