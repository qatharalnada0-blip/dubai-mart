import React, { useMemo, useState } from 'react';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Plus, Upload } from 'lucide-react';
import { storage } from '@/src/lib/firebase';
import { createExpense, saveSettingsSection } from '@/src/services/posService';
import {
  formatPKR,
  toLocalDateString,
  type AppSettings,
  type CashRegister,
  type Expense,
  type SinglePaymentMethod,
  type UserProfile,
} from '@/src/types/pos';

interface ExpensesViewProps {
  user: UserProfile;
  expenses: Expense[];
  settings: AppSettings;
  activeRegister: CashRegister | null;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  user,
  expenses,
  settings,
  activeRegister,
}) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('daily');
  const [catFilter, setCatFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: settings.financial.expenseCategories[0] || 'Other Expenses',
    amount: 0,
    expenseDate: toLocalDateString(),
    paymentMethod: 'CASH' as SinglePaymentMethod,
    description: '',
    receiptUrl: '',
  });

  const today = toLocalDateString();
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 6);
  const weekStart = toLocalDateString(weekAgoDate);
  const monthPrefix = today.slice(0, 7);

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (catFilter !== 'ALL' && e.category !== catFilter) return false;
      if (period === 'daily') return e.expenseDate === today;
      if (period === 'weekly') return e.expenseDate >= weekStart && e.expenseDate <= today;
      if (period === 'monthly') return e.expenseDate.startsWith(monthPrefix);
      return true;
    });
  }, [expenses, catFilter, period, today, weekStart, monthPrefix]);

  const totals = useMemo(() => {
    const daily = expenses.filter((e) => e.expenseDate === today).reduce((s, e) => s + e.amount, 0);
    const weekly = expenses.filter((e) => e.expenseDate >= weekStart && e.expenseDate <= today).reduce((s, e) => s + e.amount, 0);
    const monthly = expenses.filter((e) => e.expenseDate.startsWith(monthPrefix)).reduce((s, e) => s + e.amount, 0);
    return { daily, weekly, monthly };
  }, [expenses, today, weekStart, monthPrefix]);

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const r = ref(storage, `receipts/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`);
      await uploadBytes(r, file);
      const url = await getDownloadURL(r);
      setForm((f) => ({ ...f, receiptUrl: url }));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || form.amount <= 0) return;
    setSaving(true);
    try {
      await createExpense(
        {
          ...form,
          registerId: form.paymentMethod === 'CASH' ? activeRegister?.id : undefined,
        },
        user
      );
      setShowModal(false);
      setForm({
        title: '',
        category: settings.financial.expenseCategories[0] || 'Other Expenses',
        amount: 0,
        expenseDate: today,
        paymentMethod: 'CASH',
        description: '',
        receiptUrl: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed || settings.financial.expenseCategories.includes(trimmed)) return;
    await saveSettingsSection(
      'financial',
      {
        ...settings.financial,
        expenseCategories: [...settings.financial.expenseCategories, trimmed],
      },
      user
    );
    setNewCategoryName('');
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Today&apos;s Expenses</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#B91C1C]">{formatPKR(totals.daily)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Last 7 Days Expenses</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#24140E]">{formatPKR(totals.weekly)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">This Month Expenses</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#24140E]">{formatPKR(totals.monthly)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg">
            {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize ${
                  period === p ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="text-xs bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg px-3 py-2"
          >
            <option value="ALL">All Categories</option>
            {settings.financial.expenseCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C6922C] text-[#24140E] text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Record Expense
        </button>
      </div>

      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
              <th className="py-2 text-left font-semibold">Date</th>
              <th className="py-2 text-left font-semibold">Title</th>
              <th className="py-2 text-left font-semibold">Category</th>
              <th className="py-2 text-left font-semibold">Method</th>
              <th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((ex) => (
              <tr key={ex.id} className="border-b border-[#E6DDD0]/60">
                <td className="py-2.5 font-mono-num text-[#6E584B]">{ex.expenseDate}</td>
                <td className="py-2.5">
                  <div className="font-semibold text-[#24140E]">{ex.title}</div>
                  {ex.description && <div className="text-[11px] text-[#6E584B]">{ex.description}</div>}
                </td>
                <td className="py-2.5">{ex.category}</td>
                <td className="py-2.5 text-[#6E584B]">{ex.paymentMethod}</td>
                <td className="py-2.5 text-right font-mono-num font-bold text-red-700">{formatPKR(ex.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Custom Expense Category */}
      <form onSubmit={handleAddCustomCategory} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 flex flex-wrap items-center gap-2 max-w-lg">
        <input
          type="text"
          value={newCategoryName}
          onChange={(e) => setNewCategoryName(e.target.value)}
          placeholder="Add custom expense category..."
          className="flex-1 text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
        />
        <button type="submit" className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold">
          Add Category
        </button>
      </form>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="w-full max-w-lg bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-3 text-xs">
            <h3 className="font-display text-xl font-bold border-b border-[#E6DDD0] pb-2">Record Business Expense</h3>
            <div>
              <label className="block font-semibold mb-1">Expense Title *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Commercial Gas Cylinder" className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Category *</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  {settings.financial.expenseCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Amount (PKR) *</label>
                <input type="number" step="any" min="1" required value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Date *</label>
                <input type="date" required value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Method *</label>
                <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as SinglePaymentMethod })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="CASH">Cash (Drawer)</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Description</label>
              <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] cursor-pointer font-semibold">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading receipt...' : form.receiptUrl ? 'Receipt Attached' : 'Attach Receipt (Optional)'}
                <input type="file" accept="image/*,.pdf" onChange={handleUploadReceipt} className="hidden" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0]">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">Save Expense</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
