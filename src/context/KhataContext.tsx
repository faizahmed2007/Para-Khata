import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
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
  buildDemoCustomers,
  formatShortDateLabel,
  getTodayIso,
  SHOP_LOCALITY,
  SHOP_NAME,
} from '../data/seedData';
import { apiFetch } from '../lib/api';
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
  ReminderLang,
  TimelineEntry,
} from '../types/khata';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface KhataContextValue {
  user: User | null;
  authReady: boolean;
  profileSeeded: boolean;
  cloudLoading: boolean;
  authError: string | null;
  syncError: string | null;
  clearSyncError: () => void;
  customers: Customer[];
  deliveries: Delivery[];
  timelines: Record<string, TimelineEntry[]>;
  memoryContexts: Record<string, MemoryContextResponse>;
  draftOrder: DraftOrderState | null;
  setDraftOrder: (draft: DraftOrderState | null) => void;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  loadCustomerDetails: (customerId: string) => Promise<void>;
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

export function KhataProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileSeeded, setProfileSeeded] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [timelines, setTimelines] = useState<Record<string, TimelineEntry[]>>({});
  const [memoryContexts, setMemoryContexts] = useState<Record<string, MemoryContextResponse>>({});
  const [draftOrder, setDraftOrder] = useState<DraftOrderState | null>(null);

  const clearSyncError = useCallback(() => setSyncError(null), []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileSeeded(false);
        setCustomers([]);
        setDeliveries([]);
        setTimelines({});
        setMemoryContexts({});
        setDraftOrder(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const uid = user.uid;

    async function checkProfile() {
      setCloudLoading(true);
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!active) return;
        setProfileSeeded(Boolean(snap.exists() && snap.data()?.seeded === true));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      } finally {
        if (active) setCloudLoading(false);
      }
    }

    checkProfile();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !profileSeeded) return;
    const uid = user.uid;

    const customersPath = `users/${uid}/customers`;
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

    const deliveriesPath = `users/${uid}/deliveries`;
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

    return () => {
      unsubCustomers();
      unsubDeliveries();
    };
  }, [authReady, user, profileSeeded]);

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

  const resetDemoData = useCallback(async () => {
    if (!user) return;
    const uid = user.uid;
    setCloudLoading(true);
    setSyncError(null);

    try {
      // 1. Read existing customers and deliveries so we can delete them cleanly
      const [existingCustSnap, existingDelSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'customers'), where('ownerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'users', uid, 'deliveries'), where('ownerId', '==', uid), limit(50))),
      ]);

      // Forget Geniffy memory for existing + demo customer IDs
      const idsToForget = new Set<string>([
        'rina_das',
        'sourav_sen',
        ...existingCustSnap.docs.map((d) => d.id),
      ]);
      for (const cid of idsToForget) {
        try {
          await apiFetch('/api/memory/forget', {
            method: 'POST',
            body: JSON.stringify({ customerId: cid }),
          });
        } catch (err) {
          // If Geniffy key is missing/unconfigured, still allow Firestore demo reset and surface info
          console.warn(`Geniffy forget skipped for ${cid}:`, err);
        }
      }

      const batch = writeBatch(db);

      for (const delDoc of existingDelSnap.docs) {
        batch.delete(delDoc.ref);
      }

      for (const custDoc of existingCustSnap.docs) {
        const [tSnap, mSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'users', uid, 'customers', custDoc.id, 'timeline'),
              where('ownerId', '==', uid),
              where('customerId', '==', custDoc.id),
              limit(50),
            ),
          ),
          getDocs(
            query(
              collection(db, 'users', uid, 'customers', custDoc.id, 'rememberedItems'),
              where('ownerId', '==', uid),
              where('customerId', '==', custDoc.id),
              limit(50),
            ),
          ),
        ]);
        tSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        mSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        batch.delete(custDoc.ref);
      }

      const profileRef = doc(db, 'users', uid);
      const profileSnap = await getDoc(profileRef);
      if (profileSnap.exists()) {
        batch.update(profileRef, {
          shopName: SHOP_NAME,
          locality: SHOP_LOCALITY,
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(profileRef, {
          ownerId: uid,
          shopName: SHOP_NAME,
          locality: SHOP_LOCALITY,
          seeded: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const demoCustomers = buildDemoCustomers(uid);
      for (const c of demoCustomers) {
        batch.set(doc(db, 'users', uid, 'customers', c.id), {
          ownerId: uid,
          name: c.name,
          phone: c.phone,
          lane: c.lane,
          balanceDue: 0,
          statusText: 'Settled',
          promisedDate: '',
          preferredLanguage: c.preferredLanguage,
          deliveryPreference: c.deliveryPreference,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setTimelines({});
      setMemoryContexts({});
      setDraftOrder(null);
      setProfileSeeded(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    } finally {
      setCloudLoading(false);
    }
  }, [user]);

  const loadCustomerDetails = useCallback(
    async (customerId: string) => {
      if (!profileSeeded || !user) return;
      const uid = user.uid;
      const timelinePath = `users/${uid}/customers/${customerId}/timeline`;
      try {
        const tSnap = await getDocs(
          query(
            collection(db, timelinePath),
            where('ownerId', '==', uid),
            where('customerId', '==', customerId),
            limit(50),
          ),
        );

        const fetchedTimeline: TimelineEntry[] = tSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TimelineEntry, 'id'>),
        }));
        fetchedTimeline.sort((a, b) => {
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

        setTimelines((prev) => ({ ...prev, [customerId]: fetchedTimeline }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, timelinePath);
      }
    },
    [profileSeeded, user],
  );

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
      if (!user) return;
      const target = deliveries.find((d) => d.id === deliveryId);
      if (!target || target.status === 'delivered') return;

      const path = `users/${user.uid}/deliveries/${deliveryId}`;
      try {
        await updateDoc(doc(db, path), {
          status: 'delivered',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [deliveries, user],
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
      if (!user) return;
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

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid, 'deliveries', deliveryId), {
          itemsSummary: cleanSummary,
          amount: cleanAmount,
          deliveryDate: cleanDate,
          slotLabel: cleanSlot,
          updatedAt: serverTimestamp(),
        });

        batch.update(doc(db, 'users', uid, 'customers', customer.id), {
          balanceDue: newBalance,
          statusText: newStatus.slice(0, 80),
          promisedDate: customer.promisedDate || '',
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'users', uid, 'customers', customer.id, 'timeline', entryId), {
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
    [user, deliveries, customers, loadCustomerDetails],
  );

  const recordPayment = useCallback(
    async (customerId: string, amount: number, methodLabel = 'UPI') => {
      if (!user) return;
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

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid, 'customers', customerId), {
          balanceDue: newBalance,
          statusText: newStatus,
          promisedDate: newPromisedDate,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'customers', customerId, 'timeline', entryId), {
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
    [customers, user, loadCustomerDetails],
  );

  const addPromise = useCallback(
    async (customerId: string, description: string, promisedDateIso: string) => {
      if (!user) return;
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

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid, 'customers', customerId), {
          balanceDue: customer.balanceDue,
          statusText: cleanStatus,
          promisedDate: cleanPromiseIso,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'customers', customerId, 'timeline', entryId), {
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
    [customers, user, loadCustomerDetails],
  );

  const updatePreferredLanguage = useCallback(
    async (customerId: string, lang: ReminderLang) => {
      if (!user) return;
      const path = `users/${user.uid}/customers/${customerId}`;
      try {
        await updateDoc(doc(db, path), {
          preferredLanguage: lang,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user],
  );

  const addCustomer = useCallback(
    async (input: {
      name: string;
      phone: string;
      lane: string;
      deliveryPreference: string;
      preferredLanguage: ReminderLang;
    }): Promise<Customer> => {
      if (!user) throw new Error('Please sign in first.');
      const uid = user.uid;
      const id = makeId('cust');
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

      const path = `users/${uid}/customers/${id}`;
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
    [user],
  );

  const forgetCustomer = useCallback(
    async (customerId: string) => {
      if (!user) return;
      const uid = user.uid;

      // 1. Delete customer's labelled sources in Geniffy first (without deleting whole shop space)
      await apiFetch('/api/memory/forget', {
        method: 'POST',
        body: JSON.stringify({ customerId }),
      });

      // 2. Delete all Firestore rows for this customer
      try {
        const [tSnap, mSnap, dSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'users', uid, 'customers', customerId, 'timeline'),
              where('ownerId', '==', uid),
              where('customerId', '==', customerId),
              limit(50),
            ),
          ),
          getDocs(
            query(
              collection(db, 'users', uid, 'customers', customerId, 'rememberedItems'),
              where('ownerId', '==', uid),
              where('customerId', '==', customerId),
              limit(50),
            ),
          ),
          getDocs(
            query(
              collection(db, 'users', uid, 'deliveries'),
              where('ownerId', '==', uid),
              limit(50),
            ),
          ),
        ]);

        const batch = writeBatch(db);
        tSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        mSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        dSnap.docs
          .filter((docSnap) => docSnap.data()?.customerId === customerId)
          .forEach((docSnap) => batch.delete(docSnap.ref));
        batch.delete(doc(db, 'users', uid, 'customers', customerId));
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
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/customers/${customerId}`);
      }
    },
    [user],
  );

  const confirmDraftOrder = useCallback(
    async (
      draft: DraftOrderState,
      options: { addToBalance: boolean; paidNow: number },
    ) => {
      if (!user) return;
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

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'deliveries', deliveryId), {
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

        batch.set(doc(db, 'users', uid, 'customers', customer.id, 'timeline', orderEntryId), {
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
          batch.set(doc(db, 'users', uid, 'customers', customer.id, 'timeline', payEntryId), {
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

        batch.update(doc(db, 'users', uid, 'customers', customer.id), {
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
    [customers, user, loadCustomerDetails],
  );

  const logReminderSent = useCallback(
    async (customerId: string, lang: ReminderLang) => {
      if (!user) return;
      const customer = customers.find((c) => c.id === customerId);
      if (!customer) return;
      const today = getTodayIso();
      const dateLabel = formatShortDateLabel(today);
      const langLabel = lang === 'bn' ? 'Bengali' : lang === 'hi' ? 'Hindi' : 'English';
      const entryId = makeId('rem');

      const path = `users/${user.uid}/customers/${customerId}/timeline/${entryId}`;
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
    [customers, user, loadCustomerDetails],
  );

  const value: KhataContextValue = {
    user,
    authReady,
    profileSeeded,
    cloudLoading,
    authError,
    syncError,
    clearSyncError,
    customers,
    deliveries,
    timelines,
    memoryContexts,
    draftOrder,
    setDraftOrder,
    signInWithGoogle,
    signOutGoogle,
    resetDemoData,
    loadCustomerDetails,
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
