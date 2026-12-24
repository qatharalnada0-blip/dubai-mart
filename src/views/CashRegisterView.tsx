import React, { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { addCashMovementEntry, closeCashRegister, openCashRegister } from '@/src/services/posService';
import {
  formatPKR,
  toDateObj,
  toLocalDateString,
  type CashMovement,
  type CashRegister,
  type DailyClosing,
  type Expense,
  type Sale,
  type UserProfile,
} from '@/src/types/pos';

interface CashRegisterViewProps {
  user: UserProfile;
  activeRegister: CashRegister | null;
  cashMovements: CashMovement[];
  dailyClosings: DailyClosing[];
  sales: Sale[];
  expenses: Expense[];
}

export const CashRegisterView: React.FC<CashRegisterViewProps> = ({
  user,
  activeRegister,
  cashMovements,
  dailyClosings,
  sales,
  expenses,
}) => {
  const [openingCash, setOpeningCash] = useState<number>(5000);
  const [actualCash, setActualCash] = useState<number>(0);
  const [moveType, setMoveType] = useState<'CASH_IN' | 'PAYOUT' | 'ADJUSTMENT'>('CASH_IN');
  const [moveAmount, setMoveAmount] = useState<number>(0);
  const [moveDesc, setMoveDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const shiftStats = useMemo(() => {
    if (!activeRegister) return null;
    const regMoves = cashMovements.filter((m) => m.registerId === activeRegister.id);
    const regSales = sales.filter((s) => s.registerId === activeRegister.id);

    let cashSales = 0;
    let cardSales = 0;
    let otherSales = 0;
    regSales.forEach((s) => {
      if (s.payments && s.payments.length > 0) {
        s.payments.forEach((p) => {
          if (p.method === 'CASH') cashSales += p.amount;
          else if (p.method === 'CARD') cardSales += p.amount;
          else otherSales += p.amount;
        });
      } else {
        if (s.paymentMethod === 'CASH') cashSales += s.grandTotal;
        else if (s.paymentMethod === 'CARD') cardSales += s.grandTotal;
        else otherSales += s.grandTotal;
      }
    });

    // Net cash drawer sales from cashMovements (excludes change given)
    const netDrawerSales = regMoves.filter((m) => m.type === 'SALE').reduce((s, m) => s + m.amount, 0);
    const cashExpenses = regMoves.filter((m) => m.type === 'EXPENSE').reduce((s, m) => s + m.amount, 0);
    const cashIn = regMoves.filter((m) => m.type === 'CASH_IN').reduce((s, m) => s + m.amount, 0);
    const cashPaidOut = regMoves.filter((m) => m.type === 'PAYOUT').reduce((s, m) => s + m.amount, 0);
    const cashRefunds = regMoves.filter((m) => m.type === 'REFUND').reduce((s, m) => s + m.amount, 0);
    const adjustments = regMoves.filter((m) => m.type === 'ADJUSTMENT').reduce((s, m) => s + m.amount, 0);

    const expectedClosingCash = Number(
      (
        activeRegister.openingCash +
        netDrawerSales +
        cashIn +
        adjustments -
        cashExpenses -
        cashPaidOut -
        cashRefunds
      ).toFixed(2)
    );

    const todayStr = toLocalDateString();
    const dailySales = sales
      .filter((s) => toLocalDateString(toDateObj(s.createdAt || s.clientCreatedAt)) === todayStr)
      .reduce((sum, s) => sum + s.grandTotal, 0);
    const dailyExpenses = expenses
      .filter((e) => e.expenseDate === todayStr)
      .reduce((sum, e) => sum + e.amount, 0);

    return {
      regMoves,
      cashSales: netDrawerSales > 0 ? netDrawerSales : cashSales,
      cardSales,
      otherSales,
      cashExpenses,
      cashIn,
      cashPaidOut,
      cashRefunds,
      expectedClosingCash,
      totalOrders: regSales.length,
      dailySales,
      dailyExpenses,
    };
  }, [activeRegister, cashMovements, sales, expenses]);

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await openCashRegister(openingCash, user);
      setMsg('Cash register opened.');
    } finally {
      setBusy(false);
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegister || moveAmount === 0 || !moveDesc.trim()) return;
    setBusy(true);
    try {
      await addCashMovementEntry(activeRegister.id, moveType, moveAmount, moveDesc, user);
      setMoveAmount(0);
      setMoveDesc('');
      setMsg('Cash drawer entry saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegister || !shiftStats) return;
    setBusy(true);
    try {
      await closeCashRegister(
        {
          register: activeRegister,
          cashSales: shiftStats.cashSales,
          cardSales: shiftStats.cardSales,
          otherSales: shiftStats.otherSales,
          cashExpenses: shiftStats.cashExpenses,
          cashRefunds: shiftStats.cashRefunds,
          cashIn: shiftStats.cashIn,
          cashPaidOut: shiftStats.cashPaidOut,
          expectedClosingCash: shiftStats.expectedClosingCash,
          actualCashCounted: actualCash,
          totalOrders: shiftStats.totalOrders,
          dailySales: shiftStats.dailySales,
          dailyExpenses: shiftStats.dailyExpenses,
        },
        user
      );
      setMsg('Cash register closed and permanent daily closing report saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900">
          {msg}
        </div>
      )}

      {!activeRegister ? (
        <form onSubmit={handleOpen} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 max-w-md space-y-4">
          <h3 className="font-display text-xl font-bold">Open Daily Cash Register</h3>
          <p className="text-xs text-[#6E584B]">
            Record your opening float to begin tracking drawer sales, payouts, and end-of-day closing.
          </p>
          <div className="text-xs">
            <label className="block font-semibold mb-1">Opening Cash Balance (PKR)</label>
            <input
              type="number"
              min="0"
              required
              value={openingCash}
              onChange={(e) => setOpeningCash(Number(e.target.value))}
              className="w-full font-mono-num text-base font-bold bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2.5"
            />
          </div>
          <button type="submit" disabled={busy} className="w-full py-3 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-bold">
            {busy ? 'Opening...' : 'Open Cash Register'}
          </button>
        </form>
      ) : shiftStats ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold">Active Register Summary</h3>
                  <p className="text-xs text-[#6E584B]">Opened by {activeRegister.openedByName}</p>
                </div>
                <span className="text-xs font-semibold text-emerald-800">OPEN</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#6E584B]">Opening Cash</div>
                  <div className="font-mono-num font-bold text-sm mt-1">{formatPKR(activeRegister.openingCash)}</div>
                </div>
                <div className="bg-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#6E584B]">Cash Sales</div>
                  <div className="font-mono-num font-bold text-sm mt-1 text-emerald-800">{formatPKR(shiftStats.cashSales)}</div>
                </div>
                <div className="bg-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#6E584B]">Card &amp; Other Sales</div>
                  <div className="font-mono-num font-bold text-sm mt-1">{formatPKR(shiftStats.cardSales + shiftStats.otherSales)}</div>
                </div>
                <div className="bg-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#6E584B]">Cash In</div>
                  <div className="font-mono-num font-bold text-sm mt-1">{formatPKR(shiftStats.cashIn)}</div>
                </div>
                <div className="bg-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#6E584B]">Cash Payouts &amp; Exp</div>
                  <div className="font-mono-num font-bold text-sm mt-1 text-red-700">{formatPKR(shiftStats.cashExpenses + shiftStats.cashPaidOut)}</div>
                </div>
                <div className="bg-[#24140E] text-[#FAF6F0] rounded-lg p-3">
                  <div className="text-[#C6922C]">Expected Drawer Cash</div>
                  <div className="font-mono-num font-bold text-sm mt-1">{formatPKR(shiftStats.expectedClosingCash)}</div>
                </div>
              </div>
            </div>

            <form onSubmit={handleMovement} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3 text-xs">
              <h4 className="font-semibold text-sm">Record Cash Movement</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select value={moveType} onChange={(e) => setMoveType(e.target.value as 'CASH_IN' | 'PAYOUT' | 'ADJUSTMENT')} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="CASH_IN">Cash Received (In)</option>
                  <option value="PAYOUT">Cash Paid Out</option>
                  {user.role === 'ADMIN' && <option value="ADJUSTMENT">Cash Adjustment (+/-)</option>}
                </select>
                <input type="number" step="any" required placeholder="Amount PKR" value={moveAmount || ''} onChange={(e) => setMoveAmount(Number(e.target.value))} className="font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                <input required placeholder="Reason / description" value={moveDesc} onChange={(e) => setMoveDesc(e.target.value)} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] font-semibold">
                Record Cash Entry
              </button>
            </form>
          </div>

          <form onSubmit={handleClose} className="lg:col-span-5 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3">
              <Lock className="w-4 h-4 text-[#A87718]" />
              <h3 className="font-display text-lg font-bold">End-of-Day Closing</h3>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span>Total Orders</span><span className="font-mono-num font-bold">{shiftStats.totalOrders}</span></div>
              <div className="flex justify-between"><span>Cash Refunds</span><span className="font-mono-num">{formatPKR(shiftStats.cashRefunds)}</span></div>
              <div className="flex justify-between font-bold text-sm pt-2 border-t border-[#E6DDD0]">
                <span>Expected Closing Cash</span>
                <span className="font-mono-num">{formatPKR(shiftStats.expectedClosingCash)}</span>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Actual Cash Counted (PKR) *</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={actualCash}
                onChange={(e) => setActualCash(Number(e.target.value))}
                className="w-full font-mono-num text-base font-bold bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2.5"
              />
            </div>
            <div className="flex justify-between font-semibold">
              <span>Cash Difference</span>
              <span className={`font-mono-num ${actualCash - shiftStats.expectedClosingCash === 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                {formatPKR(actualCash - shiftStats.expectedClosingCash)}
              </span>
            </div>
            <button type="submit" disabled={busy} className="w-full py-3 rounded-lg bg-[#C6922C] text-[#24140E] text-xs font-bold">
              {busy ? 'Closing Register...' : 'Close Register & Save Permanent Report'}
            </button>
          </form>
        </div>
      ) : null}

      {/* Permanent Daily Closing History */}
      <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-sm text-[#24140E]">Permanent Daily Closing Reports (Locked)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Closed By</th>
                <th className="py-2 text-right font-semibold">Opening</th>
                <th className="py-2 text-right font-semibold">Cash Sales</th>
                <th className="py-2 text-right font-semibold">Expected</th>
                <th className="py-2 text-right font-semibold">Counted</th>
                <th className="py-2 text-right font-semibold">Diff</th>
              </tr>
            </thead>
            <tbody>
              {dailyClosings.map((dc) => (
                <tr key={dc.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-mono-num font-semibold">{dc.closingDate}</td>
                  <td className="py-2.5">{dc.closedByName}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(dc.openingCash)}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(dc.cashSales)}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(dc.expectedClosingCash)}</td>
                  <td className="py-2.5 text-right font-mono-num font-bold">{formatPKR(dc.actualCashCounted)}</td>
                  <td className={`py-2.5 text-right font-mono-num font-bold ${dc.cashDifference === 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                    {formatPKR(dc.cashDifference)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
