import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Category, Customer, PaymentMethod, PaymentSplit, Product } from '@/src/types/pos';

export interface CartLineItem {
  productId: string;
  productName: string;
  categoryName: string;
  unit: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
}

export interface HeldOrder {
  id: string;
  label: string;
  items: CartLineItem[];
  orderDiscount: number;
  customerId?: string;
  customerName?: string;
  notes?: string;
  heldAt: string;
  cashierId: string;
}

export interface PendingOfflineSale {
  id: string;
  idempotencyKey: string;
  invoiceNumber: string;
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName?: string;
  items: CartLineItem[];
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
  notes?: string;
  registerId?: string;
  clientCreatedAt: string;
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED';
  lastError?: string;
  retryCount: number;
}

interface BakeryOfflineDB extends DBSchema {
  productsCache: {
    key: string;
    value: Product;
  };
  categoriesCache: {
    key: string;
    value: Category;
  };
  customersCache: {
    key: string;
    value: Customer;
  };
  heldOrders: {
    key: string;
    value: HeldOrder;
  };
  pendingSales: {
    key: string;
    value: PendingOfflineSale;
  };
  meta: {
    key: string;
    value: { key: string; value: string };
  };
}

let dbPromise: Promise<IDBPDatabase<BakeryOfflineDB>> | null = null;

function getDb(): Promise<IDBPDatabase<BakeryOfflineDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BakeryOfflineDB>('dubai_mart_pos_offline_v1', 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('productsCache')) {
          database.createObjectStore('productsCache', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('categoriesCache')) {
          database.createObjectStore('categoriesCache', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('customersCache')) {
          database.createObjectStore('customersCache', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('heldOrders')) {
          database.createObjectStore('heldOrders', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('pendingSales')) {
          database.createObjectStore('pendingSales', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('meta')) {
          database.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getDeviceId(): Promise<string> {
  const database = await getDb();
  const existing = await database.get('meta', 'deviceId');
  if (existing?.value) return existing.value;
  const generated = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  await database.put('meta', { key: 'deviceId', value: generated });
  return generated;
}

export async function cacheProductsOffline(products: Product[]): Promise<void> {
  const database = await getDb();
  const tx = database.transaction('productsCache', 'readwrite');
  await tx.store.clear();
  for (const p of products) {
    await tx.store.put(p);
  }
  await tx.done;
}

export async function getCachedProductsOffline(): Promise<Product[]> {
  const database = await getDb();
  return database.getAll('productsCache');
}

export async function cacheCategoriesOffline(categories: Category[]): Promise<void> {
  const database = await getDb();
  const tx = database.transaction('categoriesCache', 'readwrite');
  await tx.store.clear();
  for (const c of categories) {
    await tx.store.put(c);
  }
  await tx.done;
}

export async function getCachedCategoriesOffline(): Promise<Category[]> {
  const database = await getDb();
  return database.getAll('categoriesCache');
}

export async function cacheCustomersOffline(customers: Customer[]): Promise<void> {
  const database = await getDb();
  const tx = database.transaction('customersCache', 'readwrite');
  await tx.store.clear();
  for (const c of customers) {
    await tx.store.put(c);
  }
  await tx.done;
}

export async function getCachedCustomersOffline(): Promise<Customer[]> {
  const database = await getDb();
  return database.getAll('customersCache');
}

export async function saveHeldOrderOffline(order: HeldOrder): Promise<void> {
  const database = await getDb();
  await database.put('heldOrders', order);
}

export async function listHeldOrdersOffline(): Promise<HeldOrder[]> {
  const database = await getDb();
  return database.getAll('heldOrders');
}

export async function deleteHeldOrderOffline(id: string): Promise<void> {
  const database = await getDb();
  await database.delete('heldOrders', id);
}

export async function enqueueOfflineSale(sale: PendingOfflineSale): Promise<void> {
  const database = await getDb();
  await database.put('pendingSales', sale);
  // Decrement local cached product stock immediately so repeated offline sales reflect remaining stock
  const tx = database.transaction('productsCache', 'readwrite');
  for (const item of sale.items) {
    const prod = await tx.store.get(item.productId);
    if (prod) {
      await tx.store.put({
        ...prod,
        currentStock: Math.max(0, Number((prod.currentStock - item.qty).toFixed(4))),
      });
    }
  }
  await tx.done;
}

export async function listPendingSalesOffline(): Promise<PendingOfflineSale[]> {
  const database = await getDb();
  const all = await database.getAll('pendingSales');
  return all.sort((a, b) => new Date(b.clientCreatedAt).getTime() - new Date(a.clientCreatedAt).getTime());
}

export async function updatePendingSaleStatus(
  id: string,
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED',
  lastError?: string
): Promise<void> {
  const database = await getDb();
  const existing = await database.get('pendingSales', id);
  if (!existing) return;
  await database.put('pendingSales', {
    ...existing,
    syncStatus,
    lastError,
    retryCount: syncStatus === 'FAILED' ? existing.retryCount + 1 : existing.retryCount,
  });
}

export async function deletePendingSaleOffline(id: string): Promise<void> {
  const database = await getDb();
  await database.delete('pendingSales', id);
}
