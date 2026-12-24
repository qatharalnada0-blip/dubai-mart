import React, { useMemo, useState } from 'react';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Plus, Search, Upload } from 'lucide-react';
import { storage } from '@/src/lib/firebase';
import { createCategory, saveProduct } from '@/src/services/posService';
import {
  formatPKR,
  toDateObj,
  type Category,
  type Product,
  type ProductUnit,
  type StockMovement,
  type UserProfile,
} from '@/src/types/pos';

interface FinishedInventoryViewProps {
  user: UserProfile;
  products: Product[];
  categories: Category[];
  stockMovements: StockMovement[];
}

export const FinishedInventoryView: React.FC<FinishedInventoryViewProps> = ({
  user,
  products,
  categories,
  stockMovements,
}) => {
  const [activeTab, setActiveTab] = useState<'products' | 'movements' | 'categories'>('products');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low' | 'out' | 'inactive'>('all');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    categoryId: '',
    imageUrl: '',
    purchaseCost: 0,
    sellingPrice: 0,
    currentStock: 0,
    minStock: 5,
    unit: 'piece' as ProductUnit,
    expiryDate: '',
    description: '',
    active: true,
    hasRecipe: false,
  });

  const openCreateModal = () => {
    setEditing(null);
    const defaultCat = categories[0];
    setForm({
      name: '',
      sku: `DM-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: '',
      categoryId: defaultCat?.id || '',
      imageUrl: '',
      purchaseCost: 0,
      sellingPrice: 0,
      currentStock: 0,
      minStock: 5,
      unit: 'piece',
      expiryDate: '',
      description: '',
      active: true,
      hasRecipe: false,
    });
    setShowModal(true);
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      categoryId: p.categoryId,
      imageUrl: p.imageUrl || '',
      purchaseCost: p.purchaseCost,
      sellingPrice: p.sellingPrice,
      currentStock: p.currentStock,
      minStock: p.minStock,
      unit: p.unit,
      expiryDate: p.expiryDate || '',
      description: p.description || '',
      active: p.active,
      hasRecipe: Boolean(p.hasRecipe),
    });
    setShowModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const storageRef = ref(storage, `products/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setForm((f) => ({ ...f, imageUrl: url }));
    } catch {
      setFeedback('Image upload failed. You can paste a direct image path or URL.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim() || !form.categoryId) return;
    const cat = categories.find((c) => c.id === form.categoryId);
    setSaving(true);
    try {
      await saveProduct(
        {
          ...form,
          categoryName: cat?.name || 'Bakery Items',
        },
        editing?.id || null,
        user
      );
      setShowModal(false);
      setFeedback(`Saved product "${form.name}".`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await createCategory(newCatName.trim(), categories.length + 1, user);
    setNewCatName('');
    setFeedback('Category created.');
  };

  const summary = useMemo(() => {
    const totalValuation = products.reduce(
      (s, p) => s + Number(p.currentStock || 0) * Number(p.purchaseCost || 0),
      0
    );
    const retailValuation = products.reduce(
      (s, p) => s + Number(p.currentStock || 0) * Number(p.sellingPrice || 0),
      0
    );
    const lowCount = products.filter((p) => p.active && p.currentStock > 0 && p.currentStock <= p.minStock).length;
    const outCount = products.filter((p) => p.active && p.currentStock <= 0).length;
    return { totalValuation, retailValuation, lowCount, outCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'available' && (!p.active || p.currentStock <= p.minStock)) return false;
      if (stockFilter === 'low' && (!p.active || p.currentStock <= 0 || p.currentStock > p.minStock)) return false;
      if (stockFilter === 'out' && (!p.active || p.currentStock > 0)) return false;
      if (stockFilter === 'inactive' && p.active) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, stockFilter, search]);

  const finishedMovements = useMemo(
    () => stockMovements.filter((m) => m.itemType === 'finished'),
    [stockMovements]
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Total Inventory Cost Value</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#24140E]">{formatPKR(summary.totalValuation)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Potential Retail Value</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-emerald-800">{formatPKR(summary.retailValuation)}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Low Stock Items</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-amber-800">{summary.lowCount}</div>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4">
          <div className="text-xs text-[#6E584B]">Out of Stock Items</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-red-700">{summary.outCount}</div>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">Dismiss</button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg">
          {(
            [
              { id: 'products', label: 'Finished Products' },
              { id: 'movements', label: 'Stock Movement History' },
              { id: 'categories', label: 'Categories' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === t.id ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B] hover:text-[#24140E]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C6922C] hover:bg-[#b58422] text-[#24140E] text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Add Finished Product
        </button>
      </div>

      {activeTab === 'products' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#6E584B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products, SKU, barcode..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'available', 'low', 'out', 'inactive'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStockFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                    stockFilter === f
                      ? 'bg-[#24140E] text-[#FAF6F0]'
                      : 'bg-[#FAF6F0] border border-[#E6DDD0] text-[#6E584B]'
                  }`}
                >
                  {f === 'low' ? 'Low Stock' : f === 'out' ? 'Out of Stock' : f}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                  <th className="py-2.5 text-left font-semibold">Product</th>
                  <th className="py-2.5 text-left font-semibold">SKU / Barcode</th>
                  <th className="py-2.5 text-left font-semibold">Category</th>
                  <th className="py-2.5 text-right font-semibold">Cost</th>
                  <th className="py-2.5 text-right font-semibold">Selling Price</th>
                  <th className="py-2.5 text-right font-semibold">Stock</th>
                  <th className="py-2.5 text-right font-semibold">Valuation</th>
                  <th className="py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const statusLabel = !p.active
                    ? 'Inactive'
                    : p.currentStock <= 0
                    ? 'Out of Stock'
                    : p.currentStock <= p.minStock
                    ? 'Low Stock'
                    : 'In Stock';
                  const statusClass = !p.active
                    ? 'text-[#6E584B]'
                    : p.currentStock <= 0
                    ? 'text-red-700 font-semibold'
                    : p.currentStock <= p.minStock
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-800';

                  return (
                    <tr key={p.id} className="border-b border-[#E6DDD0]/60 hover:bg-[#FAF6F0]/60">
                      <td className="py-2.5">
                        <div className="font-semibold text-[#24140E]">{p.name}</div>
                        <div className={`text-[11px] ${statusClass}`}>{statusLabel}{p.hasRecipe ? ' · Recipe Linked' : ''}</div>
                      </td>
                      <td className="py-2.5 font-mono-num text-[#6E584B]">
                        {p.sku}
                        {p.barcode ? <div className="text-[11px]">{p.barcode}</div> : null}
                      </td>
                      <td className="py-2.5 text-[#24140E]">{p.categoryName}</td>
                      <td className="py-2.5 text-right font-mono-num">{formatPKR(p.purchaseCost)}</td>
                      <td className="py-2.5 text-right font-mono-num font-semibold">{formatPKR(p.sellingPrice)}</td>
                      <td className="py-2.5 text-right font-mono-num">
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-2.5 text-right font-mono-num">
                        {formatPKR(p.currentStock * p.purchaseCost)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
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
      )}

      {activeTab === 'movements' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Product</th>
                <th className="py-2 text-left font-semibold">Type</th>
                <th className="py-2 text-right font-semibold">Qty Change</th>
                <th className="py-2 text-left font-semibold pl-4">Notes</th>
              </tr>
            </thead>
            <tbody>
              {finishedMovements.slice(0, 100).map((m) => (
                <tr key={m.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2 font-mono-num text-[#6E584B]">
                    {toDateObj(m.createdAt).toLocaleString('en-PK')}
                  </td>
                  <td className="py-2 font-semibold text-[#24140E]">{m.itemName}</td>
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

      {activeTab === 'categories' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-4 max-w-xl">
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New bakery category name..."
              className="flex-1 text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold"
            >
              Add Category
            </button>
          </form>
          <div className="divide-y divide-[#E6DDD0]">
            {categories.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#24140E]">{c.name}</span>
                <span className="text-[#6E584B]">Order #{c.sortOrder}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-2xl bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
              <h3 className="font-display text-xl font-bold">{editing ? 'Edit Product' : 'Add Finished Product'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-xs font-semibold text-[#6E584B]">
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Product Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category *</label>
                <select
                  required
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                >
                  <option value="">Select category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">SKU *</label>
                <input
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Barcode</label>
                <input
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  placeholder="Scan or enter barcode"
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Purchase / Unit Cost (PKR) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.purchaseCost}
                  onChange={(e) => setForm({ ...form, purchaseCost: Number(e.target.value) })}
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Selling Price (PKR) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.sellingPrice}
                  onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Current Stock *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.currentStock}
                  onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })}
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Minimum Stock Alert Level *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.minStock}
                  onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                  className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Unit of Measurement *</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                  className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                >
                  <option value="piece">Piece</option>
                  <option value="kg">Kilogram (kg)</option>
                  <option value="g">Gram (g)</option>
                  <option value="box">Box</option>
                  <option value="packet">Packet</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Expiry Date (Optional)</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Product Image URL or Upload</label>
                <div className="flex gap-2">
                  <input
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="https://... or upload file"
                    className="flex-1 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                  />
                  <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] cursor-pointer font-semibold">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingImg ? 'Uploading...' : 'Upload'}
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="prod-active"
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                <label htmlFor="prod-active" className="font-semibold">Product Active on POS</label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E6DDD0]">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-[#E6DDD0] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
