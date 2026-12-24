export type UserRole = 'ADMIN' | 'CASHIER';

export type ProductUnit = 'piece' | 'kg' | 'g' | 'box' | 'packet';
export type RawUnit = 'kg' | 'g' | 'L' | 'ml' | 'piece' | 'packet' | 'box';
export type BaseRawUnit = 'g' | 'ml' | 'piece' | 'packet' | 'box';

export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'OTHER' | 'SPLIT' | 'CREDIT';
export type SinglePaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  categoryName: string;
  imageUrl?: string;
  purchaseCost: number;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  unit: ProductUnit;
  expiryDate?: string;
  description?: string;
  hasRecipe?: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RawMaterial {
  id: string;
  name: string;
  sku: string;
  supplierId?: string;
  supplierName?: string;
  purchaseQty?: number;
  purchaseUnit: RawUnit;
  purchasePrice: number;
  baseUnit: BaseRawUnit;
  currentStockBase: number;
  minStockBase: number;
  costPerBaseUnit: number;
  expiryDate?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  itemType: 'finished' | 'raw';
  itemId: string;
  itemName: string;
  movementType: 'SALE' | 'PRODUCTION_IN' | 'PRODUCTION_OUT' | 'PURCHASE_IN' | 'RETURN_IN' | 'WASTAGE' | 'ADJUSTMENT';
  quantityDelta: number;
  unit: string;
  unitCost: number;
  referenceId?: string;
  notes?: string;
  performedBy: string;
  createdAt?: unknown;
}

export interface RecipeIngredient {
  materialId: string;
  materialName: string;
  qty: number;
  unit: RawUnit;
  baseQty: number;
  cost: number;
}

export interface Recipe {
  id: string;
  productId: string;
  productName: string;
  yieldQty: number;
  yieldUnit: ProductUnit;
  ingredients: RecipeIngredient[];
  totalBatchCost: number;
  costPerUnit: number;
  notes?: string;
  updatedAt?: unknown;
}

export interface ProductionBatch {
  id: string;
  batchNumber: string;
  productId: string;
  productName: string;
  recipeId: string;
  producedQty: number;
  wastageQty: number;
  damagedQty: number;
  sellableQty: number;
  totalCost: number;
  costPerUnit: number;
  productionDate: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  totalPurchases: number;
  totalPaid: number;
  balance: number;
  notes?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PurchaseItemLine {
  itemType: 'raw' | 'finished';
  itemId: string;
  itemName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItemLine[];
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
  paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID';
  purchaseDate: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  paymentMethod: SinglePaymentMethod;
  paymentDate: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  totalPurchases: number;
  outstandingBalance: number;
  notes?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentSplit {
  method: SinglePaymentMethod;
  amount: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  idempotencyKey: string;
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName?: string;
  subtotal: number;
  itemDiscountTotal: number;
  orderDiscount: number;
  taxAmount: number;
  grandTotal: number;
  totalCogs: number;
  grossProfit: number;
  paymentMethod: PaymentMethod;
  payments: PaymentSplit[];
  amountReceived: number;
  changeGiven: number;
  creditAmount: number;
  status: 'COMPLETED' | 'RETURNED' | 'PARTIAL_RETURN';
  notes?: string;
  registerId?: string;
  clientCreatedAt?: string;
  createdAt?: unknown;
}

export interface SaleItem {
  id: string;
  saleId: string;
  invoiceNumber: string;
  cashierId: string;
  productId: string;
  productName: string;
  categoryName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
  returnedQty: number;
  createdAt?: unknown;
}

export interface ReturnItemLine {
  saleItemId: string;
  productId: string;
  productName: string;
  qty: number;
  unitPrice: number;
  refundAmount: number;
  condition: 'RESELLABLE' | 'WASTAGE';
}

export interface SaleReturn {
  id: string;
  returnNumber: string;
  saleId: string;
  invoiceNumber: string;
  items: ReturnItemLine[];
  totalRefund: number;
  refundMethod: SinglePaymentMethod;
  reason: string;
  restockedQty: number;
  wastageQty: number;
  approvedBy: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod: SinglePaymentMethod;
  description?: string;
  receiptUrl?: string;
  registerId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface CashRegister {
  id: string;
  openedBy: string;
  openedByName: string;
  openedAt?: unknown;
  openingCash: number;
  status: 'OPEN' | 'CLOSED';
  closedBy?: string;
  closedAt?: unknown;
  expectedCash?: number;
  actualCash?: number;
  cashDifference?: number;
}

export interface CashMovement {
  id: string;
  registerId: string;
  type: 'OPENING' | 'SALE' | 'EXPENSE' | 'CASH_IN' | 'PAYOUT' | 'REFUND' | 'ADJUSTMENT';
  amount: number;
  description: string;
  referenceId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface DailyClosing {
  id: string;
  registerId: string;
  closingDate: string;
  openingCash: number;
  cashSales: number;
  cardSales: number;
  otherSales: number;
  cashExpenses: number;
  cashRefunds: number;
  cashIn?: number;
  cashPaidOut?: number;
  expectedClosingCash: number;
  actualCashCounted: number;
  cashDifference: number;
  totalOrders: number;
  dailySales: number;
  dailyExpenses: number;
  closedBy: string;
  closedByName: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  createdAt?: unknown;
}

export interface AppSettings {
  business: {
    businessName: string;
    contactNumber: string;
    currency: string;
    address: string;
    receiptFooter: string;
    logoUrl: string;
  };
  pos: {
    defaultPaymentMethod: SinglePaymentMethod;
    allowOrderDiscount: boolean;
    allowCashierCreditSales: boolean;
    paperSize: '58mm' | '80mm';
    autoPrintReceipt: boolean;
    barcodePrefix: string;
  };
  inventory: {
    defaultLowStockThreshold: number;
    allowCashierStockOverride: boolean;
    units: string[];
  };
  financial: {
    taxEnabled: boolean;
    taxRatePercent: number;
    taxLabel: string;
    expenseCategories: string[];
    costingMethod: 'WEIGHTED_AVERAGE';
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  business: {
    businessName: 'DUBAI MART SWEETS & BAKERS',
    contactNumber: '+92 336 2201980',
    currency: 'PKR',
    address: 'Main Commercial Avenue, Bakery & Sweets House',
    receiptFooter: 'Thank you for shopping with us!',
    logoUrl: '',
  },
  pos: {
    defaultPaymentMethod: 'CASH',
    allowOrderDiscount: true,
    allowCashierCreditSales: false,
    paperSize: '80mm',
    autoPrintReceipt: false,
    barcodePrefix: 'DM',
  },
  inventory: {
    defaultLowStockThreshold: 5,
    allowCashierStockOverride: false,
    units: ['piece', 'kg', 'g', 'box', 'packet'],
  },
  financial: {
    taxEnabled: false,
    taxRatePercent: 0,
    taxLabel: 'GST',
    expenseCategories: [
      'Shop Rent',
      'Electricity',
      'Gas',
      'Water',
      'Employee Salaries',
      'Transportation',
      'Packaging',
      'Maintenance',
      'Other Expenses',
    ],
    costingMethod: 'WEIGHTED_AVERAGE',
  },
};

export const DEFAULT_CATEGORIES = [
  'Cakes',
  'Birthday Cakes',
  'Sweets',
  'Biscuits',
  'Pastries',
  'Bakery Items',
  'Snacks',
  'Beverages',
  'Custom Orders',
];

export const OWNER_EMAIL = 'qatharalnada0@gmail.com';

export function formatPKR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `PKR ${num.toLocaleString('en-PK', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getBaseUnitForRawUnit(unit: RawUnit): BaseRawUnit {
  if (unit === 'kg' || unit === 'g') return 'g';
  if (unit === 'L' || unit === 'ml') return 'ml';
  return unit;
}

export function convertRawToBase(qty: number, unit: RawUnit): number {
  if (unit === 'kg') return qty * 1000;
  if (unit === 'L') return qty * 1000;
  return qty;
}

export function convertBaseToDisplay(baseQty: number, baseUnit: BaseRawUnit): string {
  if (baseUnit === 'g' && Math.abs(baseQty) >= 1000) {
    return `${(baseQty / 1000).toFixed(2)} kg`;
  }
  if (baseUnit === 'ml' && Math.abs(baseQty) >= 1000) {
    return `${(baseQty / 1000).toFixed(2)} L`;
  }
  return `${Number(baseQty.toFixed(2))} ${baseUnit}`;
}

export function compatibleRawUnits(baseUnit: BaseRawUnit): RawUnit[] {
  if (baseUnit === 'g') return ['g', 'kg'];
  if (baseUnit === 'ml') return ['ml', 'L'];
  return [baseUnit];
}

export function toDateObj(val: unknown): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === 'string' || typeof val === 'number') return new Date(val);
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return new Date(((val as { seconds: number }).seconds) * 1000);
  }
  return new Date();
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateSafeId(prefix = 'doc'): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateInvoiceNumber(prefix = 'INV'): string {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}
