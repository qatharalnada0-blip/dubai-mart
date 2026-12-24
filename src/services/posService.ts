import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Transaction,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  enqueueOfflineSale,
  getDeviceId,
  listPendingSalesOffline,
  updatePendingSaleStatus,
  type CartLineItem,
  type PendingOfflineSale,
} from '@/src/lib/offlineDb';
import {
  convertRawToBase,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  generateInvoiceNumber,
  generateSafeId,
  getBaseUnitForRawUnit,
  OWNER_EMAIL,
  toLocalDateString,
  type AppSettings,
  type CashRegister,
  type Customer,
  type Expense,
  type PaymentMethod,
  type PaymentSplit,
  type Product,
  type ProductionBatch,
  type PurchaseItemLine,
  type RawMaterial,
  type RawUnit,
  type Recipe,
  type ReturnItemLine,
  type Sale,
  type SaleItem,
  type SinglePaymentMethod,
  type Supplier,
  type UserProfile,
  type UserRole,
} from '@/src/types/pos';
import type { User } from 'firebase/auth';

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const ref = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Omit<UserProfile, 'id'>;
      return { id: snap.id, ...data };
    }
    const isOwner = firebaseUser.email === OWNER_EMAIL;
    const newUser: Omit<UserProfile, 'id'> = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Staff Member',
      role: isOwner ? 'ADMIN' : 'CASHIER',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newUser);
    return { id: firebaseUser.uid, ...newUser };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  user: UserProfile
): Promise<void> {
  const id = generateSafeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 64),
      entityId: entityId.slice(0, 128),
      details: details.slice(0, 500),
      userId: user.uid,
      userName: user.displayName.slice(0, 100),
      userRole: user.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log skipped:', error);
  }
}

export async function saveSettingsSection<K extends keyof AppSettings>(
  section: K,
  data: AppSettings[K],
  user: UserProfile
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', section), {
      section,
      data,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    await logAudit('UPDATE_SETTINGS', 'settings', section, `Updated ${section} settings`, user);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${section}`);
  }
}

export async function seedStarterBakeryData(user: UserProfile): Promise<void> {
  const batch = writeBatch(db);
  const categoryIds: Record<string, string> = {};

  DEFAULT_CATEGORIES.forEach((name, idx) => {
    const id = `cat_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    categoryIds[name] = id;
    batch.set(doc(db, 'categories', id), {
      name,
      sortOrder: idx + 1,
      active: true,
      createdAt: serverTimestamp(),
    });
  });

  // Seed default settings sections
  (Object.keys(DEFAULT_SETTINGS) as Array<keyof AppSettings>).forEach((section) => {
    batch.set(doc(db, 'settings', section), {
      section,
      data: DEFAULT_SETTINGS[section],
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  });

  // Seed starter supplier
  const supplierId = 'sup_al_rehman_dairy';
  batch.set(doc(db, 'suppliers', supplierId), {
    name: 'Al-Rehman Flour & Dairy Traders',
    phone: '+92 300 4128901',
    email: 'orders@alrehmanfoods.pk',
    address: 'Grain & Dairy Market, Lahore',
    totalPurchases: 0,
    totalPaid: 0,
    balance: 0,
    notes: 'Primary wholesale supplier for flour, sugar, butter, and dairy.',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Seed essential raw materials
  const rawMaterialsData: Array<{
    id: string;
    name: string;
    sku: string;
    purchaseQty: number;
    purchaseUnit: RawUnit;
    purchasePrice: number;
    currentStockBase: number;
    minStockBase: number;
  }> = [
    { id: 'raw_flour', name: 'Fine Baking Flour (Maida)', sku: 'RM-FLR-01', purchaseQty: 50, purchaseUnit: 'kg', purchasePrice: 9000, currentStockBase: 50000, minStockBase: 10000 },
    { id: 'raw_sugar', name: 'Refined Castor Sugar', sku: 'RM-SUG-02', purchaseQty: 50, purchaseUnit: 'kg', purchasePrice: 7500, currentStockBase: 40000, minStockBase: 8000 },
    { id: 'raw_eggs', name: 'Farm Fresh Eggs', sku: 'RM-EGG-03', purchaseQty: 30, purchaseUnit: 'piece', purchasePrice: 960, currentStockBase: 180, minStockBase: 36 },
    { id: 'raw_chocolate', name: 'Dark Couverture Chocolate', sku: 'RM-CHC-04', purchaseQty: 5, purchaseUnit: 'kg', purchasePrice: 12500, currentStockBase: 5000, minStockBase: 1000 },
    { id: 'raw_cream', name: 'Dairy Whipping Cream', sku: 'RM-CRM-05', purchaseQty: 10, purchaseUnit: 'kg', purchasePrice: 9500, currentStockBase: 10000, minStockBase: 2000 },
    { id: 'raw_butter', name: 'Unsalted Cultured Butter', sku: 'RM-BTR-06', purchaseQty: 10, purchaseUnit: 'kg', purchasePrice: 18000, currentStockBase: 8000, minStockBase: 2000 },
  ];

  rawMaterialsData.forEach((rm) => {
    const baseUnit = getBaseUnitForRawUnit(rm.purchaseUnit);
    const baseQty = convertRawToBase(rm.purchaseQty, rm.purchaseUnit);
    const costPerBaseUnit = baseQty > 0 ? rm.purchasePrice / baseQty : 0;
    batch.set(doc(db, 'rawMaterials', rm.id), {
      name: rm.name,
      sku: rm.sku,
      supplierId,
      supplierName: 'Al-Rehman Flour & Dairy Traders',
      purchaseQty: rm.purchaseQty,
      purchaseUnit: rm.purchaseUnit,
      purchasePrice: rm.purchasePrice,
      baseUnit,
      currentStockBase: rm.currentStockBase,
      minStockBase: rm.minStockBase,
      costPerBaseUnit,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // Seed starter finished products with our generated images
  const productsSeed: Array<{
    id: string;
    name: string;
    sku: string;
    barcode: string;
    category: string;
    imageUrl: string;
    purchaseCost: number;
    sellingPrice: number;
    currentStock: number;
    minStock: number;
    unit: 'piece' | 'kg' | 'g' | 'box' | 'packet';
    hasRecipe: boolean;
    description: string;
  }> = [
    {
      id: 'prod_choc_fudge_cake',
      name: 'Belgian Chocolate Fudge Cake',
      sku: 'DM-CAK-101',
      barcode: '89610010101',
      category: 'Cakes',
      imageUrl: '/src/assets/images/bakery_chocolate_cake_1797362684910.jpg',
      purchaseCost: 923,
      sellingPrice: 2200,
      currentStock: 12,
      minStock: 3,
      unit: 'piece',
      hasRecipe: true,
      description: 'Three-layer dark chocolate sponge with rich ganache and gold leaf.',
    },
    {
      id: 'prod_caramel_bday_cake',
      name: 'Salted Caramel Celebration Cake',
      sku: 'DM-BDY-102',
      barcode: '89610010102',
      category: 'Birthday Cakes',
      imageUrl: '/src/assets/images/bakery_birthday_cake_1797362686618.jpg',
      purchaseCost: 1350,
      sellingPrice: 3200,
      currentStock: 6,
      minStock: 2,
      unit: 'piece',
      hasRecipe: false,
      description: 'Two-tier vanilla cream birthday cake with caramel drip and macarons.',
    },
    {
      id: 'prod_gulab_jamun_sweets',
      name: 'Pistachio Gulab Jamun & Barfi',
      sku: 'DM-SWT-201',
      barcode: '89610010201',
      category: 'Sweets',
      imageUrl: '/src/assets/images/bakery_gulab_jamun_1797362685394.jpg',
      purchaseCost: 780,
      sellingPrice: 1450,
      currentStock: 25,
      minStock: 5,
      unit: 'kg',
      hasRecipe: false,
      description: 'Traditional warm saffron gulab jamun and khoya pistachio barfi sold per kg.',
    },
    {
      id: 'prod_butter_croissant',
      name: 'French Butter Croissant',
      sku: 'DM-PST-301',
      barcode: '89610010301',
      category: 'Pastries',
      imageUrl: '/src/assets/images/bakery_butter_croissant_1797362685424.jpg',
      purchaseCost: 140,
      sellingPrice: 320,
      currentStock: 30,
      minStock: 8,
      unit: 'piece',
      hasRecipe: false,
      description: 'Laminated pure butter flaky croissant baked fresh every morning.',
    },
    {
      id: 'prod_almond_biscuits',
      name: 'Almond Nan Khatai Box',
      sku: 'DM-BSC-401',
      barcode: '89610010401',
      category: 'Biscuits',
      imageUrl: '/src/assets/images/bakery_almond_biscuits_1797362685838.jpg',
      purchaseCost: 420,
      sellingPrice: 880,
      currentStock: 18,
      minStock: 4,
      unit: 'box',
      hasRecipe: false,
      description: 'Assorted artisanal almond and butter bakery biscuits (500g box).',
    },
  ];

  productsSeed.forEach((p) => {
    batch.set(doc(db, 'products', p.id), {
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      categoryId: categoryIds[p.category],
      categoryName: p.category,
      imageUrl: p.imageUrl,
      purchaseCost: p.purchaseCost,
      sellingPrice: p.sellingPrice,
      currentStock: p.currentStock,
      minStock: p.minStock,
      unit: p.unit,
      description: p.description,
      hasRecipe: p.hasRecipe,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'finishedInventory', p.id), {
      productId: p.id,
      productName: p.name,
      quantity: p.currentStock,
      unitCost: p.purchaseCost,
      totalValue: Number((p.currentStock * p.purchaseCost).toFixed(2)),
      updatedAt: serverTimestamp(),
    });
  });

  // Seed Chocolate Cake Recipe matching prompt example
  const recipeTotalCost =
    500 * (9000 / 50000) +
    250 * (7500 / 50000) +
    4 * (960 / 30) +
    200 * (12500 / 5000) +
    300 * (9500 / 10000);

  batch.set(doc(db, 'recipes', 'rec_choc_fudge_cake'), {
    productId: 'prod_choc_fudge_cake',
    productName: 'Belgian Chocolate Fudge Cake',
    yieldQty: 1,
    yieldUnit: 'piece',
    ingredients: [
      { materialId: 'raw_flour', materialName: 'Fine Baking Flour (Maida)', qty: 500, unit: 'g', baseQty: 500, cost: 90 },
      { materialId: 'raw_sugar', materialName: 'Refined Castor Sugar', qty: 250, unit: 'g', baseQty: 250, cost: 37.5 },
      { materialId: 'raw_eggs', materialName: 'Farm Fresh Eggs', qty: 4, unit: 'piece', baseQty: 4, cost: 128 },
      { materialId: 'raw_chocolate', materialName: 'Dark Couverture Chocolate', qty: 200, unit: 'g', baseQty: 200, cost: 500 },
      { materialId: 'raw_cream', materialName: 'Dairy Whipping Cream', qty: 300, unit: 'g', baseQty: 300, cost: 285 },
    ],
    totalBatchCost: Number(recipeTotalCost.toFixed(2)),
    costPerUnit: Number(recipeTotalCost.toFixed(2)),
    notes: 'Standard signature 2-pound chocolate fudge sponge recipe.',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAudit('SEED_CATALOG', 'system', 'starter_catalog', 'Initialized starter bakery categories, raw materials, products, and recipe', user);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'starter_catalog');
  }
}

export async function createCategory(name: string, sortOrder: number, user: UserProfile): Promise<string> {
  const id = generateSafeId('cat');
  try {
    await setDoc(doc(db, 'categories', id), {
      name: name.trim().slice(0, 80),
      sortOrder,
      active: true,
      createdAt: serverTimestamp(),
    });
    await logAudit('CREATE_CATEGORY', 'categories', id, `Created category ${name}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
  }
}

export async function saveProduct(
  productData: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  user: UserProfile
): Promise<string> {
  const id = existingId || generateSafeId('prod');
  const prodRef = doc(db, 'products', id);
  const invRef = doc(db, 'finishedInventory', id);

  try {
    await runTransaction(db, async (tx: Transaction) => {
      const prevSnap = await tx.get(prodRef);
      const prevStock = prevSnap.exists() ? Number((prevSnap.data() as Product).currentStock || 0) : 0;
      const stockDelta = Number((productData.currentStock - prevStock).toFixed(4));

      const payload = {
        name: productData.name.trim().slice(0, 120),
        sku: productData.sku.trim().slice(0, 64),
        ...(productData.barcode ? { barcode: productData.barcode.trim().slice(0, 64) } : {}),
        categoryId: productData.categoryId,
        categoryName: productData.categoryName.slice(0, 80),
        ...(productData.imageUrl ? { imageUrl: productData.imageUrl.slice(0, 1000) } : {}),
        purchaseCost: Number(productData.purchaseCost),
        sellingPrice: Number(productData.sellingPrice),
        currentStock: Number(productData.currentStock),
        minStock: Number(productData.minStock),
        unit: productData.unit,
        ...(productData.expiryDate ? { expiryDate: productData.expiryDate.slice(0, 32) } : {}),
        ...(productData.description ? { description: productData.description.slice(0, 500) } : {}),
        hasRecipe: Boolean(productData.hasRecipe),
        active: Boolean(productData.active),
        createdAt: prevSnap.exists() ? prevSnap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(prodRef, payload);
      tx.set(invRef, {
        productId: id,
        productName: payload.name,
        quantity: payload.currentStock,
        unitCost: payload.purchaseCost,
        totalValue: Number((payload.currentStock * payload.purchaseCost).toFixed(2)),
        updatedAt: serverTimestamp(),
      });

      if (stockDelta !== 0) {
        const movId = generateSafeId('mov');
        tx.set(doc(db, 'stockMovements', movId), {
          itemType: 'finished',
          itemId: id,
          itemName: payload.name,
          movementType: 'ADJUSTMENT',
          quantityDelta: stockDelta,
          unit: payload.unit,
          unitCost: payload.purchaseCost,
          referenceId: id,
          notes: prevSnap.exists() ? 'Manual finished stock adjustment' : 'Opening product stock',
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    });

    await logAudit(existingId ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT', 'products', id, `${existingId ? 'Updated' : 'Created'} product ${productData.name}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
  }
}

export async function saveRawMaterial(
  data: {
    name: string;
    sku: string;
    supplierId?: string;
    supplierName?: string;
    purchaseQty: number;
    purchaseUnit: RawUnit;
    purchasePrice: number;
    currentStockBase: number;
    minStockBase: number;
    expiryDate?: string;
    active: boolean;
  },
  existingId: string | null,
  user: UserProfile
): Promise<string> {
  const id = existingId || generateSafeId('raw');
  const ref = doc(db, 'rawMaterials', id);
  const baseUnit = getBaseUnitForRawUnit(data.purchaseUnit);
  const purchaseBaseQty = convertRawToBase(Math.max(0.0001, data.purchaseQty), data.purchaseUnit);
  const costPerBaseUnit = purchaseBaseQty > 0 ? Number((data.purchasePrice / purchaseBaseQty).toFixed(6)) : 0;

  try {
    await runTransaction(db, async (tx: Transaction) => {
      const prevSnap = await tx.get(ref);
      const prevBase = prevSnap.exists() ? Number((prevSnap.data() as RawMaterial).currentStockBase || 0) : 0;
      const delta = Number((data.currentStockBase - prevBase).toFixed(4));

      tx.set(ref, {
        name: data.name.trim().slice(0, 120),
        sku: data.sku.trim().slice(0, 64),
        ...(data.supplierId ? { supplierId: data.supplierId } : {}),
        ...(data.supplierName ? { supplierName: data.supplierName.slice(0, 120) } : {}),
        purchaseQty: Number(data.purchaseQty),
        purchaseUnit: data.purchaseUnit,
        purchasePrice: Number(data.purchasePrice),
        baseUnit,
        currentStockBase: Number(data.currentStockBase),
        minStockBase: Number(data.minStockBase),
        costPerBaseUnit,
        ...(data.expiryDate ? { expiryDate: data.expiryDate.slice(0, 32) } : {}),
        active: Boolean(data.active),
        createdAt: prevSnap.exists() ? prevSnap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (delta !== 0) {
        const movId = generateSafeId('mov');
        tx.set(doc(db, 'stockMovements', movId), {
          itemType: 'raw',
          itemId: id,
          itemName: data.name.trim().slice(0, 120),
          movementType: 'ADJUSTMENT',
          quantityDelta: delta,
          unit: baseUnit,
          unitCost: costPerBaseUnit,
          referenceId: id,
          notes: prevSnap.exists() ? 'Raw material stock adjustment' : 'Initial raw material stock',
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    });
    await logAudit(existingId ? 'UPDATE_RAW_MATERIAL' : 'CREATE_RAW_MATERIAL', 'rawMaterials', id, `${existingId ? 'Updated' : 'Created'} raw material ${data.name}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rawMaterials/${id}`);
  }
}

export async function saveRecipe(
  recipe: Omit<Recipe, 'id' | 'updatedAt'>,
  existingId: string | null,
  user: UserProfile
): Promise<string> {
  const id = existingId || generateSafeId('rec');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'recipes', id), {
      productId: recipe.productId,
      productName: recipe.productName.slice(0, 120),
      yieldQty: Number(recipe.yieldQty),
      yieldUnit: recipe.yieldUnit,
      ingredients: recipe.ingredients,
      totalBatchCost: Number(recipe.totalBatchCost.toFixed(2)),
      costPerUnit: Number(recipe.costPerUnit.toFixed(2)),
      ...(recipe.notes ? { notes: recipe.notes.slice(0, 400) } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'products', recipe.productId), {
      hasRecipe: true,
      purchaseCost: Number(recipe.costPerUnit.toFixed(2)),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logAudit('SAVE_RECIPE', 'recipes', id, `Saved recipe for ${recipe.productName}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `recipes/${id}`);
  }
}

export async function recordProductionBatch(
  params: {
    recipe: Recipe;
    producedQty: number;
    wastageQty: number;
    damagedQty: number;
    productionDate: string;
    notes?: string;
  },
  user: UserProfile
): Promise<ProductionBatch> {
  const batchId = generateSafeId('bat');
  const batchNumber = generateInvoiceNumber('BCH');
  const multiplier = params.producedQty / Math.max(0.0001, params.recipe.yieldQty);
  const sellableQty = Math.max(0, Number((params.producedQty - params.wastageQty - params.damagedQty).toFixed(4)));

  try {
    let computedTotalCost = 0;
    let computedCostPerUnit = params.recipe.costPerUnit;

    await runTransaction(db, async (tx: Transaction) => {
      // 1. Read all raw materials & finished product FIRST (Firestore transaction rule: all reads before writes)
      const rawRefs = params.recipe.ingredients.map((ing) => doc(db, 'rawMaterials', ing.materialId));
      const rawSnaps = await Promise.all(rawRefs.map((ref) => tx.get(ref)));
      const prodRef = doc(db, 'products', params.recipe.productId);
      const prodSnap = await tx.get(prodRef);
      const invRef = doc(db, 'finishedInventory', params.recipe.productId);
      const invSnap = await tx.get(invRef);

      if (!prodSnap.exists()) {
        throw new Error(`Finished product "${params.recipe.productName}" not found.`);
      }

      // 2. Validate & compute ingredient deductions
      const deductions: Array<{
        ref: ReturnType<typeof doc>;
        name: string;
        baseUnit: string;
        newBase: number;
        usedBase: number;
        unitCost: number;
      }> = [];

      for (let i = 0; i < params.recipe.ingredients.length; i++) {
        const ing = params.recipe.ingredients[i];
        const snap = rawSnaps[i];
        if (!snap.exists()) {
          throw new Error(`Raw material "${ing.materialName}" not found.`);
        }
        const rm = snap.data() as RawMaterial;
        const neededBase = Number((ing.baseQty * multiplier).toFixed(4));
        if (rm.currentStockBase < neededBase) {
          throw new Error(
            `Insufficient raw material "${rm.name}". Required: ${neededBase} ${rm.baseUnit}, Available: ${rm.currentStockBase} ${rm.baseUnit}`
          );
        }
        const lineCost = neededBase * rm.costPerBaseUnit;
        computedTotalCost += lineCost;
        deductions.push({
          ref: rawRefs[i],
          name: rm.name,
          baseUnit: rm.baseUnit,
          newBase: Number((rm.currentStockBase - neededBase).toFixed(4)),
          usedBase: neededBase,
          unitCost: rm.costPerBaseUnit,
        });
      }

      computedTotalCost = Number(computedTotalCost.toFixed(2));
      computedCostPerUnit = sellableQty > 0 ? Number((computedTotalCost / sellableQty).toFixed(2)) : Number((computedTotalCost / params.producedQty).toFixed(2));

      // 3. Deduct raw materials & write PRODUCTION_OUT stock movements
      for (const d of deductions) {
        tx.update(d.ref, {
          currentStockBase: d.newBase,
          updatedAt: serverTimestamp(),
        });
        const movId = generateSafeId('mov');
        tx.set(doc(db, 'stockMovements', movId), {
          itemType: 'raw',
          itemId: d.ref.id,
          itemName: d.name,
          movementType: 'PRODUCTION_OUT',
          quantityDelta: -d.usedBase,
          unit: d.baseUnit,
          unitCost: d.unitCost,
          referenceId: batchId,
          notes: `Production Batch ${batchNumber} (${params.recipe.productName})`,
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      // 4. Update finished product with weighted-average unit cost & sellable quantity
      const prevProd = prodSnap.data() as Product;
      const prevQty = Math.max(0, Number(prevProd.currentStock || 0));
      const prevCost = Math.max(0, Number(prevProd.purchaseCost || 0));
      const newQty = Number((prevQty + sellableQty).toFixed(4));
      const weightedCost =
        newQty > 0
          ? Number((((prevQty * prevCost) + computedTotalCost) / newQty).toFixed(2))
          : computedCostPerUnit;

      tx.update(prodRef, {
        currentStock: newQty,
        purchaseCost: weightedCost,
        updatedAt: serverTimestamp(),
      });

      if (invSnap.exists()) {
        tx.update(invRef, {
          quantity: newQty,
          unitCost: weightedCost,
          totalValue: Number((newQty * weightedCost).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(invRef, {
          productId: params.recipe.productId,
          productName: params.recipe.productName,
          quantity: newQty,
          unitCost: weightedCost,
          totalValue: Number((newQty * weightedCost).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Log finished PRODUCTION_IN & optional WASTAGE movements
      if (sellableQty > 0) {
        tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
          itemType: 'finished',
          itemId: params.recipe.productId,
          itemName: params.recipe.productName,
          movementType: 'PRODUCTION_IN',
          quantityDelta: sellableQty,
          unit: prevProd.unit,
          unitCost: computedCostPerUnit,
          referenceId: batchId,
          notes: `Batch ${batchNumber} produced`,
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      const totalLost = Number((params.wastageQty + params.damagedQty).toFixed(4));
      if (totalLost > 0) {
        tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
          itemType: 'finished',
          itemId: params.recipe.productId,
          itemName: params.recipe.productName,
          movementType: 'WASTAGE',
          quantityDelta: -totalLost,
          unit: prevProd.unit,
          unitCost: computedCostPerUnit,
          referenceId: batchId,
          notes: `Batch ${batchNumber} wastage (${params.wastageQty}) + damaged (${params.damagedQty})`,
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      // 6. Save production batch record
      tx.set(doc(db, 'productionBatches', batchId), {
        batchNumber,
        productId: params.recipe.productId,
        productName: params.recipe.productName,
        recipeId: params.recipe.id,
        producedQty: Number(params.producedQty),
        wastageQty: Number(params.wastageQty),
        damagedQty: Number(params.damagedQty),
        sellableQty,
        totalCost: computedTotalCost,
        costPerUnit: computedCostPerUnit,
        productionDate: params.productionDate,
        ...(params.notes ? { notes: params.notes.slice(0, 400) } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    });

    await logAudit('PRODUCTION_BATCH', 'productionBatches', batchId, `Produced ${sellableQty} sellable units of ${params.recipe.productName}`, user);

    return {
      id: batchId,
      batchNumber,
      productId: params.recipe.productId,
      productName: params.recipe.productName,
      recipeId: params.recipe.id,
      producedQty: params.producedQty,
      wastageQty: params.wastageQty,
      damagedQty: params.damagedQty,
      sellableQty,
      totalCost: computedTotalCost,
      costPerUnit: computedCostPerUnit,
      productionDate: params.productionDate,
      notes: params.notes,
      createdBy: user.uid,
    };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `productionBatches/${batchId}`);
  }
}

export interface CheckoutPayload {
  items: CartLineItem[];
  subtotal: number;
  itemDiscountTotal: number;
  orderDiscount: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  payments: PaymentSplit[];
  amountReceived: number;
  changeGiven: number;
  creditAmount: number;
  customerId?: string;
  customerName?: string;
  notes?: string;
  registerId?: string;
  idempotencyKey?: string;
  invoiceNumber?: string;
  clientCreatedAt?: string;
}

export async function completeSale(
  payload: CheckoutPayload,
  user: UserProfile,
  isOnline: boolean
): Promise<{ sale: Sale; offlineQueued: boolean }> {
  const idempotencyKey = payload.idempotencyKey || generateSafeId('idem');
  const invoiceNumber = payload.invoiceNumber || generateInvoiceNumber('DM');
  const saleId = generateSafeId('sale');
  const clientCreatedAt = payload.clientCreatedAt || new Date().toISOString();

  const totalCogs = Number(
    payload.items.reduce((sum, item) => sum + item.unitCost * item.qty, 0).toFixed(2)
  );
  const netSalesBeforeTax = Math.max(0, payload.grandTotal - payload.taxAmount);
  const grossProfit = Number((netSalesBeforeTax - totalCogs).toFixed(2));

  if (!isOnline) {
    const offlineSale: PendingOfflineSale = {
      id: idempotencyKey,
      idempotencyKey,
      invoiceNumber,
      cashierId: user.uid,
      cashierName: user.displayName,
      customerId: payload.customerId,
      customerName: payload.customerName,
      items: payload.items,
      subtotal: payload.subtotal,
      itemDiscountTotal: payload.itemDiscountTotal,
      orderDiscount: payload.orderDiscount,
      taxAmount: payload.taxAmount,
      grandTotal: payload.grandTotal,
      totalCogs,
      grossProfit,
      paymentMethod: payload.paymentMethod,
      payments: payload.payments,
      amountReceived: payload.amountReceived,
      changeGiven: payload.changeGiven,
      creditAmount: payload.creditAmount,
      notes: payload.notes,
      registerId: payload.registerId,
      clientCreatedAt,
      syncStatus: 'PENDING',
      retryCount: 0,
    };
    await enqueueOfflineSale(offlineSale);
    return {
      offlineQueued: true,
      sale: {
        id: idempotencyKey,
        invoiceNumber,
        idempotencyKey,
        cashierId: user.uid,
        cashierName: user.displayName,
        customerId: payload.customerId,
        customerName: payload.customerName,
        subtotal: payload.subtotal,
        itemDiscountTotal: payload.itemDiscountTotal,
        orderDiscount: payload.orderDiscount,
        taxAmount: payload.taxAmount,
        grandTotal: payload.grandTotal,
        totalCogs,
        grossProfit,
        paymentMethod: payload.paymentMethod,
        payments: payload.payments,
        amountReceived: payload.amountReceived,
        changeGiven: payload.changeGiven,
        creditAmount: payload.creditAmount,
        status: 'COMPLETED',
        notes: payload.notes,
        registerId: payload.registerId,
        clientCreatedAt,
        createdAt: clientCreatedAt,
      },
    };
  }

  const deviceId = await getDeviceId();
  const syncDocRef = doc(db, 'syncQueue', idempotencyKey);

  try {
    let duplicateDetected = false;
    await runTransaction(db, async (tx: Transaction) => {
      // 1. Idempotency check inside atomic transaction
      const syncSnap = await tx.get(syncDocRef);
      if (syncSnap.exists()) {
        duplicateDetected = true;
        return;
      }

      // 2. Read all products & finishedInventory & optional customer
      const prodRefs = payload.items.map((item) => doc(db, 'products', item.productId));
      const invRefs = payload.items.map((item) => doc(db, 'finishedInventory', item.productId));
      const prodSnaps = await Promise.all(prodRefs.map((ref) => tx.get(ref)));
      const invSnaps = await Promise.all(invRefs.map((ref) => tx.get(ref)));
      const custRef = payload.customerId ? doc(db, 'customers', payload.customerId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      let actualCogs = 0;
      const updatedItems = payload.items.map((item, idx) => {
        const pSnap = prodSnaps[idx];
        if (!pSnap.exists()) {
          throw new Error(`Product "${item.productName}" no longer exists.`);
        }
        const prod = pSnap.data() as Product;
        const unitCost = Number(prod.purchaseCost || item.unitCost || 0);
        actualCogs += unitCost * item.qty;
        return {
          ...item,
          unitCost,
          prevStock: Number(prod.currentStock || 0),
          newStock: Math.max(0, Number((Number(prod.currentStock || 0) - item.qty).toFixed(4))),
        };
      });

      actualCogs = Number(actualCogs.toFixed(2));
      const actualGrossProfit = Number((netSalesBeforeTax - actualCogs).toFixed(2));

      // 3. Write Sale Document
      tx.set(doc(db, 'sales', saleId), {
        invoiceNumber,
        idempotencyKey,
        cashierId: user.uid,
        cashierName: user.displayName.slice(0, 100),
        ...(payload.customerId ? { customerId: payload.customerId } : {}),
        ...(payload.customerName ? { customerName: payload.customerName.slice(0, 120) } : {}),
        subtotal: Number(payload.subtotal.toFixed(2)),
        itemDiscountTotal: Number(payload.itemDiscountTotal.toFixed(2)),
        orderDiscount: Number(payload.orderDiscount.toFixed(2)),
        taxAmount: Number(payload.taxAmount.toFixed(2)),
        grandTotal: Number(payload.grandTotal.toFixed(2)),
        totalCogs: actualCogs,
        grossProfit: actualGrossProfit,
        paymentMethod: payload.paymentMethod,
        payments: payload.payments,
        amountReceived: Number(payload.amountReceived.toFixed(2)),
        changeGiven: Number(payload.changeGiven.toFixed(2)),
        creditAmount: Number(payload.creditAmount.toFixed(2)),
        status: 'COMPLETED',
        ...(payload.notes ? { notes: payload.notes.slice(0, 400) } : {}),
        ...(payload.registerId ? { registerId: payload.registerId } : {}),
        clientCreatedAt,
        createdAt: serverTimestamp(),
      });

      // 4. Write SaleItems + Deduct Finished Product Stock + Write StockMovement
      updatedItems.forEach((item, idx) => {
        const saleItemId = generateSafeId('si');
        tx.set(doc(db, 'saleItems', saleItemId), {
          saleId,
          invoiceNumber,
          cashierId: user.uid,
          productId: item.productId,
          productName: item.productName.slice(0, 120),
          categoryName: item.categoryName.slice(0, 80),
          qty: Number(item.qty),
          unit: item.unit,
          unitPrice: Number(item.unitPrice),
          unitCost: Number(item.unitCost),
          discount: Number(item.discount),
          lineTotal: Number(item.lineTotal),
          returnedQty: 0,
          createdAt: serverTimestamp(),
        });

        tx.update(prodRefs[idx], {
          currentStock: item.newStock,
          updatedAt: serverTimestamp(),
        });

        if (invSnaps[idx].exists()) {
          tx.update(invRefs[idx], {
            quantity: item.newStock,
            totalValue: Number((item.newStock * item.unitCost).toFixed(2)),
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
          itemType: 'finished',
          itemId: item.productId,
          itemName: item.productName.slice(0, 120),
          movementType: 'SALE',
          quantityDelta: -Number(item.qty),
          unit: item.unit,
          unitCost: Number(item.unitCost),
          referenceId: saleId,
          notes: `Sale Invoice ${invoiceNumber}`,
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      });

      // 5. Cash Movement if Cash payment > 0 and registerId is open
      const cashTendered = payload.payments
        .filter((p) => p.method === 'CASH')
        .reduce((s, p) => s + p.amount, 0);
      const netCashIntoDrawer = Math.max(0, Number((cashTendered - payload.changeGiven).toFixed(2)));
      if (netCashIntoDrawer > 0 && payload.registerId) {
        tx.set(doc(db, 'cashMovements', generateSafeId('cm')), {
          registerId: payload.registerId,
          type: 'SALE',
          amount: netCashIntoDrawer,
          description: `Cash Sale ${invoiceNumber}`,
          referenceId: saleId,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      // 6. Customer totals & credit balance
      if (custRef && custSnap?.exists()) {
        const cust = custSnap.data() as Customer;
        const nextTotal = Number((Number(cust.totalPurchases || 0) + payload.grandTotal).toFixed(2));
        const nextBalance = Number((Number(cust.outstandingBalance || 0) + payload.creditAmount).toFixed(2));
        if (payload.creditAmount > 0 && user.role === 'ADMIN') {
          tx.update(custRef, {
            totalPurchases: nextTotal,
            outstandingBalance: nextBalance,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(custRef, {
            totalPurchases: nextTotal,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 7. Record Idempotency Sentinel
      tx.set(syncDocRef, {
        idempotencyKey,
        deviceId,
        operationType: 'POS_SALE',
        status: 'SYNCED',
        syncedAt: serverTimestamp(),
        createdBy: user.uid,
      });
    });

    if (duplicateDetected) {
      // Idempotency guard prevented duplicate transaction
      const existingQuery = query(
        collection(db, 'sales'),
        where('idempotencyKey', '==', idempotencyKey),
        limit(1)
      );
      const snap = await getDocs(existingQuery);
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        return {
          offlineQueued: false,
          sale: { id: docSnap.id, ...(docSnap.data() as Omit<Sale, 'id'>) },
        };
      }
    }

    return {
      offlineQueued: false,
      sale: {
        id: saleId,
        invoiceNumber,
        idempotencyKey,
        cashierId: user.uid,
        cashierName: user.displayName,
        customerId: payload.customerId,
        customerName: payload.customerName,
        subtotal: payload.subtotal,
        itemDiscountTotal: payload.itemDiscountTotal,
        orderDiscount: payload.orderDiscount,
        taxAmount: payload.taxAmount,
        grandTotal: payload.grandTotal,
        totalCogs,
        grossProfit,
        paymentMethod: payload.paymentMethod,
        payments: payload.payments,
        amountReceived: payload.amountReceived,
        changeGiven: payload.changeGiven,
        creditAmount: payload.creditAmount,
        status: 'COMPLETED',
        notes: payload.notes,
        registerId: payload.registerId,
        clientCreatedAt,
        createdAt: new Date(),
      },
    };
  } catch (error) {
    // If network unexpectedly dropped mid-request, queue offline safely
    if (error instanceof Error && (error.message.includes('network') || error.message.includes('offline') || !navigator.onLine)) {
      return completeSale(payload, user, false);
    }
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function syncPendingOfflineSales(user: UserProfile): Promise<{ synced: number; failed: number }> {
  if (!navigator.onLine) return { synced: 0, failed: 0 };
  const pending = await listPendingSalesOffline();
  const toProcess = pending.filter((s) => s.syncStatus === 'PENDING' || s.syncStatus === 'FAILED');
  let synced = 0;
  let failed = 0;

  for (const item of toProcess) {
    try {
      await completeSale(
        {
          items: item.items,
          subtotal: item.subtotal,
          itemDiscountTotal: item.itemDiscountTotal,
          orderDiscount: item.orderDiscount,
          taxAmount: item.taxAmount,
          grandTotal: item.grandTotal,
          paymentMethod: item.paymentMethod,
          payments: item.payments,
          amountReceived: item.amountReceived,
          changeGiven: item.changeGiven,
          creditAmount: item.creditAmount,
          customerId: item.customerId,
          customerName: item.customerName,
          notes: item.notes,
          registerId: item.registerId,
          idempotencyKey: item.idempotencyKey,
          invoiceNumber: item.invoiceNumber,
          clientCreatedAt: item.clientCreatedAt,
        },
        user,
        true
      );
      await updatePendingSaleStatus(item.id, 'SYNCED');
      synced++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      await updatePendingSaleStatus(item.id, 'FAILED', msg);
      failed++;
    }
  }
  return { synced, failed };
}

export async function saveSupplier(
  data: Omit<Supplier, 'id' | 'totalPurchases' | 'totalPaid' | 'balance' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  user: UserProfile
): Promise<string> {
  const id = existingId || generateSafeId('sup');
  const ref = doc(db, 'suppliers', id);
  try {
    await runTransaction(db, async (tx: Transaction) => {
      const prev = await tx.get(ref);
      const prevData = prev.exists() ? (prev.data() as Supplier) : null;
      tx.set(ref, {
        name: data.name.trim().slice(0, 120),
        phone: data.phone.trim().slice(0, 40),
        ...(data.email ? { email: data.email.trim().slice(0, 120) } : {}),
        ...(data.address ? { address: data.address.trim().slice(0, 300) } : {}),
        ...(data.notes ? { notes: data.notes.trim().slice(0, 400) } : {}),
        totalPurchases: prevData ? prevData.totalPurchases : 0,
        totalPaid: prevData ? prevData.totalPaid : 0,
        balance: prevData ? prevData.balance : 0,
        active: data.active,
        createdAt: prevData ? prevData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await logAudit(existingId ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER', 'suppliers', id, `${existingId ? 'Updated' : 'Created'} supplier ${data.name}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `suppliers/${id}`);
  }
}

export async function createPurchaseInvoice(
  params: {
    supplierId: string;
    supplierName: string;
    items: PurchaseItemLine[];
    paidAmount: number;
    paymentMethod: SinglePaymentMethod;
    purchaseDate: string;
    notes?: string;
    registerId?: string;
  },
  user: UserProfile
): Promise<string> {
  const purchaseId = generateSafeId('pur');
  const invoiceNumber = generateInvoiceNumber('PUR');
  const totalAmount = Number(params.items.reduce((s, i) => s + i.lineTotal, 0).toFixed(2));
  const paidAmount = Math.min(totalAmount, Math.max(0, Number(params.paidAmount.toFixed(2))));
  const remainingBalance = Number((totalAmount - paidAmount).toFixed(2));
  const paymentStatus = remainingBalance === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

  try {
    await runTransaction(db, async (tx: Transaction) => {
      const supRef = doc(db, 'suppliers', params.supplierId);
      const supSnap = await tx.get(supRef);
      if (!supSnap.exists()) throw new Error('Supplier not found');

      const itemRefs = params.items.map((line) =>
        doc(db, line.itemType === 'raw' ? 'rawMaterials' : 'products', line.itemId)
      );
      const invRefs = params.items.map((line) =>
        line.itemType === 'finished' ? doc(db, 'finishedInventory', line.itemId) : null
      );
      const itemSnaps = await Promise.all(itemRefs.map((ref) => tx.get(ref)));
      const invSnaps = await Promise.all(invRefs.map((ref) => (ref ? tx.get(ref) : Promise.resolve(null))));

      for (let i = 0; i < params.items.length; i++) {
        const line = params.items[i];
        const snap = itemSnaps[i];
        if (!snap.exists()) throw new Error(`Item "${line.itemName}" not found`);

        if (line.itemType === 'raw') {
          const rm = snap.data() as RawMaterial;
          const addedBase = convertRawToBase(line.qty, line.unit as RawUnit);
          const prevBase = Math.max(0, Number(rm.currentStockBase || 0));
          const prevValue = prevBase * Number(rm.costPerBaseUnit || 0);
          const newBase = Number((prevBase + addedBase).toFixed(4));
          const newWeightedCost = newBase > 0 ? Number(((prevValue + line.lineTotal) / newBase).toFixed(6)) : rm.costPerBaseUnit;

          tx.update(itemRefs[i], {
            currentStockBase: newBase,
            costPerBaseUnit: newWeightedCost,
            purchasePrice: line.unitPrice,
            purchaseQty: line.qty,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
            itemType: 'raw',
            itemId: line.itemId,
            itemName: line.itemName.slice(0, 120),
            movementType: 'PURCHASE_IN',
            quantityDelta: addedBase,
            unit: rm.baseUnit,
            unitCost: newWeightedCost,
            referenceId: purchaseId,
            notes: `Purchase ${invoiceNumber} (${line.qty} ${line.unit})`,
            performedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        } else {
          const prod = snap.data() as Product;
          const prevQty = Math.max(0, Number(prod.currentStock || 0));
          const prevVal = prevQty * Number(prod.purchaseCost || 0);
          const newQty = Number((prevQty + line.qty).toFixed(4));
          const newCost = newQty > 0 ? Number(((prevVal + line.lineTotal) / newQty).toFixed(2)) : line.unitPrice;

          tx.update(itemRefs[i], {
            currentStock: newQty,
            purchaseCost: newCost,
            updatedAt: serverTimestamp(),
          });

          const invRef = invRefs[i];
          const invSnap = invSnaps[i];
          if (invRef) {
            if (invSnap && invSnap.exists()) {
              tx.update(invRef, {
                quantity: newQty,
                unitCost: newCost,
                totalValue: Number((newQty * newCost).toFixed(2)),
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.set(invRef, {
                productId: line.itemId,
                productName: prod.name,
                quantity: newQty,
                unitCost: newCost,
                totalValue: Number((newQty * newCost).toFixed(2)),
                updatedAt: serverTimestamp(),
              });
            }
          }

          tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
            itemType: 'finished',
            itemId: line.itemId,
            itemName: line.itemName.slice(0, 120),
            movementType: 'PURCHASE_IN',
            quantityDelta: line.qty,
            unit: prod.unit,
            unitCost: newCost,
            referenceId: purchaseId,
            notes: `Purchase ${invoiceNumber}`,
            performedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      const sup = supSnap.data() as Supplier;
      tx.update(supRef, {
        totalPurchases: Number((Number(sup.totalPurchases || 0) + totalAmount).toFixed(2)),
        totalPaid: Number((Number(sup.totalPaid || 0) + paidAmount).toFixed(2)),
        balance: Number((Number(sup.balance || 0) + remainingBalance).toFixed(2)),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'purchases', purchaseId), {
        invoiceNumber,
        supplierId: params.supplierId,
        supplierName: params.supplierName.slice(0, 120),
        items: params.items,
        totalAmount,
        paidAmount,
        remainingBalance,
        paymentStatus,
        purchaseDate: params.purchaseDate,
        ...(params.notes ? { notes: params.notes.slice(0, 400) } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      if (paidAmount > 0) {
        const payId = generateSafeId('ppay');
        tx.set(doc(db, 'purchasePayments', payId), {
          purchaseId,
          supplierId: params.supplierId,
          supplierName: params.supplierName.slice(0, 120),
          amount: paidAmount,
          paymentMethod: params.paymentMethod,
          paymentDate: params.purchaseDate,
          notes: `Initial payment for ${invoiceNumber}`,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        if (params.paymentMethod === 'CASH' && params.registerId) {
          tx.set(doc(db, 'cashMovements', generateSafeId('cm')), {
            registerId: params.registerId,
            type: 'PAYOUT',
            amount: paidAmount,
            description: `Supplier payment ${params.supplierName} (${invoiceNumber})`,
            referenceId: purchaseId,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }
    });

    await logAudit('CREATE_PURCHASE', 'purchases', purchaseId, `Recorded purchase ${invoiceNumber} from ${params.supplierName} for PKR ${totalAmount}`, user);
    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

export async function paySupplierInvoice(
  params: {
    purchaseId: string;
    supplierId: string;
    supplierName: string;
    amount: number;
    paymentMethod: SinglePaymentMethod;
    paymentDate: string;
    notes?: string;
    registerId?: string;
  },
  user: UserProfile
): Promise<void> {
  const payId = generateSafeId('ppay');
  try {
    await runTransaction(db, async (tx: Transaction) => {
      const purRef = doc(db, 'purchases', params.purchaseId);
      const supRef = doc(db, 'suppliers', params.supplierId);
      const [purSnap, supSnap] = await Promise.all([tx.get(purRef), tx.get(supRef)]);
      if (!purSnap.exists() || !supSnap.exists()) throw new Error('Purchase or supplier not found');

      const pur = purSnap.data();
      const sup = supSnap.data() as Supplier;
      const payAmt = Math.min(Number(pur.remainingBalance || 0), params.amount);
      if (payAmt <= 0) throw new Error('Invoice has no remaining balance.');

      const newPaid = Number((Number(pur.paidAmount || 0) + payAmt).toFixed(2));
      const newRem = Number((Number(pur.remainingBalance || 0) - payAmt).toFixed(2));
      const status = newRem <= 0 ? 'PAID' : 'PARTIAL';

      tx.update(purRef, {
        paidAmount: newPaid,
        remainingBalance: newRem,
        paymentStatus: status,
      });

      tx.update(supRef, {
        totalPaid: Number((Number(sup.totalPaid || 0) + payAmt).toFixed(2)),
        balance: Math.max(0, Number((Number(sup.balance || 0) - payAmt).toFixed(2))),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'purchasePayments', payId), {
        purchaseId: params.purchaseId,
        supplierId: params.supplierId,
        supplierName: params.supplierName.slice(0, 120),
        amount: payAmt,
        paymentMethod: params.paymentMethod,
        paymentDate: params.paymentDate,
        ...(params.notes ? { notes: params.notes.slice(0, 300) } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      if (params.paymentMethod === 'CASH' && params.registerId) {
        tx.set(doc(db, 'cashMovements', generateSafeId('cm')), {
          registerId: params.registerId,
          type: 'PAYOUT',
          amount: payAmt,
          description: `Supplier payment to ${params.supplierName}`,
          referenceId: payId,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    });
    await logAudit('SUPPLIER_PAYMENT', 'purchasePayments', payId, `Paid PKR ${params.amount} to ${params.supplierName}`, user);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchasePayments/${payId}`);
  }
}

export async function createExpense(
  data: Omit<Expense, 'id' | 'createdBy' | 'createdAt'>,
  user: UserProfile
): Promise<string> {
  const id = generateSafeId('exp');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', id), {
      title: data.title.trim().slice(0, 150),
      category: data.category.trim().slice(0, 80),
      amount: Number(data.amount),
      expenseDate: data.expenseDate,
      paymentMethod: data.paymentMethod,
      ...(data.description ? { description: data.description.trim().slice(0, 400) } : {}),
      ...(data.receiptUrl ? { receiptUrl: data.receiptUrl.slice(0, 1000) } : {}),
      ...(data.registerId ? { registerId: data.registerId } : {}),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });

    if (data.paymentMethod === 'CASH' && data.registerId) {
      batch.set(doc(db, 'cashMovements', generateSafeId('cm')), {
        registerId: data.registerId,
        type: 'EXPENSE',
        amount: Number(data.amount),
        description: `Expense: ${data.title}`,
        referenceId: id,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await logAudit('CREATE_EXPENSE', 'expenses', id, `Recorded expense "${data.title}" (${data.amount})`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function saveCustomer(
  data: Omit<Customer, 'id' | 'totalPurchases' | 'outstandingBalance' | 'createdAt' | 'updatedAt'>,
  existingId: string | null,
  user: UserProfile
): Promise<string> {
  const id = existingId || generateSafeId('cust');
  const ref = doc(db, 'customers', id);
  try {
    await runTransaction(db, async (tx: Transaction) => {
      const prev = await tx.get(ref);
      const prevData = prev.exists() ? (prev.data() as Customer) : null;
      tx.set(ref, {
        name: data.name.trim().slice(0, 120),
        phone: data.phone.trim().slice(0, 40),
        ...(data.address ? { address: data.address.trim().slice(0, 300) } : {}),
        ...(data.notes ? { notes: data.notes.trim().slice(0, 400) } : {}),
        totalPurchases: prevData ? prevData.totalPurchases : 0,
        outstandingBalance: prevData ? prevData.outstandingBalance : 0,
        active: data.active,
        createdAt: prevData ? prevData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await logAudit(existingId ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER', 'customers', id, `${existingId ? 'Updated' : 'Created'} customer ${data.name}`, user);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${id}`);
  }
}

export async function receiveCustomerPayment(
  customerId: string,
  amount: number,
  user: UserProfile,
  registerId?: string
): Promise<void> {
  try {
    await runTransaction(db, async (tx: Transaction) => {
      const custRef = doc(db, 'customers', customerId);
      const snap = await tx.get(custRef);
      if (!snap.exists()) throw new Error('Customer not found');
      const cust = snap.data() as Customer;
      const paid = Math.min(Number(cust.outstandingBalance || 0), amount);
      tx.update(custRef, {
        outstandingBalance: Math.max(0, Number((Number(cust.outstandingBalance || 0) - paid).toFixed(2))),
        updatedAt: serverTimestamp(),
      });
      if (paid > 0 && registerId) {
        tx.set(doc(db, 'cashMovements', generateSafeId('cm')), {
          registerId,
          type: 'CASH_IN',
          amount: paid,
          description: `Customer credit payment: ${cust.name}`,
          referenceId: customerId,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    });
    await logAudit('CUSTOMER_PAYMENT', 'customers', customerId, `Received customer payment PKR ${amount}`, user);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function processSaleReturn(
  params: {
    sale: Sale;
    saleItems: SaleItem[];
    returnLines: ReturnItemLine[];
    refundMethod: SinglePaymentMethod;
    reason: string;
    registerId?: string;
  },
  user: UserProfile
): Promise<string> {
  const returnId = generateSafeId('ret');
  const returnNumber = generateInvoiceNumber('RET');
  const totalRefund = Number(params.returnLines.reduce((s, l) => s + l.refundAmount, 0).toFixed(2));
  const restockedQty = Number(
    params.returnLines.filter((l) => l.condition === 'RESELLABLE').reduce((s, l) => s + l.qty, 0).toFixed(4)
  );
  const wastageQty = Number(
    params.returnLines.filter((l) => l.condition === 'WASTAGE').reduce((s, l) => s + l.qty, 0).toFixed(4)
  );

  try {
    await runTransaction(db, async (tx: Transaction) => {
      const saleRef = doc(db, 'sales', params.sale.id);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Original sale not found');

      const prodRefs = params.returnLines.map((l) => doc(db, 'products', l.productId));
      const invRefs = params.returnLines.map((l) => doc(db, 'finishedInventory', l.productId));
      const siRefs = params.returnLines.map((l) => doc(db, 'saleItems', l.saleItemId));

      const prodSnaps = await Promise.all(prodRefs.map((r) => tx.get(r)));
      const invSnaps = await Promise.all(invRefs.map((r) => tx.get(r)));
      const siSnaps = await Promise.all(siRefs.map((r) => tx.get(r)));

      for (let i = 0; i < params.returnLines.length; i++) {
        const line = params.returnLines[i];
        const siSnap = siSnaps[i];
        if (!siSnap.exists()) throw new Error(`Sale line for ${line.productName} not found`);
        const si = siSnap.data() as SaleItem;
        const maxReturnable = Number((si.qty - si.returnedQty).toFixed(4));
        if (line.qty > maxReturnable) {
          throw new Error(`Cannot return ${line.qty} of ${line.productName}. Max returnable: ${maxReturnable}`);
        }
        tx.update(siRefs[i], {
          returnedQty: Number((si.returnedQty + line.qty).toFixed(4)),
        });

        const pSnap = prodSnaps[i];
        if (pSnap.exists()) {
          const prod = pSnap.data() as Product;
          if (line.condition === 'RESELLABLE') {
            const newQty = Number((Number(prod.currentStock || 0) + line.qty).toFixed(4));
            tx.update(prodRefs[i], {
              currentStock: newQty,
              updatedAt: serverTimestamp(),
            });
            if (invSnaps[i].exists()) {
              tx.update(invRefs[i], {
                quantity: newQty,
                totalValue: Number((newQty * Number(prod.purchaseCost || 0)).toFixed(2)),
                updatedAt: serverTimestamp(),
              });
            }
            tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
              itemType: 'finished',
              itemId: line.productId,
              itemName: line.productName.slice(0, 120),
              movementType: 'RETURN_IN',
              quantityDelta: line.qty,
              unit: prod.unit,
              unitCost: Number(prod.purchaseCost || 0),
              referenceId: returnId,
              notes: `Return ${returnNumber} (Restocked)`,
              performedBy: user.uid,
              createdAt: serverTimestamp(),
            });
          } else {
            tx.set(doc(db, 'stockMovements', generateSafeId('mov')), {
              itemType: 'finished',
              itemId: line.productId,
              itemName: line.productName.slice(0, 120),
              movementType: 'WASTAGE',
              quantityDelta: -line.qty,
              unit: prod.unit,
              unitCost: Number(prod.purchaseCost || 0),
              referenceId: returnId,
              notes: `Return ${returnNumber} marked as damaged wastage`,
              performedBy: user.uid,
              createdAt: serverTimestamp(),
            });
          }
        }
      }

      // Check if all items are fully returned
      const returnedByItemId = new Map<string, number>();
      params.returnLines.forEach((l) => returnedByItemId.set(l.saleItemId, l.qty));
      const allReturned = params.saleItems.every((si) => {
        const newly = returnedByItemId.get(si.id) || 0;
        return si.returnedQty + newly >= si.qty;
      });

      tx.update(saleRef, {
        status: allReturned ? 'RETURNED' : 'PARTIAL_RETURN',
      });

      tx.set(doc(db, 'saleReturns', returnId), {
        returnNumber,
        saleId: params.sale.id,
        invoiceNumber: params.sale.invoiceNumber,
        items: params.returnLines,
        totalRefund,
        refundMethod: params.refundMethod,
        reason: params.reason.trim().slice(0, 300),
        restockedQty,
        wastageQty,
        approvedBy: user.uid,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      if (params.refundMethod === 'CASH' && params.registerId && totalRefund > 0) {
        tx.set(doc(db, 'cashMovements', generateSafeId('cm')), {
          registerId: params.registerId,
          type: 'REFUND',
          amount: totalRefund,
          description: `Refund for ${params.sale.invoiceNumber} (${returnNumber})`,
          referenceId: returnId,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    });

    await logAudit('SALE_RETURN', 'saleReturns', returnId, `Processed return ${returnNumber} for ${params.sale.invoiceNumber}`, user);
    return returnId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `saleReturns/${returnId}`);
  }
}

export async function openCashRegister(openingCash: number, user: UserProfile): Promise<string> {
  const regId = generateSafeId('reg');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'cashRegisters', regId), {
      openedBy: user.uid,
      openedByName: user.displayName.slice(0, 100),
      openedAt: serverTimestamp(),
      openingCash: Number(openingCash),
      status: 'OPEN',
    });
    batch.set(doc(db, 'cashMovements', generateSafeId('cm')), {
      registerId: regId,
      type: 'OPENING',
      amount: Number(openingCash),
      description: `Register opened by ${user.displayName}`,
      referenceId: regId,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await logAudit('OPEN_REGISTER', 'cashRegisters', regId, `Opened register with PKR ${openingCash}`, user);
    return regId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `cashRegisters/${regId}`);
  }
}

export async function addCashMovementEntry(
  registerId: string,
  type: 'CASH_IN' | 'PAYOUT' | 'ADJUSTMENT',
  amount: number,
  description: string,
  user: UserProfile
): Promise<void> {
  const id = generateSafeId('cm');
  try {
    await setDoc(doc(db, 'cashMovements', id), {
      registerId,
      type,
      amount: Number(amount),
      description: description.trim().slice(0, 300),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    await logAudit('CASH_MOVEMENT', 'cashMovements', id, `${type}: PKR ${amount} - ${description}`, user);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `cashMovements/${id}`);
  }
}

export async function closeCashRegister(
  params: {
    register: CashRegister;
    cashSales: number;
    cardSales: number;
    otherSales: number;
    cashExpenses: number;
    cashRefunds: number;
    cashIn: number;
    cashPaidOut: number;
    expectedClosingCash: number;
    actualCashCounted: number;
    totalOrders: number;
    dailySales: number;
    dailyExpenses: number;
  },
  user: UserProfile
): Promise<string> {
  const closingId = generateSafeId('close');
  const cashDifference = Number((params.actualCashCounted - params.expectedClosingCash).toFixed(2));
  const closingDate = toLocalDateString();

  try {
    await runTransaction(db, async (tx: Transaction) => {
      const regRef = doc(db, 'cashRegisters', params.register.id);
      const regSnap = await tx.get(regRef);
      if (!regSnap.exists()) throw new Error('Register not found');
      const current = regSnap.data() as CashRegister;
      if (current.status === 'CLOSED') {
        throw new Error('This cash register has already been closed.');
      }

      tx.update(regRef, {
        status: 'CLOSED',
        closedBy: user.uid,
        closedAt: serverTimestamp(),
        expectedCash: Number(params.expectedClosingCash.toFixed(2)),
        actualCash: Number(params.actualCashCounted.toFixed(2)),
        cashDifference,
      });

      tx.set(doc(db, 'dailyClosings', closingId), {
        registerId: params.register.id,
        closingDate,
        openingCash: Number(params.register.openingCash),
        cashSales: Number(params.cashSales.toFixed(2)),
        cardSales: Number(params.cardSales.toFixed(2)),
        otherSales: Number(params.otherSales.toFixed(2)),
        cashExpenses: Number(params.cashExpenses.toFixed(2)),
        cashRefunds: Number(params.cashRefunds.toFixed(2)),
        cashIn: Number(params.cashIn.toFixed(2)),
        cashPaidOut: Number(params.cashPaidOut.toFixed(2)),
        expectedClosingCash: Number(params.expectedClosingCash.toFixed(2)),
        actualCashCounted: Number(params.actualCashCounted.toFixed(2)),
        cashDifference,
        totalOrders: params.totalOrders,
        dailySales: Number(params.dailySales.toFixed(2)),
        dailyExpenses: Number(params.dailyExpenses.toFixed(2)),
        closedBy: user.uid,
        closedByName: user.displayName.slice(0, 100),
        createdAt: serverTimestamp(),
      });
    });

    await logAudit('CLOSE_REGISTER', 'dailyClosings', closingId, `Closed register ${params.register.id} with actual cash PKR ${params.actualCashCounted}`, user);
    return closingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `dailyClosings/${closingId}`);
  }
}

export async function updateUserAccount(
  targetUid: string,
  updates: { role: UserRole; active: boolean; displayName: string },
  adminUser: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: updates.role,
      active: updates.active,
      displayName: updates.displayName.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
    await logAudit('UPDATE_USER', 'users', targetUid, `Set role=${updates.role}, active=${updates.active}`, adminUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function fetchSaleItemsForSale(saleId: string): Promise<SaleItem[]> {
  try {
    const q = query(
      collection(db, 'saleItems'),
      where('saleId', '==', saleId),
      ...(auth.currentUser ? [] : []),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'saleItems');
  }
}

export async function exportFullBackupJson(): Promise<string> {
  const collectionsToBackup = [
    'users',
    'categories',
    'products',
    'finishedInventory',
    'rawMaterials',
    'recipes',
    'productionBatches',
    'suppliers',
    'purchases',
    'purchasePayments',
    'customers',
    'sales',
    'saleItems',
    'saleReturns',
    'expenses',
    'cashRegisters',
    'cashMovements',
    'dailyClosings',
    'settings',
  ];

  const payload: Record<string, Array<Record<string, unknown>>> = {};
  for (const colName of collectionsToBackup) {
    const snap = await getDocs(query(collection(db, colName), orderBy('__name__'), limit(500)));
    payload[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      business: 'Dubai Mart Sweets & Bakers',
      version: 1,
      collections: payload,
    },
    null,
    2
  );
}

export async function restoreBackupJson(jsonText: string, user: UserProfile): Promise<number> {
  const parsed = JSON.parse(jsonText) as {
    collections?: Record<string, Array<{ id: string } & Record<string, unknown>>>;
  };
  if (!parsed || !parsed.collections) {
    throw new Error('Invalid backup JSON file format.');
  }
  const restorable = ['categories', 'products', 'finishedInventory', 'rawMaterials', 'recipes', 'suppliers', 'customers', 'settings'];
  let restoredCount = 0;

  for (const colName of restorable) {
    const rows = parsed.collections[colName];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const batch = writeBatch(db);
    for (const row of rows.slice(0, 400)) {
      const { id, ...fields } = row;
      if (!id) continue;
      const sanitized: Record<string, unknown> = { ...fields };
      if ('createdAt' in sanitized) sanitized.createdAt = serverTimestamp();
      if ('updatedAt' in sanitized) sanitized.updatedAt = serverTimestamp();
      batch.set(doc(db, colName, id), sanitized, { merge: true });
      restoredCount++;
    }
    await batch.commit();
  }
  await logAudit('RESTORE_BACKUP', 'system', 'backup_restore', `Restored ${restoredCount} records from backup`, user);
  return restoredCount;
}
