import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { saveRawMaterial } from '@/src/services/posService';
import {
  convertBaseToDisplay,
  convertRawToBase,
  formatPKR,
  getBaseUnitForRawUnit,
  toDateObj,
  type RawMaterial,
  type RawUnit,
  type StockMovement,
  type Supplier,
  type UserProfile,
} from '@/src/types/pos';

interface RawMaterialsViewProps {
  user: UserProfile;
  rawMaterials: RawMaterial[];
  suppliers: Supplier[];
  stockMovements: StockMovement[];
}

export const RawMaterialsView: React.FC<RawMaterialsViewProps> = ({
  user,
  rawMaterials,
  suppliers,
  stockMovements,
}) => {
  const [tab, setTab] = useState<'materials' | 'history'>('materials');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<RawMaterial | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    supplierId: '',
    purchaseQty: 1,
    purchaseUnit: 'kg' as RawUnit,
    purchasePrice: 0,
    stockInputQty: 0,
    stockInputUnit: 'kg' as RawUnit,
    minInputQty: 5,
    minInputUnit: 'kg' as RawUnit,
    expiryDate: '',
    active: true,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      sku: `RM-${Math.floor(100 + Math.random() * 900)}`,
      supplierId: suppliers[0]?.id || '',
      purchaseQty: 50,
      purchaseUnit: 'kg',
      purchasePrice: 0,
      stockInputQty: 0,
      stockInputUnit: 'kg',
      minInputQty: 5,
      minInputUnit: 'kg',
      expiryDate: '',
      active: true,
    });
    setShowModal(true);
  };

  const openEdit = (rm: RawMaterial) => {
    setEditing(rm);
    setForm({
      name: rm.name,
      sku: rm.sku,
      supplierId: rm.supplierId || '',
      purchaseQty: rm.purchaseQty || 1,
      purchaseUnit: rm.purchaseUnit,
      purchasePrice: rm.purchasePrice,
      stockInputQty: rm.currentStockBase,
      stockInputUnit: rm.baseUnit,
      minInputQty: rm.minStockBase,
      minInputUnit: rm.baseUnit,
      expiryDate: rm.expiryDate || '',
      active: rm.active,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const sup = suppliers.find((s) => s.id === form.supplierId);
      const currentStockBase = convertRawToBase(form.stockInputQty, form.stockInputUnit);
      const minStockBase = convertRawToBase(form.minInputQty, form.minInputUnit);
      await saveRawMaterial(
        {
          name: form.name,
          sku: form.sku,
          supplierId: sup?.id,
          supplierName: sup?.name,
          purchaseQty: form.purchaseQty,
          purchaseUnit: form.purchaseUnit,
          purchasePrice: form.purchasePrice,
          currentStockBase,
          minStockBase,
          expiryDate: form.expiryDate || undefined,
          active: form.active,
        },
        editing?.id || null,
        user
      );
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const totalValue = useMemo(
    () => rawMaterials.reduce((s, r) => s + r.currentStockBase * r.costPerBaseUnit, 0),
    [rawMaterials]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawMaterials.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q)
    );
  }, [rawMaterials, search]);

  const rawMovements = useMemo(
    () => stockMovements.filter((m) => m.itemType === 'raw'),
    [stockMovements]
  );

  const activeBaseUnit = getBaseUnitForRawUnit(form.purchaseUnit);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Raw Materials Stock Value</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#24140E]">{formatPKR(totalValue)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Tracked Ingredients</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#24140E]">{rawMaterials.length}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Low Stock Ingredients</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-amber-800">
            {rawMaterials.filter((r) => r.active && r.currentStockBase <= r.minStockBase).length}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('materials')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'materials' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'
            }`}
          >
            Raw Materials
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
              tab === 'history' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'
            }`}
          >
            Adjustment History
          </button>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C6922C] hover:bg-[#b58422] text-[#24140E] text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Add Raw Material
        </button>
      </div>

      {tab === 'materials' ? (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#6E584B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search flour, sugar, butter, chocolate..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                  <th className="py-2 text-left font-semibold">Material</th>
                  <th className="py-2 text-left font-semibold">SKU · Supplier</th>
                  <th className="py-2 text-right font-semibold">Purchase Rate</th>
                  <th className="py-2 text-right font-semibold">Cost / Base Unit</th>
                  <th className="py-2 text-right font-semibold">Current Stock</th>
                  <th className="py-2 text-right font-semibold">Min Stock</th>
                  <th className="py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const isLow = r.currentStockBase <= r.minStockBase;
                  return (
                    <tr key={r.id} className="border-b border-[#E6DDD0]/60">
                      <td className="py-2.5">
                        <div className="font-semibold text-[#24140E]">{r.name}</div>
                        {r.expiryDate && <div className="text-[11px] text-[#6E584B]">Exp: {r.expiryDate}</div>}
                      </td>
                      <td className="py-2.5 text-[#6E584B]">
                        <span className="font-mono-num">{r.sku}</span>
                        {r.supplierName ? ` · ${r.supplierName}` : ''}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        {formatPKR(r.purchasePrice)} / {r.purchaseQty || 1} {r.purchaseUnit}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        PKR {r.costPerBaseUnit.toFixed(2)} / {r.baseUnit}
                      </td>
                      <td className={`py-2.5 text-right font-mono-num font-bold ${isLow ? 'text-amber-700' : 'text-emerald-800'}`}>
                        {convertBaseToDisplay(r.currentStockBase, r.baseUnit)}
                      </td>
                      <td className="py-2.5 text-right font-mono-num text-[#6E584B]">
                        {convertBaseToDisplay(r.minStockBase, r.baseUnit)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="px-2.5 py-1 rounded border border-[#E6DDD0] hover:bg-[#FAF6F0] font-semibold"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Material</th>
                <th className="py-2 text-left font-semibold">Type</th>
                <th className="py-2 text-right font-semibold">Qty Change</th>
                <th className="py-2 text-left font-semibold pl-4">Notes</th>
              </tr>
            </thead>
            <tbody>
              {rawMovements.slice(0, 100).map((m) => (
                <tr key={m.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2 font-mono-num text-[#6E584B]">{toDateObj(m.createdAt).toLocaleString('en-PK')}</td>
                  <td className="py-2 font-semibold">{m.itemName}</td>
                  <td className="py-2 text-[#6E584B]">{m.movementType}</td>
                  <td className={`py-2 text-right font-mono-num font-bold ${m.quantityDelta >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} {m.unit}
                  </td>
                  <td className="py-2 pl-4 text-[#6E584B]">{m.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="w-full max-w-xl bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
              <h3 className="font-display text-xl font-bold">{editing ? 'Edit Raw Material' : 'Add Raw Material'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-xs font-semibold text-[#6E584B]">Cancel</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Material Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">SKU *</label>
                <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Supplier</label>
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  <option value="">None</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Expiry Date</label>
                <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Purchase Pack Qty &amp; Unit *</label>
                <div className="flex gap-1.5">
                  <input type="number" step="any" min="0.01" required value={form.purchaseQty} onChange={(e) => setForm({ ...form, purchaseQty: Number(e.target.value) })} className="w-24 font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2" />
                  <select
                    value={form.purchaseUnit}
                    onChange={(e) => {
                      const u = e.target.value as RawUnit;
                      const base = getBaseUnitForRawUnit(u);
                      setForm({ ...form, purchaseUnit: u, stockInputUnit: base, minInputUnit: base });
                    }}
                    className="flex-1 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2"
                  >
                    <option value="kg">Kilogram (kg)</option>
                    <option value="g">Gram (g)</option>
                    <option value="L">Liter (L)</option>
                    <option value="ml">Milliliter (ml)</option>
                    <option value="piece">Piece</option>
                    <option value="packet">Packet</option>
                    <option value="box">Box</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Purchase Price (PKR) *</label>
                <input type="number" step="any" min="0" required value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Current Stock (Base: {activeBaseUnit}) *</label>
                <div className="flex gap-1.5">
                  <input type="number" step="any" required value={form.stockInputQty} onChange={(e) => setForm({ ...form, stockInputQty: Number(e.target.value) })} className="flex-1 font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2" />
                  <select value={form.stockInputUnit} onChange={(e) => setForm({ ...form, stockInputUnit: e.target.value as RawUnit })} className="w-24 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2">
                    {activeBaseUnit === 'g' ? (
                      <>
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                      </>
                    ) : activeBaseUnit === 'ml' ? (
                      <>
                        <option value="L">L</option>
                        <option value="ml">ml</option>
                      </>
                    ) : (
                      <option value={activeBaseUnit}>{activeBaseUnit}</option>
                    )}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Min Stock Alert *</label>
                <div className="flex gap-1.5">
                  <input type="number" step="any" min="0" required value={form.minInputQty} onChange={(e) => setForm({ ...form, minInputQty: Number(e.target.value) })} className="flex-1 font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2" />
                  <select value={form.minInputUnit} onChange={(e) => setForm({ ...form, minInputUnit: e.target.value as RawUnit })} className="w-24 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-2">
                    {activeBaseUnit === 'g' ? (
                      <>
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                      </>
                    ) : activeBaseUnit === 'ml' ? (
                      <>
                        <option value="L">L</option>
                        <option value="ml">ml</option>
                      </>
                    ) : (
                      <option value={activeBaseUnit}>{activeBaseUnit}</option>
                    )}
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E6DDD0]">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0] text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold">{saving ? 'Saving...' : 'Save Material'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
