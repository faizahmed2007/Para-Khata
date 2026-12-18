import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  formatShortDateLabel,
  getTodayIso,
  SHOP_LOCALITY,
  SHOP_NAME,
} from '../data/seedData';
import { apiFetch, type ApiError } from '../lib/api';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  Customer,
  Delivery,
  DraftOrderState,
  MemoryContextResponse,
  OrderUnit,
  PriceListItem,
  ReminderLang,
  ShopInfo,
  ShopType,
  TimelineEntry,
} from '../types/khata';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getShopBaseSegments(uid: string, shopKey: string): string[] {
  if (!shopKey || shopKey === 'default') {
    return ['users', uid];
  }
  return ['users', uid, 'shops', shopKey];
}

function getShopSubPath(uid: string, shopKey: string, sub: string): string {
  return `${getShopBaseSegments(uid, shopKey).join('/')}/${sub}`;
}

export interface ResetErrorState {
  message: string;
  requestId?: string;
}

export interface RegisterShopInput {
  shopName: string;
  ownerName: string;
  locality: string;
  phone: string;
  shopType: ShopType;
  preferredLanguage: ReminderLang;
}

interface KhataContextValue {
  user: User | null;
  authReady: boolean;
  cloudLoading: boolean;
  needsOnboarding: boolean;
  onboardingStep: 'shop' | 'price-list';
  finishOnboarding: () => void;
  resetSuccessMessage: string | null;
  clearResetSuccessMessage: () => void;
  authError: string | null;
  syncError: string | null;
  clearSyncError: () => void;
  resetError: ResetErrorState | null;
  clearResetError: () => void;
  resettingShop: boolean;
  shops: ShopInfo[];
  activeShop: ShopInfo;
  activeShopKey: string;
  priceList: PriceListItem[];
  switchShop: (shopKey: string) => Promise<void>;
  registerFreshShop: (input: RegisterShopInput) => Promise<ShopInfo>;
  loadDemoShop: () => Promise<ShopInfo>;
  addPriceListItem: (input: { name: string; unit: OrderUnit; rate: number }) => Promise<PriceListItem>;
  removePriceListItem: (itemId: string) => Promise<void>;
  resetAndStartFresh: (confirmShopName: string) => Promise<void>;
  customers: Customer[];
  deliveries: Delivery[];
  timelines: Record<string, TimelineEntry[]>;
  memoryContexts: Record<string, MemoryContextResponse>;
  draftOrder: DraftOrderState | null;
  setDraftOrder: (draft: DraftOrderState | null) => void;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  loadCustomerDetails: (customerId: string) => Promise<void>;
  loadAllTimelinesForReport: () => Promise<Record<string, TimelineEntry[]>>;
  fetchCustomerMemory: (customerId: string) => Promise<MemoryContextResponse>;
  markDelivered: (deliveryId: string) => Promise<void>;
  updatePendingOrder: (
    deliveryId: string,
    input: {
      itemsSummary: string;
      amount: number;
      deliveryDate: string;
      slotLabel: string;
    },
  ) => Promise<void>;
  recordPayment: (customerId: string, amount: number, methodLabel?: string) => Promise<void>;
  addPromise: (
    customerId: string,
    description: string,
    promisedDateIso: string,
  ) => Promise<void>;
  updatePreferredLanguage: (customerId: string, lang: ReminderLang) => Promise<void>;
  addCustomer: (input: {
    name: string;
    phone: string;
    lane: string;
    deliveryPreference: string;
    preferredLanguage: ReminderLang;
  }) => Promise<Customer>;
  forgetCustomer: (customerId: string) => Promise<void>;
  confirmDraftOrder: (
    draft: DraftOrderState,
    options: { addToBalance: boolean; paidNow: number },
  ) => Promise<void>;
  logReminderSent: (customerId: string, lang: ReminderLang) => Promise<void>;
}

const KhataContext = createContext<KhataContextValue | null>(null);

const EMPTY_PLACEHOLDER_SHOP: ShopInfo = {
  shopKey: '',
  ownerId: '',
  shopName: 'Para Khata',
  locality: '',
  ownerName: '',
  phone: '',
  shopType: 'Kirana',
  preferredLanguage: 'en',
  isDemo: false,
};

export function KhataProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [legacySeeded, setLegacySeeded] = useState(false);
  const [defaultShopProfile, setDefaultShopProfile] = useState<{
    shopName: string;
    locality: string;
    activeShopId: string;
  }>({ shopName: SHOP_NAME, locality: SHOP_LOCALITY, activeShopId: '' });

  const [onboardingStep, setOnboardingStep] = useState<'shop' | 'price-list'>('shop');
  const [pendingOnboardingCompletion, setPendingOnboardingCompletion] = useState(false);
  const [forceOnboardingAfterReset, setForceOnboardingAfterReset] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [resettingShop, setResettingShop] = useState(false);
  const [resetError, setResetError] = useState<ResetErrorState | null>(null);

  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [registeredShops, setRegisteredShops] = useState<ShopInfo[]>([]);
  const [activeShopKey, setActiveShopKey] = useState<string>('');
  const [priceList, setPriceList] = useState<PriceListItem[]>([]);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [timelines, setTimelines] = useState<Record<string, TimelineEntry[]>>({});
  const [memoryContexts, setMemoryContexts] = useState<Record<string, MemoryContextResponse>>({});
  const [draftOrder, setDraftOrder] = useState<DraftOrderState | null>(null);

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearResetError = useCallback(() => setResetError(null), []);
  const clearResetSuccessMessage = useCallback(() => setResetSuccessMessage(null), []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileChecked(false);
        setLegacySeeded(false);
        setRegisteredShops([]);
        setActiveShopKey('');
        setPriceList([]);
        setCustomers([]);
        setDeliveries([]);
        setTimelines({});
        setMemoryContexts({});
        setDraftOrder(null);
        setPendingOnboardingCompletion(false);
        setForceOnboardingAfterReset(false);
        setOnboardingStep('shop');
        setResetSuccessMessage(null);
        setResetError(null);
      }
    });
    return unsub;
  }, []);

  // Load owner profile & listen to registered shops (never auto-seeding demo data!)
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const uid = user.uid;

    async function checkProfile() {
      setCloudLoading(true);
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as {
            shopName?: string;
            locality?: string;
            activeShopId?: string;
            seeded?: boolean;
          };
          const activeId = typeof data.activeShopId === 'string' ? data.activeShopId : '';
          setDefaultShopProfile({
            shopName: data.shopName || SHOP_NAME,
            locality: data.locality || SHOP_LOCALITY,
            activeShopId: activeId,
          });
          setLegacySeeded(Boolean(data.seeded) && activeId === 'default');
          if (activeId) {
            setActiveShopKey(activeId);
          }
        } else {
          setDefaultShopProfile({
            shopName: SHOP_NAME,
            locality: SHOP_LOCALITY,
            activeShopId: '',
          });
          setLegacySeeded(false);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      } finally {
        if (active) {
          setProfileChecked(true);
          setCloudLoading(false);
        }
      }
    }

    checkProfile();

    const shopsPath = `users/${uid}/shops`;
    const unsubShops = onSnapshot(
      query(collection(db, shopsPath), where('ownerId', '==', uid), limit(25)),
      (snapshot) => {
        const next: ShopInfo[] = snapshot.docs.map((d) => {
          const data = d.data() as Partial<ShopInfo>;
          const shopTypeRaw = data.shopType;
          const shopType: ShopType =
            shopTypeRaw === 'Wholesaler' ||
            shopTypeRaw === 'Home kitchen' ||
            shopTypeRaw === 'Other'
              ? shopTypeRaw
              : 'Kirana';
          const preferredLanguage: ReminderLang =
            data.preferredLanguage === 'bn' || data.preferredLanguage === 'hi'
              ? data.preferredLanguage
              : 'en';
          return {
            shopKey: data.shopKey || d.id,
            ownerId: data.ownerId || uid,
            shopName: data.shopName || 'Registered Shop',
            locality: data.locality || '',
            ownerName: data.ownerName || '',
            phone: data.phone || '',
            shopType,
            preferredLanguage,
            isDemo: Boolean(data.isDemo),
          };
        });
        next.sort((a, b) => a.shopName.localeCompare(b.shopName));
        setRegisteredShops(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, shopsPath);
      },
    );

    return () => {
      active = false;
      unsubShops();
    };
  }, [authReady, user]);

  const shops = useMemo<ShopInfo[]>(() => {
    if (legacySeeded && registeredShops.length === 0) {
      const uid = user?.uid || '';
      return [
        {
          shopKey: 'default',
          ownerId: uid,
          shopName: defaultShopProfile.shopName || SHOP_NAME,
          locality: defaultShopProfile.locality || SHOP_LOCALITY,
          ownerName: user?.displayName || '',
          phone: '',
          shopType: 'Kirana',
          preferredLanguage: 'bn',
          isDemo: true,
          isDefault: true,
        },
      ];
    }
    return registeredShops;
  }, [legacySeeded, registeredShops, user, defaultShopProfile]);

  const effectiveShopKey = useMemo(() => {
    if (activeShopKey && shops.some((s) => s.shopKey === activeShopKey)) {
      return activeShopKey;
    }
    if (
      defaultShopProfile.activeShopId &&
      shops.some((s) => s.shopKey === defaultShopProfile.activeShopId)
    ) {
      return defaultShopProfile.activeShopId;
    }
    if (shops.length > 0 && !forceOnboardingAfterReset) {
      return shops[0].shopKey;
    }
    return '';
  }, [activeShopKey, defaultShopProfile.activeShopId, shops, forceOnboardingAfterReset]);

  const activeShop = useMemo(
    () => shops.find((s) => s.shopKey === effectiveShopKey) || EMPTY_PLACEHOLDER_SHOP,
    [shops, effectiveShopKey],
  );

  const needsOnboarding = useMemo(() => {
    if (!user || !profileChecked) return false;
    if (pendingOnboardingCompletion) return true;
    if (forceOnboardingAfterReset) return true;
    return shops.length === 0 || !effectiveShopKey;
  }, [user, profileChecked, pendingOnboardingCompletion, forceOnboardingAfterReset, shops.length, effectiveShopKey]);

  // Listen to active shop's customers, deliveries, and priceList
  useEffect(() => {
    if (!authReady || !user || !profileChecked || !effectiveShopKey) {
      setCustomers([]);
      setDeliveries([]);
      setPriceList([]);
      return;
    }
    const uid = user.uid;

    const customersPath = getShopSubPath(uid, effectiveShopKey, 'customers');
    const unsubCustomers = onSnapshot(
      query(collection(db, customersPath), where('ownerId', '==', uid), limit(50)),
      (snapshot) => {
        const next: Customer[] = snapshot.docs.map((d) => {
          const data = d.data() as Partial<Customer>;
          return {
            id: d.id,
            ownerId: data.ownerId || uid,
            name: data.name || 'Customer',
            phone: data.phone || '',
            lane: data.lane || '',
            balanceDue: Number(data.balanceDue) || 0,
            statusText: data.statusText || 'Settled',
            promisedDate: data.promisedDate || '',
            preferredLanguage:
              data.preferredLanguage === 'bn' || data.preferredLanguage === 'hi'
                ? data.preferredLanguage
                : 'en',
            deliveryPreference: data.deliveryPreference || '',
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        setCustomers(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, customersPath);
      },
    );

    const deliveriesPath = getShopSubPath(uid, effectiveShopKey, 'deliveries');
    const unsubDeliveries = onSnapshot(
      query(collection(db, deliveriesPath), where('ownerId', '==', uid), limit(50)),
      (snapshot) => {
        const next: Delivery[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Delivery, 'id'>),
        }));
        next.sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate));
        setDeliveries(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, deliveriesPath);
      },
    );

    let unsubPriceList: (() => void) | null = null;
    if (effectiveShopKey !== 'default') {
      const priceListPath = getShopSubPath(uid, effectiveShopKey, 'priceList');
      unsubPriceList = onSnapshot(
        query(collection(db, priceListPath), where('ownerId', '==', uid), limit(100)),
        (snapshot) => {
          const next: PriceListItem[] = snapshot.docs.map((d) => {
            const data = d.data() as Partial<PriceListItem>;
            return {
              id: d.id,
              name: data.name || 'Item',
              unit: (data.unit as OrderUnit) || 'kg',
              rate: Number(data.rate) || 0,
            };
          });
          next.sort((a, b) => a.name.localeCompare(b.name));
          setPriceList(next);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, priceListPath);
        },
      );
    } else {
      setPriceList([]);
    }

    return () => {
      unsubCustomers();
      unsubDeliveries();
      unsubPriceList?.();
    };
  }, [authReady, user, profileChecked, effectiveShopKey]);

  const switchShop = useCallback(
    async (shopKey: string) => {
      if (!user) return;
      setForceOnboardingAfterReset(false);
      setActiveShopKey(shopKey);
      setTimelines({});
      setMemoryContexts({});
      setDraftOrder(null);
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          activeShopId: shopKey,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not persist activeShopId switch:', err);
      }
    },
    [user],
  );

  const registerFreshShop = useCallback(
    async (input: RegisterShopInput): Promise<ShopInfo> => {
      if (!user) throw new Error('Please sign in with Google first.');
      setSyncError(null);
      setResetError(null);
      const data = await apiFetch<{ shop: ShopInfo }>('/api/shop/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });

      const created = data.shop;
      setRegisteredShops((prev) => {
        const withoutDup = prev.filter((s) => s.shopKey !== created.shopKey);
        return [...withoutDup, created];
      });
      setLegacySeeded(false);
      setDefaultShopProfile((prev) => ({
        ...prev,
        activeShopId: created.shopKey,
      }));
      setActiveShopKey(created.shopKey);
      setPriceList([]);
      setCustomers([]);
      setDeliveries([]);
      setTimelines({});
      setMemoryContexts({});
      setDraftOrder(null);
      setForceOnboardingAfterReset(false);
      setPendingOnboardingCompletion(true);
      setOnboardingStep('price-list');
      return created;
    },
    [user],
  );

  const finishOnboarding = useCallback(() => {
    setPendingOnboardingCompletion(false);
    setForceOnboardingAfterReset(false);
    setOnboardingStep('shop');
    setResetSuccessMessage(null);
  }, []);

  const loadDemoShop = useCallback(async (): Promise<ShopInfo> => {
    if (!user) throw new Error('Please sign in with Google first.');
    setCloudLoading(true);
    setSyncError(null);
    setResetError(null);
    try {
      const data = await apiFetch<{ shop: ShopInfo }>('/api/shop/load-demo', {
        method: 'POST',
        body: JSON.stringify({ ownerName: user.displayName || '' }),
      });
      const created = data.shop;
      setRegisteredShops((prev) => {
        const withoutDup = prev.filter((s) => s.shopKey !== created.shopKey);
        return [...withoutDup, created];
      });
      setLegacySeeded(false);
      setDefaultShopProfile((prev) => ({
        ...prev,
        activeShopId: created.shopKey,
      }));
      setActiveShopKey(created.shopKey);
      setTimelines({});
      setMemoryContexts({});
      setDraftOrder(null);
      setPendingOnboardingCompletion(false);
      setForceOnboardingAfterReset(false);
      setOnboardingStep('shop');
      setResetSuccessMessage(null);
      return created;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load demo shop.';
      setSyncError(msg);
      throw err;
    } finally {
      setCloudLoading(false);
    }
  }, [user]);

  const addPriceListItem = useCallback(
    async (input: { name: string; unit: OrderUnit; rate: number }): Promise<PriceListItem> => {
      const data = await apiFetch<{ item: PriceListItem }>('/api/shop/price-list', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setPriceList((prev) => {
        const filtered = prev.filter((p) => p.id !== data.item.id);
        return [...filtered, data.item].sort((a, b) => a.name.localeCompare(b.name));
      });
      return data.item;
    },
    [],
  );

  const removePriceListItem = useCallback(async (itemId: string) => {
    await apiFetch(`/api/shop/price-list/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
    setPriceList((prev) => prev.filter((p) => p.id !== itemId));
  }, []);

  const resetAndStartFresh = useCallback(
    async (confirmShopName: string) => {
      if (!user) return;
      const deletedShopName = activeShop.shopName || 'your shop';
      const deletedShopKey = effectiveShopKey;

      setResettingShop(true);
      setResetError(null);
      setSyncError(null);

      try {
        await apiFetch<{ reset: boolean; requestId?: string }>('/api/shop/reset', {
          method: 'POST',
          body: JSON.stringify({ confirmShopName }),
        });

        setRegisteredShops((prev) => prev.filter((s) => s.shopKey !== deletedShopKey));
        setLegacySeeded(false);
        setDefaultShopProfile((prev) => ({ ...prev, activeShopId: '' }));
        setActiveShopKey('');
        setCustomers([]);
        setDeliveries([]);
        setPriceList([]);
        setTimelines({});
        setMemoryContexts({});
        setDraftOrder(null);
        setPendingOnboardingCompletion(false);
        setOnboardingStep('shop');
        setForceOnboardingAfterReset(true);
        setResetSuccessMessage(
          `All data for "${deletedShopName}" was deleted cleanly. Register a fresh shop below.`,
        );
      } catch (err) {
        const apiErr = err as ApiError;
        setResetError({
          message: apiErr?.message || 'Reset failed before deleting ledger records.',
          requestId: apiErr?.requestId,
        });
        throw err;
      } finally {
        setResettingShop(false);
      }
    },
    [user, activeShop.shopName, effectiveShopKey],
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const fetchTimelineForCustomer = useCallback(
    async (uid: string, shopKey: string, customerId: string): Promise<TimelineEntry[]> => {
      const timelinePath = getShopSubPath(uid, shopKey, `customers/${customerId}/timeline`);
      const tSnap = await getDocs(
        query(
          collection(db, timelinePath),
          where('ownerId', '==', uid),
          where('customerId', '==', customerId),
          limit(50),
        ),
      );
      const fetched: TimelineEntry[] = tSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TimelineEntry, 'id'>),
      }));
      fetched.sort((a, b) => {
        const aTime =
          a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
            ? (a.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        const bTime =
          b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
            ? (b.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        return bTime - aTime;
      });
      return fetched;
    },
    [],
  );

  const loadCustomerDetails = useCallback(
    async (customerId: string) => {
      if (!effectiveShopKey || !user) return;
      const uid = user.uid;
      const timelinePath = getShopSubPath(uid, effectiveShopKey, `customers/${customerId}/timeline`);
      try {
        const fetchedTimeline = await fetchTimelineForCustomer(uid, effectiveShopKey, customerId);
        setTimelines((prev) => ({ ...prev, [customerId]: fetchedTimeline }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, timelinePath);
      }
    },
    [effectiveShopKey, user, fetchTimelineForCustomer],
  );

  const loadAllTimelinesForReport = useCallback(async (): Promise<Record<string, TimelineEntry[]>> => {
    if (!effectiveShopKey || !user) return {};
    const uid = user.uid;
    const result: Record<string, TimelineEntry[]> = {};
    const targetCustomers = customers.slice(0, 50);

    await Promise.all(
      targetCustomers.map(async (cust) => {
        const timelinePath = getShopSubPath(uid, effectiveShopKey, `customers/${cust.id}/timeline`);
        try {
          result[cust.id] = await fetchTimelineForCustomer(uid, effectiveShopKey, cust.id);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, timelinePath);
        }
      }),
    );

    setTimelines((prev) => ({ ...prev, ...result }));
    return result;
  }, [effectiveShopKey, user, customers, fetchTimelineForCustomer]);

  const fetchCustomerMemory = useCallback(
    async (customerId: string): Promise<MemoryContextResponse> => {
      const data = await apiFetch<MemoryContextResponse>(
        `/api/memory/context?customerId=${encodeURIComponent(customerId)}`,
      );
      setMemoryContexts((prev) => ({ ...prev, [customerId]: data }));
      return data;
    },
    [],
  );

  const markDelivered = useCallback(
    async (deliveryId: string) => {
      if (!user || !effectiveShopKey) return;
      const target = deliveries.find((d) => d.id === deliveryId);
      if (!target || target.status === 'delivered') return;

      const path = `${getShopSubPath(user.uid, effectiveShopKey, 'deliveries')}/${deliveryId}`;
      try {
        await updateDoc(doc(db, path), {
          status: 'delivered',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [deliveries, user, effectiveShopKey],
  );

  const updatePendingOrder = useCallback(
    async (
      deliveryId: string,
      input: {
        itemsSummary: string;
        amount: number;
        deliveryDate: string;
        slotLabel: string;
      },
    ) => {
      if (!user || !effectiveShopKey) return;
      const uid = user.uid;
      const delivery = deliveries.find((d) => d.id === deliveryId);
      if (!delivery || delivery.status !== 'pending') return;

      const customer = customers.find((c) => c.id === delivery.customerId);
      if (!customer) return;

      const cleanSummary = input.itemsSummary.trim().slice(0, 300);
      const cleanAmount = Math.max(0, Math.round(input.amount));
      const cleanDate = input.deliveryDate.trim().slice(0, 20) || delivery.deliveryDate;
      const cleanSlot = input.slotLabel.trim().slice(0, 60);
      const delta = cleanAmount - delivery.amount;
      const newBalance = Math.max(0, customer.balanceDue + delta);
      const dateLabel = formatShortDateLabel(cleanDate);
      const newStatus =
        newBalance === 0
          ? `Settled ${dateLabel}`
          : customer.statusText === 'Settled'
            ? `Due from ${dateLabel}`
            : customer.statusText;
      const entryId = makeId('chg');

      const deliveriesCol = getShopSubPath(uid, effectiveShopKey, 'deliveries');
      const customersCol = getShopSubPath(uid, effectiveShopKey, 'customers');

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, deliveriesCol, deliveryId), {
          itemsSummary: cleanSummary,
          amount: cleanAmount,
          deliveryDate: cleanDate,
          slotLabel: cleanSlot,
          updatedAt: serverTimestamp(),
        });

        batch.update(doc(db, customersCol, customer.id), {
          balanceDue: newBalance,
          statusText: newStatus.slice(0, 80),
          promisedDate: customer.promisedDate || '',
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, customersCol, customer.id, 'timeline', entryId), {
          ownerId: uid,
          customerId: customer.id,
          entryType: 'order_due',
          dateLabel,
          title: `${dateLabel} · Order updated`,
          description: cleanSummary,
          amount: cleanAmount,
          createdAt: serverTimestamp(),
        });

        await batch.commit();

        await apiFetch('/api/orders/change', {
          method: 'POST',
          body: JSON.stringify({
            customerId: customer.id,
            customerName: customer.name,
            itemsSummary: cleanSummary,
            orderTotal: cleanAmount,
            newBalance,
            date: cleanDate,
          }),
        });

        await loadCustomerDetails(customer.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update order.';
        setSyncError(msg);
        throw err;
      }
    },
    [user, deliveries, customers, effectiveShopKey, loadCustomerDetails],
  );

  const recordPayment = useCallback(
    async (customerId: string, amount: number, methodLabel = 'UPI') => {
      if (!user || !effectiveShopKey) return;
      const uid = user.uid;
      const cleanAmt = Math.max(0, Math.round(amount));
      if (cleanAmt <= 0) return;

      const customer = customers.find((c) => c.id === customerId);
      if (!customer) return;

      const today = getTodayIso();
      const dateLabel = formatShortDateLabel(today);
      const newBalance = Math.max(0, customer.balanceDue - cleanAmt);
      const newStatus = newBalance === 0 ? `Settled ${dateLabel}` : `Part paid ${dateLabel}`;
      const newPromisedDate = newBalance === 0 ? '' : customer.promisedDate || '';
      const entryId = makeId('pay');

      const customersCol = getShopSubPath(uid, effectiveShopKey, 'customers');

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, customersCol, customerId), {
          balanceDue: newBalance,
          statusText: newStatus,
          promisedDate: newPromisedDate,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, customersCol, customerId, 'timeline', entryId), {
          ownerId: uid,
          customerId,
          entryType: 'payment',
          dateLabel,
          title: `${dateLabel} · Payment (${methodLabel})`,
          description: `Paid ₹${cleanAmt.toLocaleString('en-IN')} via ${methodLabel}. Remaining due: ₹${newBalance.toLocaleString('en-IN')}`,
          amount: -cleanAmt,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        await apiFetch('/api/payments/memory', {
          method: 'POST',
          body: JSON.stringify({
            customerId: customer.id,
            customerName: customer.name,
            amountPaid: cleanAmt,
            newBalance,
            method: methodLabel,
            date: today,
          }),
        });

        await loadCustomerDetails(customerId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Payment saved to khata, but memory update failed.';
        setSyncError(msg);
      }
    },
    [customers, user, effectiveShopKey, loadCustomerDetails],
  );

  const addPromise = useCallback(
    async (customerId: string, description: string, promisedDateIso: string) => {
      if (!user || !effectiveShopKey) return;
      const uid = user.uid;
      const customer = customers.find((c) => c.id === customerId);
      if (!customer) return;

      const today = getTodayIso();
      const todayLabel = formatShortDateLabel(today);
      const cleanPromiseIso = promisedDateIso.trim().slice(0, 20) || today;
      const promiseLabel = formatShortDateLabel(cleanPromiseIso);
      const cleanDesc = description.trim().slice(0, 300);
      const cleanStatus = `Promised ${promiseLabel}`.slice(0, 80);
      const entryId = makeId('prom');

      const customersCol = getShopSubPath(uid, effectiveShopKey, 'customers');

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, customersCol, customerId), {
          balanceDue: customer.balanceDue,
          statusText: cleanStatus,
          promisedDate: cleanPromiseIso,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, customersCol, customerId, 'timeline', entryId), {
          ownerId: uid,
          customerId,
          entryType: 'promise',
          dateLabel: todayLabel,
          title: `${todayLabel} · Promise`,
          description: cleanDesc,
          amount: 0,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        await apiFetch('/api/promises/memory', {
          method: 'POST',
          body: JSON.stringify({
            customerId: customer.id,
            customerName: customer.name,
            promiseText: `${cleanDesc} (date: ${cleanPromiseIso})`,
            date: today,
          }),
        });

        await loadCustomerDetails(customerId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Promise saved to khata, but memory update failed.';
        setSyncError(msg);
      }
    },
    [customers, user, effectiveShopKey, loadCustomerDetails],
  );

  const updatePreferredLanguage = useCallback(
    async (customerId: string, lang: ReminderLang) => {
      if (!user || !effectiveShopKey) return;
      const customer = customers.find((c) => c.id === customerId);
      const path = `${getShopSubPath(user.uid, effectiveShopKey, 'customers')}/${customerId}`;
      try {
        await updateDoc(doc(db, path), {
          preferredLanguage: lang,
          updatedAt: serverTimestamp(),
        });
        if (customer) {
          apiFetch('/api/preferences/memory', {
            method: 'POST',
            body: JSON.stringify({
              customerId,
              customerName: customer.name,
              preferredLanguage: lang,
            }),
          }).catch(() => {
            // Non-blocking: Firestore preferredLanguage is already persisted
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, effectiveShopKey, customers],
  );

  const addCustomer = useCallback(
    async (input: {
      name: string;
      phone: string;
      lane: string;
      deliveryPreference: string;
      preferredLanguage: ReminderLang;
    }): Promise<Customer> => {
      if (!user || !effectiveShopKey) throw new Error('Please set up a shop first.');
      const uid = user.uid;
      const rawId = makeId('cust');
      const id = effectiveShopKey === 'default' ? rawId : `${effectiveShopKey}_${rawId}`.slice(0, 120);
      const newCustomer: Customer = {
        id,
        ownerId: uid,
        name: input.name.trim().slice(0, 80),
        phone: input.phone.trim().slice(0, 24),
        lane: input.lane.trim().slice(0, 80),
        balanceDue: 0,
        statusText: 'Settled',
        promisedDate: '',
        preferredLanguage: input.preferredLanguage,
        deliveryPreference: input.deliveryPreference.trim().slice(0, 80) || 'Anytime',
      };

      const path = `${getShopSubPath(uid, effectiveShopKey, 'customers')}/${id}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          name: newCustomer.name,
          phone: newCustomer.phone,
          lane: newCustomer.lane,
          balanceDue: 0,
          statusText: 'Settled',
          promisedDate: '',
          preferredLanguage: newCustomer.preferredLanguage,
          deliveryPreference: newCustomer.deliveryPreference,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      return newCustomer;
    },
    [user, effectiveShopKey],
  );

  const forgetCustomer = useCallback(
    async (customerId: string) => {
      if (!user || !effectiveShopKey) return;
      const uid = user.uid;

      await apiFetch('/api/memory/forget', {
        method: 'POST',
        body: JSON.stringify({ customerId }),
      });

      const customersCol = getShopSubPath(uid, effectiveShopKey, 'customers');
      const deliveriesCol = getShopSubPath(uid, effectiveShopKey, 'deliveries');

      try {
        const [tSnap, dSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, customersCol, customerId, 'timeline'),
              where('ownerId', '==', uid),
              where('customerId', '==', customerId),
              limit(50),
            ),
          ),
          getDocs(
            query(
              collection(db, deliveriesCol),
              where('ownerId', '==', uid),
              limit(50),
            ),
          ),
        ]);

        const batch = writeBatch(db);
        tSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        dSnap.docs
          .filter((docSnap) => docSnap.data()?.customerId === customerId)
          .forEach((docSnap) => batch.delete(docSnap.ref));
        batch.delete(doc(db, customersCol, customerId));
        await batch.commit();

        setTimelines((prev) => {
          const copy = { ...prev };
          delete copy[customerId];
          return copy;
        });
        setMemoryContexts((prev) => {
          const copy = { ...prev };
          delete copy[customerId];
          return copy;
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${customersCol}/${customerId}`);
      }
    },
    [user, effectiveShopKey],
  );

  const confirmDraftOrder = useCallback(
    async (
      draft: DraftOrderState,
      options: { addToBalance: boolean; paidNow: number },
    ) => {
      if (!user || !effectiveShopKey) return;
      const uid = user.uid;
      const customer = customers.find((c) => c.id === draft.customerId);
      if (!customer) return;

      const validItems = draft.items.filter((i) => i.name.trim().length > 0);
      if (validItems.length === 0) return;

      const orderTotal = validItems.reduce(
        (sum, item) => sum + Math.round((item.qty || 0) * (item.rate || 0)),
        0,
      );
      const itemsSummary = validItems
        .map((i) => `${i.qty} ${i.unit} ${i.name.trim()}`)
        .join(', ')
        .slice(0, 300);

      const deliveryDate = draft.deliveryDate || getTodayIso();
      const dateLabel = formatShortDateLabel(deliveryDate);
      const deliveryId = makeId('del');
      const orderEntryId = makeId('ord');
      const payEntryId = makeId('pay');

      const prevDue = customer.balanceDue;
      const cleanPaidNow = Math.max(0, Math.round(options.paidNow || 0));
      const newBalance = options.addToBalance
        ? Math.max(0, prevDue + orderTotal - cleanPaidNow)
        : Math.max(0, prevDue - cleanPaidNow);

      const newStatus =
        newBalance === 0
          ? `Settled ${dateLabel}`
          : cleanPaidNow > 0
            ? `Part paid ${dateLabel}`
            : prevDue > 0
              ? customer.statusText
              : `Due from ${dateLabel}`;

      const customersCol = getShopSubPath(uid, effectiveShopKey, 'customers');
      const deliveriesCol = getShopSubPath(uid, effectiveShopKey, 'deliveries');

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, deliveriesCol, deliveryId), {
          ownerId: uid,
          customerId: customer.id,
          customerName: customer.name.slice(0, 80),
          itemsSummary,
          amount: orderTotal,
          prevDue,
          deliveryDate,
          slotLabel: draft.slotLabel.trim().slice(0, 60),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, customersCol, customer.id, 'timeline', orderEntryId), {
          ownerId: uid,
          customerId: customer.id,
          entryType: newBalance > prevDue ? 'order_due' : 'order',
          dateLabel,
          title: `${dateLabel} · ${newBalance > prevDue ? 'Order (Due)' : 'Order'}`,
          description: draft.slotLabel ? `${itemsSummary} (${draft.slotLabel})` : itemsSummary,
          amount: orderTotal,
          createdAt: serverTimestamp(),
        });

        if (cleanPaidNow > 0) {
          batch.set(doc(db, customersCol, customer.id, 'timeline', payEntryId), {
            ownerId: uid,
            customerId: customer.id,
            entryType: 'payment',
            dateLabel,
            title: `${dateLabel} · Payment`,
            description: `Paid ₹${cleanPaidNow.toLocaleString('en-IN')} at order confirmation. Balance: ₹${newBalance.toLocaleString('en-IN')}`,
            amount: -cleanPaidNow,
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, customersCol, customer.id), {
          balanceDue: newBalance,
          statusText: newStatus.slice(0, 80),
          promisedDate: newBalance === 0 ? '' : customer.promisedDate || '',
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        const paymentNoteParts = [
          cleanPaidNow > 0 ? `Paid ₹${cleanPaidNow} with order` : '',
          draft.paymentOrPromiseMentioned || '',
        ].filter(Boolean);

        await apiFetch('/api/orders/confirm', {
          method: 'POST',
          body: JSON.stringify({
            customerId: customer.id,
            customerName: customer.name,
            originalMessage: draft.originalMessage,
            itemsSummary,
            orderTotal,
            newBalance,
            deliveryDate,
            slotLabel: draft.slotLabel,
            paymentOrPromiseMentioned: paymentNoteParts.join('; '),
            preferredLanguage: customer.preferredLanguage,
            orderId: deliveryId,
          }),
        });

        setDraftOrder(null);
        await loadCustomerDetails(customer.id);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Order saved to khata, but memory save failed.';
        setSyncError(msg);
      }
    },
    [customers, user, effectiveShopKey, loadCustomerDetails],
  );

  const logReminderSent = useCallback(
    async (customerId: string, lang: ReminderLang) => {
      if (!user || !effectiveShopKey) return;
      const customer = customers.find((c) => c.id === customerId);
      if (!customer) return;
      const today = getTodayIso();
      const dateLabel = formatShortDateLabel(today);
      const langLabel = lang === 'bn' ? 'Bengali' : lang === 'hi' ? 'Hindi' : 'English';
      const entryId = makeId('rem');

      const path = `${getShopSubPath(user.uid, effectiveShopKey, 'customers')}/${customerId}/timeline/${entryId}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: user.uid,
          customerId,
          entryType: 'reminder',
          dateLabel,
          title: `${dateLabel} · Reminder`,
          description: `WhatsApp payment reminder prepared (${langLabel}) for ₹${customer.balanceDue.toLocaleString('en-IN')}`,
          amount: 0,
          createdAt: serverTimestamp(),
        });
        await loadCustomerDetails(customerId);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [customers, user, effectiveShopKey, loadCustomerDetails],
  );

  const value: KhataContextValue = {
    user,
    authReady,
    cloudLoading,
    needsOnboarding,
    onboardingStep,
    finishOnboarding,
    resetSuccessMessage,
    clearResetSuccessMessage,
    authError,
    syncError,
    clearSyncError,
    resetError,
    clearResetError,
    resettingShop,
    shops,
    activeShop,
    activeShopKey: effectiveShopKey,
    priceList,
    switchShop,
    registerFreshShop,
    loadDemoShop,
    addPriceListItem,
    removePriceListItem,
    resetAndStartFresh,
    customers,
    deliveries,
    timelines,
    memoryContexts,
    draftOrder,
    setDraftOrder,
    signInWithGoogle,
    signOutGoogle,
    loadCustomerDetails,
    loadAllTimelinesForReport,
    fetchCustomerMemory,
    markDelivered,
    updatePendingOrder,
    recordPayment,
    addPromise,
    updatePreferredLanguage,
    addCustomer,
    forgetCustomer,
    confirmDraftOrder,
    logReminderSent,
  };

  return <KhataContext.Provider value={value}>{children}</KhataContext.Provider>;
}

export function useKhata(): KhataContextValue {
  const ctx = useContext(KhataContext);
  if (!ctx) {
    throw new Error('useKhata must be used within a KhataProvider');
  }
  return ctx;
}
