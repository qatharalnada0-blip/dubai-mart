import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Minus,
  Package,
  PauseCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  deleteHeldOrderOffline,
  saveHeldOrderOffline,
  type CartLineItem,
  type HeldOrder,
} from '@/src/lib/offlineDb';
import { completeSale, fetchSaleItemsForSale } from '@/src/services/posService';
import { buildCartReceiptItems, type ReceiptData } from '@/src/components/ThermalReceipt';
import {
  formatPKR,
  generateSafeId,
  toDateObj,
  type AppSettings,
  type CashRegister,
  type Category,
  type Customer,
  type PaymentMethod,
  type PaymentSplit,
  type Product,
  type Sale,
  type SinglePaymentMethod,
  type UserProfile,
} from '@/src/types/pos';

interface POSViewProps {
  user: UserProfile;
  products: Product[];
  categories: Category[];
  customers: Customer[];
  recentSales: Sale[];
  heldOrders: HeldOrder[];
  activeRegister: CashRegister | null;
  settings: AppSettings;
  isOnline: boolean;
  onRefreshHeldOrders: () => Promise<void>;
  onRefreshPendingQueue: () => Promise<void>;
  onPrintReceipt: (receipt: ReceiptData) => void;
  onNavigateRegister: () => void;
}

export const POSView: React.FC<POSViewProps> = ({
  user,
  products,
  categories,
  customers,
  recentSales,
  heldOrders,
  activeRegister,
  settings,
  isOnline,
  onRefreshHeldOrders,
  onRefreshPendingQueue,
  onPrintReceipt,
  onNavigateRegister,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [orderDiscount, setOrderDiscount] = useState<number>(0);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(settings.pos.defaultPaymentMethod || 'CASH');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [splitPayments, setSplitPayments] = useState<PaymentSplit[]>([
    { method: 'CASH', amount: 0 },
    { method: 'CARD', amount: 0 },
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [checkoutMessage, setCheckoutMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showHeldDrawer, setShowHeldDrawer] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [paperSize, setPaperSize] = useState<'58mm' | '80mm'>(settings.pos.paperSize || '80mm');

  const activeProducts = useMemo(
    () => products.filter((p) => p.active),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'ALL' && p.categoryName !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [activeProducts, selectedCategory, searchQuery]);

  const addProductToCart = (prod: Product, addQty = 1) => {
    setCheckoutMessage(null);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        const current = next[idx];
        const newQty = Number((current.qty + addQty).toFixed(3));
        const lineTotal = Math.max(0, Number((newQty * current.unitPrice - current.discount).toFixed(2)));
        next[idx] = { ...current, qty: newQty, lineTotal };
        return next;
      }
      const lineTotal = Number((addQty * prod.sellingPrice).toFixed(2));
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          categoryName: prod.categoryName,
          unit: prod.unit,
          qty: addQty,
          unitPrice: prod.sellingPrice,
          unitCost: prod.purchaseCost,
          discount: 0,
          lineTotal,
        },
      ];
    });
  };

  // Barcode scanner Enter-key instant add
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      const code = searchQuery.trim().toLowerCase();
      const exactMatch = activeProducts.find(
        (p) => (p.barcode && p.barcode.toLowerCase() === code) || p.sku.toLowerCase() === code
      );
      if (exactMatch) {
        e.preventDefault();
        addProductToCart(exactMatch, 1);
        setSearchQuery('');
      } else if (filteredProducts.length === 1) {
        e.preventDefault();
        addProductToCart(filteredProducts[0], 1);
        setSearchQuery('');
      }
    }
  };

  const updateLineQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => {
        if (c.productId !== productId) return c;
        const cleanQty = Number(qty.toFixed(3));
        const lineTotal = Math.max(0, Number((cleanQty * c.unitPrice - c.discount).toFixed(2)));
        return { ...c, qty: cleanQty, lineTotal };
      })
    );
  };

  const updateLineDiscount = (productId: string, discount: number) => {
    const cleanDisc = Math.max(0, discount);
    setCart((prev) =>
      prev.map((c) => {
        if (c.productId !== productId) return c;
        const gross = c.qty * c.unitPrice;
        const boundedDisc = Math.min(gross, cleanDisc);
        return {
          ...c,
          discount: boundedDisc,
          lineTotal: Number((gross - boundedDisc).toFixed(2)),
        };
      })
    );
  };

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    const itemDiscountTotal = cart.reduce((s, i) => s + i.discount, 0);
    const afterItemDisc = Math.max(0, subtotal - itemDiscountTotal);
    const cleanOrderDisc = Math.min(afterItemDisc, Math.max(0, orderDiscount));
    const taxable = Math.max(0, afterItemDisc - cleanOrderDisc);
    const taxAmount = settings.financial.taxEnabled
      ? Number(((taxable * Number(settings.financial.taxRatePercent || 0)) / 100).toFixed(2))
      : 0;
    const grandTotal = Number((taxable + taxAmount).toFixed(2));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      itemDiscountTotal: Number(itemDiscountTotal.toFixed(2)),
      orderDiscount: Number(cleanOrderDisc.toFixed(2)),
      taxAmount,
      grandTotal,
    };
  }, [cart, orderDiscount, settings.financial.taxEnabled, settings.financial.taxRatePercent]);

  const cashTenderedNum = cashReceived === '' ? totals.grandTotal : Math.max(0, Number(cashReceived) || 0);
  const cashRemainingBalance = Math.max(0, Number((totals.grandTotal - cashTenderedNum).toFixed(2)));
  const cashChangeDue = Math.max(0, Number((cashTenderedNum - totals.grandTotal).toFixed(2)));

  const handleHoldOrder = async () => {
    if (cart.length === 0) return;
    const cust = customers.find((c) => c.id === selectedCustomerId);
    const held: HeldOrder = {
      id: generateSafeId('hold'),
      label: cust ? cust.name : `Walk-in (${cart.length} items)`,
      items: cart,
      orderDiscount,
      customerId: cust?.id,
      customerName: cust?.name,
      notes: orderNotes,
      heldAt: new Date().toISOString(),
      cashierId: user.uid,
    };
    await saveHeldOrderOffline(held);
    await onRefreshHeldOrders();
    setCart([]);
    setOrderDiscount(0);
    setOrderNotes('');
    setSelectedCustomerId('');
    setCheckoutMessage({ type: 'success', text: `Order placed on hold (${held.label}).` });
  };

  const handleResumeHeldOrder = async (held: HeldOrder) => {
    setCart(held.items);
    setOrderDiscount(held.orderDiscount || 0);
    setSelectedCustomerId(held.customerId || '');
    setOrderNotes(held.notes || '');
    await deleteHeldOrderOffline(held.id);
    await onRefreshHeldOrders();
    setShowHeldDrawer(false);
  };

  const canCreditSale = user.role === 'ADMIN';

  const handleCompleteCheckout = async () => {
    if (cart.length === 0 || isSubmitting || submitLockRef.current) return;

    if (paymentMethod === 'CREDIT') {
      if (!selectedCustomerId) {
        setCheckoutMessage({ type: 'error', text: 'Select a registered customer for Credit sales.' });
        return;
      }
      if (!canCreditSale) {
        setCheckoutMessage({ type: 'error', text: 'Admin permission is required to issue credit sales.' });
        return;
      }
    }

    let payments: PaymentSplit[] = [];
    let amountReceived = totals.grandTotal;
    let changeGiven = 0;
    let creditAmount = 0;

    if (paymentMethod === 'CASH') {
      if (cashTenderedNum < totals.grandTotal) {
        setCheckoutMessage({
          type: 'error',
          text: `Cash received is short by ${formatPKR(cashRemainingBalance)}. Use Split Payment or increase Cash Received.`,
        });
        return;
      }
      payments = [{ method: 'CASH', amount: cashTenderedNum }];
      amountReceived = cashTenderedNum;
      changeGiven = cashChangeDue;
    } else if (paymentMethod === 'SPLIT') {
      const validSplits = splitPayments.filter((p) => p.amount > 0);
      const splitTotal = validSplits.reduce((s, p) => s + p.amount, 0);
      if (splitTotal < totals.grandTotal - 0.01) {
        setCheckoutMessage({
          type: 'error',
          text: `Split payments (${formatPKR(splitTotal)}) must cover Grand Total (${formatPKR(totals.grandTotal)}).`,
        });
        return;
      }
      payments = validSplits;
      amountReceived = splitTotal;
      changeGiven = Math.max(0, Number((splitTotal - totals.grandTotal).toFixed(2)));
    } else if (paymentMethod === 'CREDIT') {
      payments = [];
      amountReceived = 0;
      changeGiven = 0;
      creditAmount = totals.grandTotal;
    } else {
      payments = [{ method: paymentMethod as SinglePaymentMethod, amount: totals.grandTotal }];
      amountReceived = totals.grandTotal;
      changeGiven = 0;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setCheckoutMessage(null);

    try {
      const cust = customers.find((c) => c.id === selectedCustomerId);
      const idempotencyKey = generateSafeId('idem');
      const result = await completeSale(
        {
          items: cart,
          subtotal: totals.subtotal,
          itemDiscountTotal: totals.itemDiscountTotal,
          orderDiscount: totals.orderDiscount,
          taxAmount: totals.taxAmount,
          grandTotal: totals.grandTotal,
          paymentMethod,
          payments,
          amountReceived,
          changeGiven,
          creditAmount,
          customerId: cust?.id,
          customerName: cust?.name,
          notes: orderNotes.trim() || undefined,
          registerId: activeRegister?.id,
          idempotencyKey,
        },
        user,
        isOnline
      );

      await onRefreshPendingQueue();

      onPrintReceipt({
        sale: result.sale,
        items: buildCartReceiptItems(cart),
        paperSize,
        settings: settings.business,
      });

      setCart([]);
      setOrderDiscount(0);
      setCashReceived('');
      setOrderNotes('');
      setSelectedCustomerId('');
      setPaymentMethod(settings.pos.defaultPaymentMethod || 'CASH');
      setCheckoutMessage({
        type: 'success',
        text: result.offlineQueued
          ? `Offline sale ${result.sale.invoiceNumber} saved locally and queued for sync.`
          : `Sale ${result.sale.invoiceNumber} completed.`,
      });
    } catch (err) {
      setCheckoutMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to complete sale.',
      });
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleReprint = async (sale: Sale) => {
    try {
      const items = await fetchSaleItemsForSale(sale.id);
      onPrintReceipt({
        sale,
        items: items.map((i) => ({
          productName: i.productName,
          qty: i.qty,
          unit: i.unit,
          unitPrice: i.unitPrice,
          discount: i.discount,
          lineTotal: i.lineTotal,
        })),
        paperSize,
        settings: settings.business,
      });
    } catch (err) {
      setCheckoutMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to fetch receipt items.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {!activeRegister && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>Register Closed:</strong> Open the daily cash register before recording cash drawer inflows.
          </div>
          <button
            type="button"
            onClick={onNavigateRegister}
            className="px-3 py-1.5 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold hover:bg-[#382017]"
          >
            Open Register
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT SIDE: Categories & Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#6E584B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search by product name, SKU, or scan barcode..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg focus:outline-none focus:border-[#C6922C]"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowHeldDrawer(true)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#E6DDD0]/40 text-xs font-semibold text-[#24140E] whitespace-nowrap"
              >
                <PauseCircle className="w-4 h-4 text-[#A87718]" />
                Held ({heldOrders.length})
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryDrawer(true)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#E6DDD0]/40 text-xs font-semibold text-[#24140E] whitespace-nowrap"
              >
                <Clock className="w-4 h-4 text-[#6E584B]" />
                Reprint
              </button>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#24140E] text-[#FAF6F0]'
                    : 'bg-[#FAF6F0] text-[#6E584B] hover:text-[#24140E] border border-[#E6DDD0]'
                }`}
              >
                All Items
              </button>
              {categories
                .filter((c) => c.active)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      selectedCategory === cat.name
                        ? 'bg-[#24140E] text-[#FAF6F0]'
                        : 'bg-[#FAF6F0] text-[#6E584B] hover:text-[#24140E] border border-[#E6DDD0]'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          </div>

          {/* Products Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-10 text-center">
              <Package className="w-8 h-8 text-[#6E584B] mx-auto mb-2" />
              <div className="text-sm font-semibold text-[#24140E]">No matching products found</div>
              <p className="text-xs text-[#6E584B] mt-1">
                Try another search term or add products in Finished Inventory.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredProducts.map((prod) => {
                const isOut = prod.currentStock <= 0;
                const isLow = prod.currentStock > 0 && prod.currentStock <= prod.minStock;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => addProductToCart(prod, 1)}
                    className="group text-left bg-[#FFFDF9] border border-[#E6DDD0] hover:border-[#C6922C] rounded-xl overflow-hidden transition-colors flex flex-col"
                  >
                    <div className="aspect-[4/3] w-full bg-[#382017]/10 overflow-hidden relative">
                      {prod.imageUrl ? (
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#24140E] to-[#382017] flex flex-col items-center justify-center p-3 text-center">
                          <ShoppingBag className="w-6 h-6 text-[#C6922C] mb-1" />
                          <span className="text-[11px] font-medium text-[#FAF6F0]/90 line-clamp-2">{prod.categoryName}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="text-[11px] text-[#6E584B] truncate">
                          {prod.categoryName} · {prod.unit}
                        </div>
                        <div className="font-semibold text-sm text-[#24140E] mt-0.5 line-clamp-2">
                          {prod.name}
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-[#E6DDD0]/60 flex items-center justify-between gap-2">
                        <span className="font-mono-num text-sm font-bold text-[#24140E]">
                          {formatPKR(prod.sellingPrice)}
                        </span>
                        <span
                          className={`text-[11px] font-mono-num font-semibold ${
                            isOut ? 'text-red-700' : isLow ? 'text-amber-700' : 'text-emerald-800'
                          }`}
                        >
                          {isOut ? 'Out' : `${prod.currentStock} ${prod.unit}`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT SIDE: Cart & Checkout Panel */}
        <div className="lg:col-span-5 xl:col-span-4 bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-4 space-y-4 lg:sticky lg:top-4">
          <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#24140E]">Current Order</h2>
              <p className="text-xs text-[#6E584B]">{cart.length} line item(s)</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as '58mm' | '80mm')}
                aria-label="Thermal Paper Width"
                className="text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2 py-1.5 font-medium"
              >
                <option value="80mm">80mm Thermal</option>
                <option value="58mm">58mm Thermal</option>
              </select>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-red-700 hover:underline font-medium"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Customer & Order Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2"
              >
                <option value="">Walk-in Customer</option>
                {customers
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
              </select>
            </div>
            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Order notes (optional)"
              className="w-full text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg px-2.5 py-2"
            />
          </div>

          {/* Cart Items */}
          <div className="max-h-72 overflow-y-auto divide-y divide-[#E6DDD0]/70">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6E584B]">
                Click any product or scan a barcode to start billing.
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.productId} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#24140E] truncate">{item.productName}</div>
                      <div className="text-[11px] text-[#6E584B] font-mono-num">
                        {formatPKR(item.unitPrice)} / {item.unit}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-xs font-bold text-[#24140E]">
                        {formatPKR(item.lineTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateLineQty(item.productId, 0)}
                        className="text-red-700 hover:bg-red-50 p-1 rounded"
                        aria-label={`Remove ${item.productName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateLineQty(item.productId, Math.max(0, item.qty - (item.unit === 'kg' ? 0.25 : 1)))}
                        className="w-7 h-7 flex items-center justify-center rounded border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#E6DDD0]/50"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={item.qty}
                        onChange={(e) => updateLineQty(item.productId, Number(e.target.value) || 0)}
                        className="w-16 text-center text-xs font-mono-num bg-[#FAF6F0] border border-[#E6DDD0] rounded py-1"
                      />
                      <button
                        type="button"
                        onClick={() => updateLineQty(item.productId, item.qty + (item.unit === 'kg' ? 0.25 : 1))}
                        className="w-7 h-7 flex items-center justify-center rounded border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#E6DDD0]/50"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#6E584B]">
                      <span>Disc:</span>
                      <input
                        type="number"
                        min="0"
                        value={item.discount || ''}
                        onChange={(e) => updateLineDiscount(item.productId, Number(e.target.value) || 0)}
                        placeholder="0"
                        className="w-14 text-right font-mono-num text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded px-1.5 py-1"
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals Breakdown */}
          <div className="border-t border-[#E6DDD0] pt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#6E584B]">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatPKR(totals.subtotal)}</span>
            </div>
            {totals.itemDiscountTotal > 0 && (
              <div className="flex justify-between text-[#6E584B]">
                <span>Item Discounts</span>
                <span className="font-mono-num">-{formatPKR(totals.itemDiscountTotal)}</span>
              </div>
            )}
            {settings.pos.allowOrderDiscount && (
              <div className="flex items-center justify-between text-[#6E584B]">
                <span>Order Discount (PKR)</span>
                <input
                  type="number"
                  min="0"
                  value={orderDiscount || ''}
                  onChange={(e) => setOrderDiscount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-24 text-right font-mono-num text-xs bg-[#FAF6F0] border border-[#E6DDD0] rounded px-2 py-1"
                />
              </div>
            )}
            {settings.financial.taxEnabled && (
              <div className="flex justify-between text-[#6E584B]">
                <span>{settings.financial.taxLabel} ({settings.financial.taxRatePercent}%)</span>
                <span className="font-mono-num">{formatPKR(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-[#E6DDD0] text-base font-bold text-[#24140E]">
              <span>Grand Total</span>
              <span className="font-mono-num text-lg">{formatPKR(totals.grandTotal)}</span>
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-2.5 pt-2 border-t border-[#E6DDD0]">
            <div className="text-xs font-semibold text-[#24140E]">Payment Method</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'CASH', label: 'Cash' },
                  { id: 'CARD', label: 'Card' },
                  { id: 'BANK_TRANSFER', label: 'Bank' },
                  { id: 'SPLIT', label: 'Split' },
                  { id: 'OTHER', label: 'Other' },
                  ...(canCreditSale ? [{ id: 'CREDIT', label: 'Credit' }] : []),
                ] as Array<{ id: PaymentMethod; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                    paymentMethod === m.id
                      ? 'bg-[#24140E] text-[#FAF6F0]'
                      : 'bg-[#FAF6F0] text-[#6E584B] border border-[#E6DDD0] hover:text-[#24140E]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {paymentMethod === 'CASH' && (
              <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#24140E]">Amount Received</span>
                  <input
                    type="number"
                    min="0"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder={String(totals.grandTotal)}
                    className="w-28 text-right font-mono-num font-bold bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                  />
                </div>
                <div className="flex justify-between text-[#6E584B]">
                  <span>Remaining Balance</span>
                  <span className="font-mono-num font-semibold text-red-700">{formatPKR(cashRemainingBalance)}</span>
                </div>
                <div className="flex justify-between text-emerald-800 font-semibold">
                  <span>Change to Return</span>
                  <span className="font-mono-num text-sm">{formatPKR(cashChangeDue)}</span>
                </div>
              </div>
            )}

            {paymentMethod === 'SPLIT' && (
              <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-3 space-y-2 text-xs">
                {splitPayments.map((sp, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <select
                      value={sp.method}
                      onChange={(e) => {
                        const next = [...splitPayments];
                        next[i] = { ...sp, method: e.target.value as SinglePaymentMethod };
                        setSplitPayments(next);
                      }}
                      className="flex-1 bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    >
                      <option value="CASH">Cash</option>
                      <option value="CARD">Card</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      value={sp.amount || ''}
                      onChange={(e) => {
                        const next = [...splitPayments];
                        next[i] = { ...sp, amount: Number(e.target.value) || 0 };
                        setSplitPayments(next);
                      }}
                      placeholder="0"
                      className="w-28 text-right font-mono-num bg-[#FFFDF9] border border-[#E6DDD0] rounded px-2 py-1.5"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {checkoutMessage && (
            <div
              className={`rounded-lg p-3 text-xs font-medium ${
                checkoutMessage.type === 'success'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border border-red-200 text-red-800'
              }`}
            >
              {checkoutMessage.text}
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={handleHoldOrder}
              disabled={cart.length === 0 || isSubmitting}
              className="col-span-1 py-3 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#E6DDD0]/50 text-xs font-semibold text-[#24140E] disabled:opacity-50"
            >
              Hold Order
            </button>
            <button
              type="button"
              onClick={handleCompleteCheckout}
              disabled={cart.length === 0 || isSubmitting}
              className="col-span-2 py-3 rounded-lg bg-[#C6922C] hover:bg-[#b58422] text-[#24140E] text-sm font-bold transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Processing...' : `Complete Sale · ${formatPKR(totals.grandTotal)}`}
            </button>
          </div>
        </div>
      </div>

      {/* Held Orders Drawer */}
      {showHeldDrawer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-md bg-[#FFFDF9] h-full p-6 overflow-y-auto border-l border-[#E6DDD0]">
            <div className="flex items-center justify-between pb-4 border-b border-[#E6DDD0]">
              <h3 className="font-display text-xl font-bold">Held Orders ({heldOrders.length})</h3>
              <button type="button" onClick={() => setShowHeldDrawer(false)} className="text-xs font-semibold text-[#6E584B]">
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {heldOrders.length === 0 ? (
                <p className="text-xs text-[#6E584B] py-8 text-center">No held orders.</p>
              ) : (
                heldOrders.map((h) => (
                  <div key={h.id} className="border border-[#E6DDD0] rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{h.label}</span>
                      <span className="text-[11px] text-[#6E584B]">
                        {new Date(h.heldAt).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="text-xs text-[#6E584B]">
                      {h.items.map((i) => `${i.productName} x${i.qty}`).join(', ')}
                    </div>
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldOrder(h)}
                        className="flex-1 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Resume Order
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteHeldOrderOffline(h.id);
                          await onRefreshHeldOrders();
                        }}
                        className="px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reprint History Drawer */}
      {showHistoryDrawer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="w-full max-w-md bg-[#FFFDF9] h-full p-6 overflow-y-auto border-l border-[#E6DDD0]">
            <div className="flex items-center justify-between pb-4 border-b border-[#E6DDD0]">
              <h3 className="font-display text-xl font-bold">Recent Receipts</h3>
              <button type="button" onClick={() => setShowHistoryDrawer(false)} className="text-xs font-semibold text-[#6E584B]">
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {recentSales.length === 0 ? (
                <p className="text-xs text-[#6E584B] py-8 text-center">No recent sales found.</p>
              ) : (
                recentSales.slice(0, 30).map((s) => (
                  <div key={s.id} className="border border-[#E6DDD0] rounded-xl p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono-num text-xs font-bold text-[#24140E]">{s.invoiceNumber}</div>
                      <div className="text-[11px] text-[#6E584B]">
                        {toDateObj(s.createdAt || s.clientCreatedAt).toLocaleString('en-PK')} · {s.paymentMethod}
                      </div>
                      <div className="font-mono-num text-xs font-semibold mt-1">{formatPKR(s.grandTotal)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReprint(s)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Reprint
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
