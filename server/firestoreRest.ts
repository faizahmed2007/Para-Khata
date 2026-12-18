import crypto from 'crypto';
import { readFirebaseConfig } from './auth.ts';
import type { ErrorWithRequestId } from './memory.ts';
import { MAA_TARA_PRICE_LIST, type CustomPriceEntry } from './pricing.ts';

export type ShopType = 'Kirana' | 'Wholesaler' | 'Home kitchen' | 'Other';
export type ReminderLang = 'en' | 'bn' | 'hi';

export interface ShopDocument {
  ownerId: string;
  shopKey: string;
  shopName: string;
  locality: string;
  ownerName: string;
  phone: string;
  shopType: ShopType;
  preferredLanguage: ReminderLang;
  isDemo: boolean;
}

export interface UserProfileDocument {
  ownerId: string;
  shopName: string;
  locality: string;
  activeShopId?: string;
  seeded: boolean;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

function getFirestoreBaseUrl(): { baseUrl: string; dbPath: string; apiKey: string } {
  const cfg = readFirebaseConfig();
  const databaseId = cfg.firestoreDatabaseId || '(default)';
  const dbPath = `projects/${cfg.projectId}/databases/${databaseId}/documents`;
  const baseUrl = `https://firestore.googleapis.com/v1/${dbPath}`;
  return { baseUrl, dbPath, apiKey: cfg.apiKey };
}

function createFirestoreError(
  action: string,
  status: number,
  bodyText: string,
  requestId: string,
): ErrorWithRequestId {
  console.error(`[FirestoreREST] ${action} failed (status=${status}, requestId=${requestId}): ${bodyText}`);
  const err = new Error(`Firestore ${action} failed (${status}): ${bodyText.slice(0, 200)}`) as ErrorWithRequestId;
  err.requestId = requestId;
  return err;
}

async function firestoreFetch<T>(
  url: string,
  idToken: string,
  requestId: string,
  action: string,
  init: RequestInit = {},
): Promise<T> {
  const { apiKey } = getFirestoreBaseUrl();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${idToken}`);
  if (apiKey) {
    headers.set('x-goog-api-key', apiKey);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    console.error(`[FirestoreREST] ${action} network error (requestId=${requestId}): ${msg}`);
    const err = new Error(`Firestore ${action} network error: ${msg}`) as ErrorWithRequestId;
    err.requestId = requestId;
    throw err;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw createFirestoreError(action, res.status, text, requestId);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function strVal(v: string): FirestoreValue {
  return { stringValue: v };
}

function boolVal(v: boolean): FirestoreValue {
  return { booleanValue: v };
}

function numVal(v: number): FirestoreValue {
  return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
}

function readStr(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = ''): string {
  return fields?.[key]?.stringValue ?? fallback;
}

function readBool(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = false): boolean {
  return typeof fields?.[key]?.booleanValue === 'boolean' ? fields[key].booleanValue! : fallback;
}

function readNum(fields: Record<string, FirestoreValue> | undefined, key: string, fallback = 0): number {
  const f = fields?.[key];
  if (!f) return fallback;
  if (f.integerValue !== undefined) return Number(f.integerValue) || fallback;
  if (f.doubleValue !== undefined) return Number(f.doubleValue) || fallback;
  return fallback;
}

function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

export function generateFreshShopId(): string {
  return `shop_${crypto.randomBytes(6).toString('hex')}`;
}

async function getDocumentOrNull(
  relativePath: string,
  idToken: string,
  requestId: string,
): Promise<FirestoreDocument | null> {
  const { baseUrl, apiKey } = getFirestoreBaseUrl();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };
  if (apiKey) headers['x-goog-api-key'] = apiKey;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/${relativePath}`, { headers });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    console.error(`[FirestoreREST] get(${relativePath}) network error (requestId=${requestId}): ${msg}`);
    const err = new Error(`Firestore get(${relativePath}) failed: ${msg}`) as ErrorWithRequestId;
    err.requestId = requestId;
    throw err;
  }

  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw createFirestoreError(`get(${relativePath})`, res.status, text, requestId);
  }
  return (await res.json()) as FirestoreDocument;
}

async function runOwnerQuery(
  parentRelativePath: string,
  collectionId: string,
  ownerUid: string,
  idToken: string,
  requestId: string,
  extraFilter?: { field: string; value: string },
): Promise<FirestoreDocument[]> {
  const { baseUrl } = getFirestoreBaseUrl();
  const parentUrl = parentRelativePath ? `${baseUrl}/${parentRelativePath}` : baseUrl;

  const filters = [
    {
      fieldFilter: {
        field: { fieldPath: 'ownerId' },
        op: 'EQUAL',
        value: { stringValue: ownerUid },
      },
    },
  ];
  if (extraFilter) {
    filters.push({
      fieldFilter: {
        field: { fieldPath: extraFilter.field },
        op: 'EQUAL',
        value: { stringValue: extraFilter.value },
      },
    });
  }

  const where =
    filters.length === 1
      ? filters[0]
      : { compositeFilter: { op: 'AND', filters } };

  const rows = await firestoreFetch<Array<{ document?: FirestoreDocument }>>(
    `${parentUrl}:runQuery`,
    idToken,
    requestId,
    `runQuery(${parentRelativePath}/${collectionId})`,
    {
      method: 'POST',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where,
          limit: 500,
        },
      }),
    },
  );

  return rows.map((r) => r.document).filter((d): d is FirestoreDocument => Boolean(d?.name));
}

interface CommitWrite {
  update?: {
    name: string;
    fields: Record<string, FirestoreValue>;
  };
  delete?: string;
  updateTransforms?: Array<{
    fieldPath: string;
    setToServerValue: 'REQUEST_TIME';
  }>;
}

async function commitWritesInBatches(
  writes: CommitWrite[],
  idToken: string,
  requestId: string,
  action: string,
): Promise<void> {
  if (writes.length === 0) return;
  const { baseUrl } = getFirestoreBaseUrl();
  const commitUrl = baseUrl.replace(/\/documents$/, '/documents:commit');
  const chunkSize = 400;

  for (let i = 0; i < writes.length; i += chunkSize) {
    const chunk = writes.slice(i, i + chunkSize);
    await firestoreFetch(commitUrl, idToken, requestId, `${action}#${i}`, {
      method: 'POST',
      body: JSON.stringify({ writes: chunk }),
    });
  }
}

export async function getUserProfile(
  ownerUid: string,
  idToken: string,
  requestId: string,
): Promise<UserProfileDocument | null> {
  const doc = await getDocumentOrNull(`users/${ownerUid}`, idToken, requestId);
  if (!doc) return null;
  return {
    ownerId: readStr(doc.fields, 'ownerId', ownerUid),
    shopName: readStr(doc.fields, 'shopName', ''),
    locality: readStr(doc.fields, 'locality', ''),
    activeShopId: readStr(doc.fields, 'activeShopId', ''),
    seeded: readBool(doc.fields, 'seeded', false),
  };
}

export async function listOwnerShops(
  ownerUid: string,
  idToken: string,
  requestId: string,
): Promise<ShopDocument[]> {
  const docs = await runOwnerQuery(`users/${ownerUid}`, 'shops', ownerUid, idToken, requestId);
  return docs.map((d) => {
    const shopKey = readStr(d.fields, 'shopKey', docIdFromName(d.name));
    const langRaw = readStr(d.fields, 'preferredLanguage', 'en');
    const typeRaw = readStr(d.fields, 'shopType', 'Kirana');
    return {
      ownerId: readStr(d.fields, 'ownerId', ownerUid),
      shopKey,
      shopName: readStr(d.fields, 'shopName', 'Shop'),
      locality: readStr(d.fields, 'locality', ''),
      ownerName: readStr(d.fields, 'ownerName', ''),
      phone: readStr(d.fields, 'phone', ''),
      shopType:
        typeRaw === 'Wholesaler' || typeRaw === 'Home kitchen' || typeRaw === 'Other'
          ? typeRaw
          : 'Kirana',
      preferredLanguage: langRaw === 'bn' || langRaw === 'hi' ? langRaw : 'en',
      isDemo: readBool(d.fields, 'isDemo', false),
    };
  });
}

/**
 * Resolves the active shop strictly from the verified owner's Firestore record,
 * NEVER trusting shopId from request bodies.
 */
export async function resolveOwnerActiveShop(
  ownerUid: string,
  idToken: string,
  requestId: string,
): Promise<{ shopId: string; shop: ShopDocument | null }> {
  const [profile, shops] = await Promise.all([
    getUserProfile(ownerUid, idToken, requestId),
    listOwnerShops(ownerUid, idToken, requestId),
  ]);

  if (profile?.activeShopId) {
    const match = shops.find(
      (s) => s.shopKey === profile.activeShopId && s.ownerId === ownerUid,
    );
    if (match) {
      return { shopId: match.shopKey, shop: match };
    }
    // Legacy default root workspace support if activeShopId is 'default'
    if (profile.activeShopId === 'default' && profile.seeded) {
      return { shopId: `legacy_${ownerUid}`, shop: null };
    }
  }

  if (shops.length > 0) {
    const first = shops[0];
    return { shopId: first.shopKey, shop: first };
  }

  return { shopId: '', shop: null };
}

export async function createShopProfile(
  ownerUid: string,
  idToken: string,
  requestId: string,
  input: {
    shopId: string;
    shopName: string;
    ownerName: string;
    locality: string;
    phone: string;
    shopType: ShopType;
    preferredLanguage: ReminderLang;
    isDemo: boolean;
  },
): Promise<ShopDocument> {
  const { dbPath } = getFirestoreBaseUrl();
  const existingProfile = await getDocumentOrNull(`users/${ownerUid}`, idToken, requestId);

  const profileTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ];
  const profileFields: Record<string, FirestoreValue> = {
    ownerId: strVal(ownerUid),
    shopName: strVal(input.shopName.slice(0, 80)),
    locality: strVal((input.locality || 'Local').slice(0, 80)),
    activeShopId: strVal(input.shopId),
    seeded: boolVal(true),
  };

  if (existingProfile?.fields?.createdAt?.timestampValue) {
    profileFields.createdAt = existingProfile.fields.createdAt;
  } else {
    profileTransforms.push({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' });
  }

  const shopFields: Record<string, FirestoreValue> = {
    ownerId: strVal(ownerUid),
    shopKey: strVal(input.shopId),
    shopName: strVal(input.shopName.slice(0, 80)),
    locality: strVal(input.locality.slice(0, 80)),
    ownerName: strVal(input.ownerName.slice(0, 80)),
    phone: strVal(input.phone.slice(0, 24)),
    shopType: strVal(input.shopType),
    preferredLanguage: strVal(input.preferredLanguage),
    isDemo: boolVal(input.isDemo),
  };

  const writes: CommitWrite[] = [
    {
      update: {
        name: `${dbPath}/users/${ownerUid}`,
        fields: profileFields,
      },
      updateTransforms: profileTransforms,
    },
    {
      update: {
        name: `${dbPath}/users/${ownerUid}/shops/${input.shopId}`,
        fields: shopFields,
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  await commitWritesInBatches(writes, idToken, requestId, 'createShopProfile');

  return {
    ownerId: ownerUid,
    shopKey: input.shopId,
    shopName: input.shopName,
    locality: input.locality,
    ownerName: input.ownerName,
    phone: input.phone,
    shopType: input.shopType,
    preferredLanguage: input.preferredLanguage,
    isDemo: input.isDemo,
  };
}

export async function seedDemoShopData(
  ownerUid: string,
  ownerDisplayName: string,
  idToken: string,
  requestId: string,
  shopId: string,
): Promise<ShopDocument> {
  const { dbPath } = getFirestoreBaseUrl();
  const createdShop = await createShopProfile(ownerUid, idToken, requestId, {
    shopId,
    shopName: 'Maa Tara Stores (demo)',
    ownerName: ownerDisplayName || 'Maa Tara Owner',
    locality: 'Ballygunge',
    phone: '+91 90000 00000',
    shopType: 'Kirana',
    preferredLanguage: 'bn',
    isDemo: true,
  });

  const demoCustomers = [
    {
      id: `${shopId}_rina_das`,
      name: 'Rina Das',
      phone: '+91 90000 11111',
      lane: 'Lake Terrace',
      preferredLanguage: 'bn',
      deliveryPreference: 'Evening',
    },
    {
      id: `${shopId}_sourav_sen`,
      name: 'Sourav Sen',
      phone: '+91 90000 22222',
      lane: 'Gariahat Rd',
      preferredLanguage: 'en',
      deliveryPreference: 'Morning',
    },
  ];

  const writes: CommitWrite[] = [];

  for (const c of demoCustomers) {
    writes.push({
      update: {
        name: `${dbPath}/users/${ownerUid}/shops/${shopId}/customers/${c.id}`,
        fields: {
          ownerId: strVal(ownerUid),
          name: strVal(c.name),
          phone: strVal(c.phone),
          lane: strVal(c.lane),
          balanceDue: numVal(0),
          statusText: strVal('Settled'),
          promisedDate: strVal(''),
          preferredLanguage: strVal(c.preferredLanguage),
          deliveryPreference: strVal(c.deliveryPreference),
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  for (const rateItem of MAA_TARA_PRICE_LIST) {
    const cleanItemId = rateItem.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    writes.push({
      update: {
        name: `${dbPath}/users/${ownerUid}/shops/${shopId}/priceList/${cleanItemId}`,
        fields: {
          ownerId: strVal(ownerUid),
          name: strVal(rateItem.canonicalName),
          unit: strVal(rateItem.unit),
          rate: numVal(rateItem.rate),
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  await commitWritesInBatches(writes, idToken, requestId, 'seedDemoShopData');
  return createdShop;
}

export async function getShopPriceList(
  ownerUid: string,
  shopId: string,
  idToken: string,
  requestId: string,
): Promise<CustomPriceEntry[]> {
  if (!shopId || shopId.startsWith('legacy_')) {
    return [];
  }
  const docs = await runOwnerQuery(
    `users/${ownerUid}/shops/${shopId}`,
    'priceList',
    ownerUid,
    idToken,
    requestId,
  );
  return docs.map((d) => {
    const unitRaw = readStr(d.fields, 'unit', 'kg');
    const unit: CustomPriceEntry['unit'] =
      unitRaw === 'L' || unitRaw === 'g' || unitRaw === '500 g' || unitRaw === 'pkt' || unitRaw === 'pc'
        ? unitRaw
        : 'kg';
    return {
      id: docIdFromName(d.name),
      name: readStr(d.fields, 'name', 'Item'),
      unit,
      rate: Math.max(0, readNum(d.fields, 'rate', 0)),
    };
  });
}

export async function addShopPriceListItem(
  ownerUid: string,
  shopId: string,
  idToken: string,
  requestId: string,
  item: { name: string; unit: CustomPriceEntry['unit']; rate: number },
): Promise<CustomPriceEntry> {
  const { dbPath } = getFirestoreBaseUrl();
  const itemId = `item_${crypto.randomBytes(5).toString('hex')}`;
  await commitWritesInBatches(
    [
      {
        update: {
          name: `${dbPath}/users/${ownerUid}/shops/${shopId}/priceList/${itemId}`,
          fields: {
            ownerId: strVal(ownerUid),
            name: strVal(item.name.trim().slice(0, 80)),
            unit: strVal(item.unit),
            rate: numVal(Math.max(0, Math.round(item.rate))),
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ],
    idToken,
    requestId,
    'addShopPriceListItem',
  );

  return {
    id: itemId,
    name: item.name.trim().slice(0, 80),
    unit: item.unit,
    rate: Math.max(0, Math.round(item.rate)),
  };
}

export async function deleteShopPriceListItem(
  ownerUid: string,
  shopId: string,
  itemId: string,
  idToken: string,
  requestId: string,
): Promise<void> {
  const { dbPath } = getFirestoreBaseUrl();
  const existing = await getDocumentOrNull(
    `users/${ownerUid}/shops/${shopId}/priceList/${itemId}`,
    idToken,
    requestId,
  );
  if (!existing) return;
  await commitWritesInBatches(
    [{ delete: `${dbPath}/users/${ownerUid}/shops/${shopId}/priceList/${itemId}` }],
    idToken,
    requestId,
    'deleteShopPriceListItem',
  );
}

/**
 * Deletes every Firestore document for a shop (customers, timelines, deliveries, priceList, shop doc)
 * using batched deletes, then clears activeShopId on the owner profile so the owner returns to onboarding.
 * Idempotent: deleting when already absent succeeds cleanly.
 */
export async function deleteAllShopDocuments(
  ownerUid: string,
  shopId: string,
  idToken: string,
  requestId: string,
): Promise<{ deletedDocuments: number }> {
  const { dbPath } = getFirestoreBaseUrl();
  const writes: CommitWrite[] = [];

  if (shopId && !shopId.startsWith('legacy_')) {
    const shopBase = `users/${ownerUid}/shops/${shopId}`;
    const [customers, deliveries, priceList] = await Promise.all([
      runOwnerQuery(shopBase, 'customers', ownerUid, idToken, requestId),
      runOwnerQuery(shopBase, 'deliveries', ownerUid, idToken, requestId),
      runOwnerQuery(shopBase, 'priceList', ownerUid, idToken, requestId),
    ]);

    for (const c of customers) {
      const custId = docIdFromName(c.name);
      const timelineDocs = await runOwnerQuery(
        `${shopBase}/customers/${custId}`,
        'timeline',
        ownerUid,
        idToken,
        requestId,
        { field: 'customerId', value: custId },
      );
      for (const t of timelineDocs) {
        writes.push({ delete: t.name });
      }
      writes.push({ delete: c.name });
    }

    for (const d of deliveries) {
      writes.push({ delete: d.name });
    }

    for (const p of priceList) {
      writes.push({ delete: p.name });
    }

    const shopDoc = await getDocumentOrNull(shopBase, idToken, requestId);
    if (shopDoc?.name) {
      writes.push({ delete: shopDoc.name });
    }
  } else if (shopId.startsWith('legacy_')) {
    // Also clean legacy root subcollections if an older account had a 'default' workspace
    const rootBase = `users/${ownerUid}`;
    const [customers, deliveries] = await Promise.all([
      runOwnerQuery(rootBase, 'customers', ownerUid, idToken, requestId),
      runOwnerQuery(rootBase, 'deliveries', ownerUid, idToken, requestId),
    ]);
    for (const c of customers) {
      const custId = docIdFromName(c.name);
      const timelineDocs = await runOwnerQuery(
        `${rootBase}/customers/${custId}`,
        'timeline',
        ownerUid,
        idToken,
        requestId,
        { field: 'customerId', value: custId },
      );
      for (const t of timelineDocs) {
        writes.push({ delete: t.name });
      }
      writes.push({ delete: c.name });
    }
    for (const d of deliveries) {
      writes.push({ delete: d.name });
    }
  }

  // Clear activeShopId on /users/{ownerUid} so onboarding opens fresh without ever reusing old shopId
  const profileDoc = await getDocumentOrNull(`users/${ownerUid}`, idToken, requestId);
  if (profileDoc?.fields) {
    const profileFields: Record<string, FirestoreValue> = {
      ownerId: strVal(ownerUid),
      shopName: strVal(readStr(profileDoc.fields, 'shopName', 'Para Khata')),
      locality: strVal(readStr(profileDoc.fields, 'locality', 'Local')),
      activeShopId: strVal(''),
      seeded: boolVal(false),
    };
    if (profileDoc.fields.createdAt?.timestampValue) {
      profileFields.createdAt = profileDoc.fields.createdAt;
    }
    writes.push({
      update: {
        name: `${dbPath}/users/${ownerUid}`,
        fields: profileFields,
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    });
  }

  const deletedDocuments = writes.filter((w) => Boolean(w.delete)).length;
  await commitWritesInBatches(writes, idToken, requestId, 'deleteAllShopDocuments');
  return { deletedDocuments };
}
