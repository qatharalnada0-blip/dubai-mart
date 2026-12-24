import React, { useMemo, useState } from 'react';
import { ChefHat, Plus, Trash2 } from 'lucide-react';
import { recordProductionBatch, saveRecipe } from '@/src/services/posService';
import {
  compatibleRawUnits,
  convertBaseToDisplay,
  convertRawToBase,
  formatPKR,
  toLocalDateString,
  type Product,
  type ProductionBatch,
  type RawMaterial,
  type RawUnit,
  type Recipe,
  type RecipeIngredient,
  type UserProfile,
} from '@/src/types/pos';

interface RecipesProductionViewProps {
  user: UserProfile;
  products: Product[];
  rawMaterials: RawMaterial[];
  recipes: Recipe[];
  productionBatches: ProductionBatch[];
}

export const RecipesProductionView: React.FC<RecipesProductionViewProps> = ({
  user,
  products,
  rawMaterials,
  recipes,
  productionBatches,
}) => {
  const [tab, setTab] = useState<'recipes' | 'produce' | 'history'>('recipes');
  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [recipeForm, setRecipeForm] = useState<{
    productId: string;
    yieldQty: number;
    notes: string;
    ingredients: Array<{ materialId: string; qty: number; unit: RawUnit }>;
  }>({
    productId: '',
    yieldQty: 1,
    notes: '',
    ingredients: [],
  });

  const [prodForm, setProdForm] = useState({
    recipeId: '',
    producedQty: 1,
    wastageQty: 0,
    damagedQty: 0,
    productionDate: toLocalDateString(),
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const openNewRecipe = () => {
    setEditingRecipe(null);
    const firstProd = products[0];
    const firstMat = rawMaterials[0];
    setRecipeForm({
      productId: firstProd?.id || '',
      yieldQty: 1,
      notes: '',
      ingredients: firstMat
        ? [{ materialId: firstMat.id, qty: 100, unit: firstMat.baseUnit }]
        : [],
    });
    setShowRecipeModal(true);
  };

  const openEditRecipe = (r: Recipe) => {
    setEditingRecipe(r);
    setRecipeForm({
      productId: r.productId,
      yieldQty: r.yieldQty,
      notes: r.notes || '',
      ingredients: r.ingredients.map((i) => ({
        materialId: i.materialId,
        qty: i.qty,
        unit: i.unit,
      })),
    });
    setShowRecipeModal(true);
  };

  const computedRecipeDetails = useMemo(() => {
    const lines: RecipeIngredient[] = [];
    let totalCost = 0;
    for (const row of recipeForm.ingredients) {
      const mat = rawMaterials.find((m) => m.id === row.materialId);
      if (!mat) continue;
      const baseQty = convertRawToBase(row.qty, row.unit);
      const cost = Number((baseQty * mat.costPerBaseUnit).toFixed(2));
      totalCost += cost;
      lines.push({
        materialId: mat.id,
        materialName: mat.name,
        qty: row.qty,
        unit: row.unit,
        baseQty,
        cost,
      });
    }
    const yieldQty = Math.max(0.01, recipeForm.yieldQty);
    return {
      lines,
      totalBatchCost: Number(totalCost.toFixed(2)),
      costPerUnit: Number((totalCost / yieldQty).toFixed(2)),
    };
  }, [recipeForm.ingredients, recipeForm.yieldQty, rawMaterials]);

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === recipeForm.productId);
    if (!prod || computedRecipeDetails.lines.length === 0) return;
    setSubmitting(true);
    try {
      await saveRecipe(
        {
          productId: prod.id,
          productName: prod.name,
          yieldQty: recipeForm.yieldQty,
          yieldUnit: prod.unit,
          ingredients: computedRecipeDetails.lines,
          totalBatchCost: computedRecipeDetails.totalBatchCost,
          costPerUnit: computedRecipeDetails.costPerUnit,
          notes: recipeForm.notes,
        },
        editingRecipe?.id || null,
        user
      );
      setShowRecipeModal(false);
      setMessage({ type: 'success', text: `Saved recipe for ${prod.name}.` });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === prodForm.recipeId) || recipes[0] || null,
    [recipes, prodForm.recipeId]
  );

  const productionPreview = useMemo(() => {
    if (!selectedRecipe) return null;
    const multiplier = prodForm.producedQty / Math.max(0.01, selectedRecipe.yieldQty);
    const requirements = selectedRecipe.ingredients.map((ing) => {
      const mat = rawMaterials.find((m) => m.id === ing.materialId);
      const requiredBase = Number((ing.baseQty * multiplier).toFixed(2));
      const availableBase = mat ? mat.currentStockBase : 0;
      return {
        ...ing,
        requiredBase,
        availableBase,
        baseUnit: mat?.baseUnit || ing.unit,
        sufficient: availableBase >= requiredBase,
        estCost: Number((requiredBase * (mat?.costPerBaseUnit || 0)).toFixed(2)),
      };
    });
    const sellable = Math.max(0, prodForm.producedQty - prodForm.wastageQty - prodForm.damagedQty);
    const totalCost = requirements.reduce((s, r) => s + r.estCost, 0);
    return {
      requirements,
      sellable,
      totalCost,
      costPerUnit: sellable > 0 ? totalCost / sellable : 0,
      allSufficient: requirements.every((r) => r.sufficient),
    };
  }, [selectedRecipe, prodForm, rawMaterials]);

  const handleProduceBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecipe) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const batch = await recordProductionBatch(
        {
          recipe: selectedRecipe,
          producedQty: prodForm.producedQty,
          wastageQty: prodForm.wastageQty,
          damagedQty: prodForm.damagedQty,
          productionDate: prodForm.productionDate,
          notes: prodForm.notes,
        },
        user
      );
      setMessage({
        type: 'success',
        text: `Batch ${batch.batchNumber} completed: +${batch.sellableQty} ${selectedRecipe.yieldUnit} added to finished inventory; raw materials deducted.`,
      });
      setProdForm((f) => ({ ...f, wastageQty: 0, damagedQty: 0, notes: '' }));
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to complete production batch.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded-lg">
          <button type="button" onClick={() => setTab('recipes')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'recipes' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Recipes ({recipes.length})
          </button>
          <button type="button" onClick={() => setTab('produce')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'produce' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Record Production Batch
          </button>
          <button type="button" onClick={() => setTab('history')} className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'history' ? 'bg-[#24140E] text-[#FAF6F0]' : 'text-[#6E584B]'}`}>
            Production History ({productionBatches.length})
          </button>
        </div>

        <button
          type="button"
          onClick={openNewRecipe}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C6922C] hover:bg-[#b58422] text-[#24140E] text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Create Recipe
        </button>
      </div>

      {message && (
        <div className={`rounded-lg px-4 py-3 text-xs font-medium border ${message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {message.text}
        </div>
      )}

      {tab === 'recipes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recipes.length === 0 ? (
            <div className="md:col-span-2 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-10 text-center text-xs text-[#6E584B]">
              No recipes created yet. Create a recipe to link finished bakery products to raw materials.
            </div>
          ) : (
            recipes.map((r) => (
              <div key={r.id} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-base text-[#24140E]">{r.productName}</div>
                    <div className="text-xs text-[#6E584B]">
                      Yield: {r.yieldQty} {r.yieldUnit} · Cost/unit: <strong className="font-mono-num text-[#24140E]">{formatPKR(r.costPerUnit)}</strong>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProdForm((f) => ({ ...f, recipeId: r.id, producedQty: r.yieldQty }));
                        setTab('produce');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold"
                    >
                      Produce
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRecipe(r)}
                      className="px-3 py-1.5 rounded-lg border border-[#E6DDD0] text-xs font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                </div>
                <div className="border-t border-[#E6DDD0] pt-2.5 space-y-1 text-xs">
                  {r.ingredients.map((ing, i) => (
                    <div key={i} className="flex justify-between text-[#6E584B]">
                      <span>{ing.materialName}</span>
                      <span className="font-mono-num">{ing.qty} {ing.unit} ({formatPKR(ing.cost)})</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 border-t border-[#E6DDD0]/60 font-semibold text-[#24140E]">
                    <span>Estimated Batch Cost</span>
                    <span className="font-mono-num">{formatPKR(r.totalBatchCost)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'produce' && (
        <form onSubmit={handleProduceBatch} className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="flex items-center gap-2 border-b border-[#E6DDD0] pb-3">
            <ChefHat className="w-5 h-5 text-[#A87718]" />
            <h3 className="font-display text-xl font-bold">Record Bakery Production Batch</h3>
          </div>

          {recipes.length === 0 ? (
            <p className="text-xs text-[#6E584B]">Create a recipe first before recording production.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Select Recipe *</label>
                  <select
                    value={selectedRecipe?.id || ''}
                    onChange={(e) => setProdForm({ ...prodForm, recipeId: e.target.value })}
                    className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2.5 font-semibold"
                  >
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.productName} (Base Yield: {r.yieldQty} {r.yieldUnit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Produced Quantity ({selectedRecipe?.yieldUnit}) *</label>
                  <input type="number" step="any" min="0.1" required value={prodForm.producedQty} onChange={(e) => setProdForm({ ...prodForm, producedQty: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Production Date *</label>
                  <input type="date" required value={prodForm.productionDate} onChange={(e) => setProdForm({ ...prodForm, productionDate: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Wastage Quantity</label>
                  <input type="number" step="any" min="0" value={prodForm.wastageQty} onChange={(e) => setProdForm({ ...prodForm, wastageQty: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Damaged Quantity</label>
                  <input type="number" step="any" min="0" value={prodForm.damagedQty} onChange={(e) => setProdForm({ ...prodForm, damagedQty: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Batch Notes</label>
                  <input value={prodForm.notes} onChange={(e) => setProdForm({ ...prodForm, notes: e.target.value })} placeholder="Morning oven batch..." className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
                </div>
              </div>

              {productionPreview && (
                <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl p-4 space-y-3 text-xs">
                  <div className="font-semibold text-[#24140E]">Raw Material Consumption Preview</div>
                  {productionPreview.requirements.map((req, idx) => (
                    <div key={idx} className="flex items-center justify-between">
                      <span>{req.materialName}</span>
                      <span className={`font-mono-num ${req.sufficient ? 'text-emerald-800' : 'text-red-700 font-bold'}`}>
                        Need {convertBaseToDisplay(req.requiredBase, req.baseUnit as RawMaterial['baseUnit'])} · Avail {convertBaseToDisplay(req.availableBase, req.baseUnit as RawMaterial['baseUnit'])}
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-[#E6DDD0] pt-2.5 flex flex-wrap justify-between gap-2 font-semibold">
                    <span>Net Sellable Added: <span className="font-mono-num text-emerald-800">+{productionPreview.sellable} {selectedRecipe?.yieldUnit}</span></span>
                    <span>Total Batch Cost: <span className="font-mono-num">{formatPKR(productionPreview.totalCost)}</span> ({formatPKR(productionPreview.costPerUnit)}/unit)</span>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !productionPreview?.allSufficient}
                className="px-6 py-3 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-bold hover:bg-[#382017] disabled:opacity-50"
              >
                {submitting ? 'Recording Production...' : 'Complete Batch & Update Stock'}
              </button>
            </>
          )}
        </form>
      )}

      {tab === 'history' && (
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6E584B]">
                <th className="py-2 text-left font-semibold">Batch #</th>
                <th className="py-2 text-left font-semibold">Date</th>
                <th className="py-2 text-left font-semibold">Product</th>
                <th className="py-2 text-right font-semibold">Produced</th>
                <th className="py-2 text-right font-semibold">Waste/Dmg</th>
                <th className="py-2 text-right font-semibold">Sellable</th>
                <th className="py-2 text-right font-semibold">Total Cost</th>
                <th className="py-2 text-right font-semibold">Unit Cost</th>
              </tr>
            </thead>
            <tbody>
              {productionBatches.map((b) => (
                <tr key={b.id} className="border-b border-[#E6DDD0]/60">
                  <td className="py-2.5 font-mono-num font-bold">{b.batchNumber}</td>
                  <td className="py-2.5 font-mono-num text-[#6E584B]">{b.productionDate}</td>
                  <td className="py-2.5 font-semibold text-[#24140E]">{b.productName}</td>
                  <td className="py-2.5 text-right font-mono-num">{b.producedQty}</td>
                  <td className="py-2.5 text-right font-mono-num text-red-700">{b.wastageQty + b.damagedQty}</td>
                  <td className="py-2.5 text-right font-mono-num font-semibold text-emerald-800">{b.sellableQty}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(b.totalCost)}</td>
                  <td className="py-2.5 text-right font-mono-num">{formatPKR(b.costPerUnit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showRecipeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveRecipe} className="w-full max-w-2xl bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
              <h3 className="font-display text-xl font-bold">{editingRecipe ? 'Edit Recipe' : 'Create Bakery Recipe'}</h3>
              <button type="button" onClick={() => setShowRecipeModal(false)} className="text-xs font-semibold text-[#6E584B]">Cancel</button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Finished Product *</label>
                <select required value={recipeForm.productId} onChange={(e) => setRecipeForm({ ...recipeForm, productId: e.target.value })} className="w-full bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2">
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Batch Yield Quantity *</label>
                <input type="number" step="any" min="0.1" required value={recipeForm.yieldQty} onChange={(e) => setRecipeForm({ ...recipeForm, yieldQty: Number(e.target.value) })} className="w-full font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-3 py-2" />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Raw Material Ingredients</span>
                <button
                  type="button"
                  onClick={() => {
                    const first = rawMaterials[0];
                    if (!first) return;
                    setRecipeForm((f) => ({
                      ...f,
                      ingredients: [...f.ingredients, { materialId: first.id, qty: 100, unit: first.baseUnit }],
                    }));
                  }}
                  className="text-xs font-semibold text-[#A87718] hover:underline"
                >
                  + Add Ingredient
                </button>
              </div>

              {recipeForm.ingredients.map((row, idx) => {
                const mat = rawMaterials.find((m) => m.id === row.materialId);
                const allowedUnits = mat ? compatibleRawUnits(mat.baseUnit) : ['g', 'kg'];
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-2 bg-[#FAF6F0] p-2 rounded-lg border border-[#E6DDD0]">
                    <select
                      value={row.materialId}
                      onChange={(e) => {
                        const newMat = rawMaterials.find((m) => m.id === e.target.value);
                        const next = [...recipeForm.ingredients];
                        next[idx] = {
                          materialId: e.target.value,
                          qty: row.qty,
                          unit: newMat ? newMat.baseUnit : row.unit,
                        };
                        setRecipeForm({ ...recipeForm, ingredients: next });
                      }}
                      className="flex-1 min-w-[160px] bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      {rawMaterials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={row.qty}
                      onChange={(e) => {
                        const next = [...recipeForm.ingredients];
                        next[idx] = { ...row, qty: Number(e.target.value) || 0 };
                        setRecipeForm({ ...recipeForm, ingredients: next });
                      }}
                      className="w-20 font-mono-num bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    />
                    <select
                      value={row.unit}
                      onChange={(e) => {
                        const next = [...recipeForm.ingredients];
                        next[idx] = { ...row, unit: e.target.value as RawUnit };
                        setRecipeForm({ ...recipeForm, ingredients: next });
                      }}
                      className="w-20 bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      {allowedUnits.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => setRecipeForm({ ...recipeForm, ingredients: recipeForm.ingredients.filter((_, i) => i !== idx) })}
                      className="p-1.5 text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-3 flex justify-between text-xs font-semibold">
              <span>Estimated Batch Cost: <span className="font-mono-num">{formatPKR(computedRecipeDetails.totalBatchCost)}</span></span>
              <span>Cost per Unit: <span className="font-mono-num text-[#A87718]">{formatPKR(computedRecipeDetails.costPerUnit)}</span></span>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E6DDD0]">
              <button type="button" onClick={() => setShowRecipeModal(false)} className="px-4 py-2 rounded-lg border border-[#E6DDD0] text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold">
                {submitting ? 'Saving...' : 'Save Recipe'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
