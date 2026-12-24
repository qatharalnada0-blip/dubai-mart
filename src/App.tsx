import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  ChefHat,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Printer,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wallet,
  Wheat,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  addBackButtonListener,
  exitNativeApp,
  hideNativeSplash,
  isNativeAndroid,
  loadPreferredPrinter,
  printViaNativeBluetooth,
  printViaNativeUsb,
  type SavedPrinterConfig,
} from '@/src/lib/nativePlatform';
import { encodeReceiptToEscPosBase64 } from '@/src/lib/escPos';
import {
  cacheCategoriesOffline,
  cacheCustomersOffline,
  cacheProductsOffline,
  getCachedCategoriesOffline,
  getCachedCustomersOffline,
  getCachedProductsOffline,
  listHeldOrdersOffline,
  listPendingSalesOffline,
  type HeldOrder,
  type PendingOfflineSale,
} from '@/src/lib/offlineDb';
import {
  ensureUserProfile,
  fetchSaleItemsForSale,
  seedStarterBakeryData,
  syncPendingOfflineSales,
} from '@/src/services/posService';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { LoginView } from '@/src/components/LoginView';
import { PrivacyPolicyModal } from '@/src/components/PrivacyPolicyModal';
import { PWAInstallButton, SyncStatusControl } from '@/src/components/PWAControls';
import { ThermalReceipt, type ReceiptData } from '@/src/components/ThermalReceipt';
import { DashboardView } from '@/src/views/DashboardView';
import { POSView } from '@/src/views/POSView';
import { FinishedInventoryView } from '@/src/views/FinishedInventoryView';
import { RawMaterialsView } from '@/src/views/RawMaterialsView';
import { RecipesProductionView } from '@/src/views/RecipesProductionView';
import { PurchasesSuppliersView } from '@/src/views/PurchasesSuppliersView';
import { ExpensesView } from '@/src/views/ExpensesView';
import { CustomersView } from '@/src/views/CustomersView';
import { CashRegisterView } from '@/src/views/CashRegisterView';
import { ReturnsView } from '@/src/views/ReturnsView';
import { ReportsView } from '@/src/views/ReportsView';
import { SettingsUsersView } from '@/src/views/SettingsUsersView';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type AuditLog,
  type CashMovement,
  type CashRegister,
  type Category,
  type Customer,
  type DailyClosing,
  type Expense,
  type Product,
  type ProductionBatch,
  type Purchase,
  type PurchasePayment,
  type RawMaterial,
  type Recipe,
  type Sale,
  type SaleItem,
  type SaleReturn,
  type StockMovement,
  type Supplier,
  type UserProfile,
} from '@/src/types/pos';

type NavTabId =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'raw_materials'
  | 'recipes'
  | 'purchases'
  | 'expenses'
  | 'customers'
  | 'register'
  | 'returns'
  | 'reports'
  | 'settings';

const NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  adminOnly: boolean;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', adminOnly: true, icon: LayoutDashboard },
  { id: 'pos', label: 'POS Billing', adminOnly: false, icon: ShoppingCart },
  { id: 'inventory', label: 'Finished Stock', adminOnly: true, icon: Package },
  { id: 'raw_materials', label: 'Raw Materials', adminOnly: true, icon: Wheat },
  { id: 'recipes', label: 'Recipes & Bake', adminOnly: true, icon: ChefHat },
  { id: 'purchases', label: 'Purchases', adminOnly: true, icon: Truck },
  { id: 'expenses', label: 'Expenses', adminOnly: true, icon: Wallet },
  { id: 'customers', label: 'Customers', adminOnly: false, icon: Users },
  { id: 'register', label: 'Cash Register', adminOnly: false, icon: CreditCard },
  { id: 'returns', label: 'Returns', adminOnly: true, icon: RotateCcw },
  { id: 'reports', label: 'Reports & P&L', adminOnly: true, icon: BarChart3 },
  { id: 'settings', label: 'Settings & Users', adminOnly: true, icon: Settings },
];

function AppShell() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTabId>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore / Offline Cached State
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [productionBatches, setProductionBatches] = useState<ProductionBatch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchasePayments, setPurchasePayments] = useState<PurchasePayment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [saleReturns, setSaleReturns] = useState<SaleReturn[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [dailyClosings, setDailyClosings] = useState<DailyClosing[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Offline Queue & Held Orders
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [pendingOfflineSales, setPendingOfflineSales] = useState<PendingOfflineSale[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  // Thermal Receipt Print Modal & Android Direct Printer State
  const [receiptModalData, setReceiptModalData] = useState<ReceiptData | null>(null);
  const [savedPrinter, setSavedPrinter] = useState<SavedPrinterConfig | null>(null);
  const [directPrinting, setDirectPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  useEffect(() => {
    void loadPreferredPrinter().then((cfg) => {
      if (cfg) setSavedPrinter(cfg);
    });
  }, []);

  useEffect(() => {
    if (authReady) {
      void hideNativeSplash();
    }
  }, [authReady]);

  const handleDirectThermalPrint = async (receipt: ReceiptData) => {
    if (!savedPrinter || savedPrinter.type === 'system') {
      window.print();
      return;
    }
    setDirectPrinting(true);
    setPrintFeedback(null);
    try {
      const payload = encodeReceiptToEscPosBase64(receipt);
      if (savedPrinter.type === 'bluetooth' && savedPrinter.address) {
        await printViaNativeBluetooth(savedPrinter.address, payload);
      } else if (savedPrinter.type === 'usb' && savedPrinter.deviceName) {
        await printViaNativeUsb(savedPrinter.deviceName, payload);
      } else {
        throw new Error('Default thermal printer is not properly configured.');
      }
      setPrintFeedback(`Printed to ${savedPrinter.displayName}.`);
    } catch (err) {
      setPrintFeedback(err instanceof Error ? err.message : 'Direct thermal print failed.');
    } finally {
      setDirectPrinting(false);
    }
  };

  const refreshHeldOrders = useCallback(async () => {
    const list = await listHeldOrdersOffline();
    setHeldOrders(list);
  }, []);

  const refreshPendingQueue = useCallback(async () => {
    const list = await listPendingSalesOffline();
    setPendingOfflineSales(list);
  }, []);

  // Load IndexedDB cache immediately so offline startup is seamless
  useEffect(() => {
    (async () => {
      const [cachedProds, cachedCats, cachedCusts] = await Promise.all([
        getCachedProductsOffline(),
        getCachedCategoriesOffline(),
        getCachedCustomersOffline(),
      ]);
      if (cachedProds.length > 0) setProducts(cachedProds);
      if (cachedCats.length > 0) setCategories(cachedCats);
      if (cachedCusts.length > 0) setCustomers(cachedCusts);
      await refreshHeldOrders();
      await refreshPendingQueue();
    })();
  }, [refreshHeldOrders, refreshPendingQueue]);

  // Auth State Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await ensureUserProfile(fbUser);
        setUser(profile);
        setActiveTab(profile.role === 'ADMIN' ? 'dashboard' : 'pos');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid || null;
  const userRole = user?.role || null;
  const isAdmin = userRole === 'ADMIN';

  // Android Hardware Back Navigation
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void addBackButtonListener(() => {
      if (receiptModalData) {
        setReceiptModalData(null);
        setPrintFeedback(null);
        return;
      }
      if (showPrivacyModal) {
        setShowPrivacyModal(false);
        return;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      const homeTab: NavTabId = isAdmin ? 'dashboard' : 'pos';
      if (user && activeTab !== homeTab) {
        setActiveTab(homeTab);
        return;
      }
      void exitNativeApp();
    }).then((handle) => {
      if (handle) {
        cleanup = () => {
          void handle.remove();
        };
      }
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, [receiptModalData, showPrivacyModal, mobileMenuOpen, user, isAdmin, activeTab]);

  // Firestore Real-Time Listeners (strictly gated on authReady && uid && active)
  useEffect(() => {
    if (!authReady || !uid || !user?.active) return;
    const unsubs: Array<() => void> = [];

    // Shared collections (Admin + Cashier)
    const catQuery = isAdmin
      ? query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(100))
      : query(collection(db, 'categories'), where('active', '==', true), limit(100));
    unsubs.push(
      onSnapshot(
        catQuery,
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          setCategories(rows);
          cacheCategoriesOffline(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
      )
    );

    const prodQuery = isAdmin
      ? query(collection(db, 'products'), limit(300))
      : query(collection(db, 'products'), where('active', '==', true), limit(300));
    unsubs.push(
      onSnapshot(
        prodQuery,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
          setProducts(rows);
          cacheProductsOffline(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'products')
      )
    );

    const custQuery = isAdmin
      ? query(collection(db, 'customers'), limit(300))
      : query(collection(db, 'customers'), where('active', '==', true), limit(300));
    unsubs.push(
      onSnapshot(
        custQuery,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }));
          setCustomers(rows);
          cacheCustomersOffline(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      )
    );

    const salesQuery = isAdmin
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(250))
      : query(collection(db, 'sales'), where('cashierId', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        salesQuery,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sale, 'id'>) }));
          setSales(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
      )
    );

    const regQuery = isAdmin
      ? query(collection(db, 'cashRegisters'), orderBy('openedAt', 'desc'), limit(50))
      : query(collection(db, 'cashRegisters'), where('status', '==', 'OPEN'), limit(10));
    unsubs.push(
      onSnapshot(
        regQuery,
        (snap) => {
          setCashRegisters(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CashRegister, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'cashRegisters')
      )
    );

    const cmQuery = isAdmin
      ? query(collection(db, 'cashMovements'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'cashMovements'), where('createdBy', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        cmQuery,
        (snap) => {
          setCashMovements(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CashMovement, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'cashMovements')
      )
    );

    const closingQuery = isAdmin
      ? query(collection(db, 'dailyClosings'), orderBy('createdAt', 'desc'), limit(60))
      : query(collection(db, 'dailyClosings'), where('closedBy', '==', uid), limit(30));
    unsubs.push(
      onSnapshot(
        closingQuery,
        (snap) => {
          setDailyClosings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyClosing, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dailyClosings')
      )
    );

    // Settings (Cashier reads business & pos docs; Admin reads all)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'settings'), limit(10)),
          (snap) => {
            const next: AppSettings = { ...DEFAULT_SETTINGS };
            snap.docs.forEach((d) => {
              const sec = d.id as keyof AppSettings;
              const payload = d.data()?.data;
              if (sec && payload && sec in next) {
                (next as unknown as Record<string, unknown>)[sec] = payload;
              }
            });
            setSettings(next);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'settings')
        )
      );
    } else {
      (['business', 'pos'] as const).forEach((sec) => {
        unsubs.push(
          onSnapshot(
            doc(db, 'settings', sec),
            (snap) => {
              const payload = snap.data()?.data;
              if (payload) {
                setSettings((prev) => ({ ...prev, [sec]: payload }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.GET, `settings/${sec}`)
          )
        );
      });
    }

    // Admin-only collections
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'rawMaterials'), limit(300)),
          (s) => setRawMaterials(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RawMaterial, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'rawMaterials')
        ),
        onSnapshot(
          query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(200)),
          (s) => setStockMovements(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'stockMovements')
        ),
        onSnapshot(
          query(collection(db, 'recipes'), limit(200)),
          (s) => setRecipes(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Recipe, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'recipes')
        ),
        onSnapshot(
          query(collection(db, 'productionBatches'), orderBy('createdAt', 'desc'), limit(150)),
          (s) => setProductionBatches(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductionBatch, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'productionBatches')
        ),
        onSnapshot(
          query(collection(db, 'suppliers'), limit(200)),
          (s) => setSuppliers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'suppliers')
        ),
        onSnapshot(
          query(collection(db, 'purchases'), orderBy('createdAt', 'desc'), limit(150)),
          (s) => setPurchases(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Purchase, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'purchases')
        ),
        onSnapshot(
          query(collection(db, 'purchasePayments'), orderBy('createdAt', 'desc'), limit(150)),
          (s) => setPurchasePayments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PurchasePayment, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'purchasePayments')
        ),
        onSnapshot(
          query(collection(db, 'saleItems'), orderBy('createdAt', 'desc'), limit(400)),
          (s) => setSaleItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleItem, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'saleItems')
        ),
        onSnapshot(
          query(collection(db, 'saleReturns'), orderBy('createdAt', 'desc'), limit(150)),
          (s) => setSaleReturns(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleReturn, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'saleReturns')
        ),
        onSnapshot(
          query(collection(db, 'expenses'), orderBy('createdAt', 'desc'), limit(200)),
          (s) => setExpenses(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'expenses')
        ),
        onSnapshot(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150)),
          (s) => setAuditLogs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'auditLogs')
        ),
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (s) => setUsersList(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))),
          (e) => handleFirestoreError(e, OperationType.LIST, 'users')
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, user?.active, isAdmin]);

  // Automatic Offline Sales Synchronization when internet returns
  const handleSyncNow = useCallback(async () => {
    if (!user || !isOnline || isSyncing) return;
    setIsSyncing(true);
    try {
      await syncPendingOfflineSales(user);
      await refreshPendingQueue();
    } finally {
      setIsSyncing(false);
    }
  }, [user, isOnline, isSyncing, refreshPendingQueue]);

  useEffect(() => {
    if (isOnline && user) {
      const hasPending = pendingOfflineSales.some((p) => p.syncStatus === 'PENDING');
      if (hasPending) {
        handleSyncNow();
      }
    }
  }, [isOnline, user, pendingOfflineSales, handleSyncNow]);

  const activeRegister = useMemo(
    () => cashRegisters.find((r) => r.status === 'OPEN') || null,
    [cashRegisters]
  );

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin),
    [isAdmin]
  );

  const handleReprintFromDashboard = async (sale: Sale) => {
    const items = await fetchSaleItemsForSale(sale.id);
    setReceiptModalData({
      sale,
      items: items.map((i) => ({
        productName: i.productName,
        qty: i.qty,
        unit: i.unit,
        unitPrice: i.unitPrice,
        discount: i.discount,
        lineTotal: i.lineTotal,
      })),
      paperSize: settings.pos.paperSize,
      settings: settings.business,
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#24140E] flex items-center justify-center text-[#FAF6F0] text-sm">
        Loading Dubai Mart Sweets &amp; Bakers POS...
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  if (!user.active) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-8 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#24140E]">Account Deactivated</h2>
          <p className="text-xs text-[#6E584B]">Your employee account is currently inactive. Contact the store Administrator.</p>
          <button type="button" onClick={() => signOut(auth)} className="px-5 py-2.5 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-semibold">
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const pendingCount = pendingOfflineSales.filter((p) => p.syncStatus === 'PENDING').length;
  const failedCount = pendingOfflineSales.filter((p) => p.syncStatus === 'FAILED').length;
  const currentTitle = visibleNavItems.find((i) => i.id === activeTab)?.label || 'POS Billing';

  return (
    <div className="min-h-screen bg-[#FAF6F0] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#24140E] text-[#FAF6F0] border-r border-[#382017] print:hidden">
        <div className="p-5 border-b border-[#FAF6F0]/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#382017] border border-[#C6922C]/50 flex items-center justify-center shrink-0">
            <Store className="w-5 h-5 text-[#C6922C]" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold leading-tight truncate">Dubai Mart</div>
            <div className="text-[11px] text-[#C6922C] truncate">Sweets &amp; Bakers POS</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#C6922C] text-[#24140E]'
                    : 'text-[#FAF6F0]/80 hover:bg-[#382017] hover:text-[#FAF6F0]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#FAF6F0]/10 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-[#FAF6F0] truncate">{user.displayName}</div>
            <div className="text-[11px] text-[#C6922C]">{user.role}</div>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium text-[#FAF6F0]/70 hover:text-[#C6922C]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-[#FAF6F0]/15 hover:bg-[#382017] text-xs font-semibold text-[#FAF6F0]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#24140E] text-[#FAF6F0] h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-[#FAF6F0]/10">
              <span className="font-display font-bold">Dubai Mart POS</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold ${
                      activeTab === item.id ? 'bg-[#C6922C] text-[#24140E]' : 'text-[#FAF6F0]/80'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowPrivacyModal(true);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 mb-2 rounded-lg text-[11px] font-medium text-[#FAF6F0]/75 hover:text-[#C6922C]"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[#FAF6F0]/20 text-xs font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#FFFDF9]/95 backdrop-blur border-b border-[#E6DDD0] px-4 md:px-6 py-3 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E6DDD0] text-[#24140E]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-lg md:text-xl font-bold text-[#24140E] truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <SyncStatusControl
              pendingCount={pendingCount}
              failedCount={failedCount}
              isSyncing={isSyncing}
              onSyncNow={handleSyncNow}
              onOpenQueue={() => isAdmin && setActiveTab('settings')}
            />
            <PWAInstallButton variant="light" />
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto print:hidden">
          {activeTab === 'dashboard' && isAdmin && (
            <DashboardView
              sales={sales}
              saleItems={saleItems}
              expenses={expenses}
              products={products}
              rawMaterials={rawMaterials}
              suppliers={suppliers}
              customers={customers}
              hasCategories={categories.length > 0}
              onSeedCatalog={() => seedStarterBakeryData(user)}
              onNavigate={(tab) => setActiveTab(tab as NavTabId)}
              onReprintSale={handleReprintFromDashboard}
            />
          )}

          {activeTab === 'pos' && (
            <POSView
              user={user}
              products={products}
              categories={categories}
              customers={customers}
              recentSales={sales}
              heldOrders={heldOrders}
              activeRegister={activeRegister}
              settings={settings}
              isOnline={isOnline}
              onRefreshHeldOrders={refreshHeldOrders}
              onRefreshPendingQueue={refreshPendingQueue}
              onPrintReceipt={(receipt) => setReceiptModalData(receipt)}
              onNavigateRegister={() => setActiveTab('register')}
            />
          )}

          {activeTab === 'inventory' && isAdmin && (
            <FinishedInventoryView
              user={user}
              products={products}
              categories={categories}
              stockMovements={stockMovements}
            />
          )}

          {activeTab === 'raw_materials' && isAdmin && (
            <RawMaterialsView
              user={user}
              rawMaterials={rawMaterials}
              suppliers={suppliers}
              stockMovements={stockMovements}
            />
          )}

          {activeTab === 'recipes' && isAdmin && (
            <RecipesProductionView
              user={user}
              products={products}
              rawMaterials={rawMaterials}
              recipes={recipes}
              productionBatches={productionBatches}
            />
          )}

          {activeTab === 'purchases' && isAdmin && (
            <PurchasesSuppliersView
              user={user}
              suppliers={suppliers}
              purchases={purchases}
              purchasePayments={purchasePayments}
              rawMaterials={rawMaterials}
              products={products}
              activeRegister={activeRegister}
            />
          )}

          {activeTab === 'expenses' && isAdmin && (
            <ExpensesView
              user={user}
              expenses={expenses}
              settings={settings}
              activeRegister={activeRegister}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              user={user}
              customers={customers}
              sales={sales}
              activeRegister={activeRegister}
            />
          )}

          {activeTab === 'register' && (
            <CashRegisterView
              user={user}
              activeRegister={activeRegister}
              cashMovements={cashMovements}
              dailyClosings={dailyClosings}
              sales={sales}
              expenses={expenses}
            />
          )}

          {activeTab === 'returns' && isAdmin && (
            <ReturnsView
              user={user}
              sales={sales}
              saleReturns={saleReturns}
              activeRegister={activeRegister}
            />
          )}

          {activeTab === 'reports' && isAdmin && (
            <ReportsView
              sales={sales}
              saleItems={saleItems}
              saleReturns={saleReturns}
              expenses={expenses}
              products={products}
              categories={categories}
              rawMaterials={rawMaterials}
              productionBatches={productionBatches}
              purchases={purchases}
              suppliers={suppliers}
              customers={customers}
              dailyClosings={dailyClosings}
              stockMovements={stockMovements}
              users={usersList}
            />
          )}

          {activeTab === 'settings' && isAdmin && (
            <SettingsUsersView
              user={user}
              settings={settings}
              users={usersList}
              auditLogs={auditLogs}
              pendingOfflineSales={pendingOfflineSales}
              onSyncNow={handleSyncNow}
              onRefreshQueue={refreshPendingQueue}
              onOpenPrivacyPolicy={() => setShowPrivacyModal(true)}
              onPrinterConfigChanged={setSavedPrinter}
            />
          )}
        </main>
      </div>

      {/* Thermal Receipt Print Preview Modal */}
      {receiptModalData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-xl p-5 max-w-md w-full space-y-4 print:border-0 print:p-0 print:max-w-none">
            <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#A87718]" />
                <span className="font-display font-bold text-base">Thermal Receipt Preview</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setReceiptModalData({
                      ...receiptModalData,
                      paperSize: receiptModalData.paperSize === '80mm' ? '58mm' : '80mm',
                    })
                  }
                  className="px-2.5 py-1 rounded border border-[#E6DDD0] text-xs font-semibold"
                >
                  Switch to {receiptModalData.paperSize === '80mm' ? '58mm' : '80mm'}
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptModalData(null)}
                  className="text-xs font-semibold text-[#6E584B]"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="max-h-[65vh] overflow-y-auto print:max-h-none print:overflow-visible">
              <ThermalReceipt receipt={receiptModalData} />
            </div>

            {printFeedback && (
              <div className="rounded-lg bg-[#FAF6F0] border border-[#E6DDD0] px-3 py-2 text-xs text-[#24140E] print:hidden">
                {printFeedback}
              </div>
            )}

            <div className="flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                onClick={() => {
                  setReceiptModalData(null);
                  setPrintFeedback(null);
                }}
                className="flex-1 py-2.5 rounded-lg border border-[#E6DDD0] text-xs font-semibold"
              >
                Done
              </button>
              {isNativeAndroid() && savedPrinter && savedPrinter.type !== 'system' && (
                <button
                  type="button"
                  disabled={directPrinting}
                  onClick={() => handleDirectThermalPrint(receiptModalData)}
                  className="flex-1 py-2.5 rounded-lg bg-[#C6922C] text-[#24140E] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Printer className="w-4 h-4" />
                  {directPrinting ? 'Printing...' : `BT/USB (${receiptModalData.paperSize})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-lg bg-[#24140E] text-[#FAF6F0] text-xs font-bold flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Print ({receiptModalData.paperSize})
              </button>
            </div>
          </div>
        </div>
      )}

      <PrivacyPolicyModal open={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
