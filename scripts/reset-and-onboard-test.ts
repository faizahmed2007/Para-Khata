/**
 * Verification test for:
 * 1. Create Shop 1 -> add customer & order -> verify memory & Firestore rows exist -> resetShop -> verify empty & idempotent.
 * 2. Safety check: if resetShop fails with requestId, Firestore rows are kept untouched.
 * 3. Register Shop 2 -> brand-new shopId, zero leak from Shop 1.
 * 4. Cross-owner isolation: Owner B cannot reset Owner A's shop.
 *
 * Run with: npx tsx scripts/reset-and-onboard-test.ts
 * If GENIFFY_API_KEY is set, Geniffy calls execute against the live Geniffy API.
 * Otherwise, fetch is intercepted for local deterministic multi-space Geniffy + Firestore verification.
 */
import assert from 'node:assert/strict';
import {
  createShopProfile,
  deleteAllShopDocuments,
  generateFreshShopId,
  listOwnerShops,
  resolveOwnerActiveShop,
} from '../server/firestoreRest.ts';
import { initShopSpace, recall, remember, resetShop } from '../server/memory.ts';

const USE_LIVE_GENIFFY = Boolean(process.env.GENIFFY_API_KEY);

interface MemRecord {
  id: number;
  text: string;
  said_at: string;
  project: string;
}

function setupLocalHarness() {
  if (!process.env.GENIFFY_API_KEY) {
    process.env.GENIFFY_API_KEY = 'gnf_test_local_harness_key';
  }

  let seqId = 1;
  // spaceName -> array of memories
  const geniffySpaces = new Map<string, MemRecord[]>();
  const geniffyTimezones = new Set<string>();
  let forceNextGeniffyDeleteFailure = false;

  // docFullPath (projects/.../documents/...) -> { fields }
  const firestoreDocs = new Map<string, Record<string, any>>();

  const originalFetch = globalThis.fetch;

  const normalizeDbPrefix = (fullName: string) => {
    const idx = fullName.indexOf('/documents/');
    return idx >= 0 ? fullName.slice(idx + '/documents/'.length) : fullName;
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const method = (init?.method || 'GET').toUpperCase();
    const headersObj = new Headers(init?.headers || {});

    // 1. Geniffy HTTP emulation (only when GENIFFY_API_KEY is not live)
    if (url.hostname === 'api.geniffy.com' || url.hostname === 'eu.api.geniffy.com') {
      if (USE_LIVE_GENIFFY) {
        return originalFetch(input, init);
      }

      const space = headersObj.get('X-Geniffy-Space') || '';
      const bodyJson = init?.body ? JSON.parse(String(init.body)) : {};

      if (method === 'PUT' && url.pathname === '/v1/timezone') {
        if (!geniffySpaces.has(space)) geniffySpaces.set(space, []);
        geniffyTimezones.add(space);
        return new Response(JSON.stringify({ timezone: bodyJson.timezone || 'Asia/Kolkata' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'POST' && url.pathname === '/v1/memories') {
        const list = geniffySpaces.get(space) || [];
        const id = seqId++;
        const project = bodyJson.labels?.project || '';
        list.push({
          id,
          text: String(bodyJson.text || ''),
          said_at: String(bodyJson.said_at || ''),
          project,
        });
        geniffySpaces.set(space, list);
        return new Response(
          JSON.stringify({
            source: {
              id: `src_${id}`,
              kind: 'note',
              title: bodyJson.title || 'Note',
              status: 'learned',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'POST' && url.pathname === '/v1/briefing') {
        const project = bodyJson.project || '';
        const list = (geniffySpaces.get(space) || []).filter((m) => !project || m.project === project);
        const briefing =
          list.length > 0 ? list.map((m) => m.text).join('\n') : 'Nothing is stored about this.';
        return new Response(
          JSON.stringify({ briefing, cursor: list.length }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'GET' && url.pathname === '/v1/memories') {
        const project = url.searchParams.get('project') || '';
        const list = (geniffySpaces.get(space) || [])
          .filter((m) => !project || m.project === project)
          .map((m) => ({
            id: m.id,
            text: m.text,
            kind: 'detail',
            status: 'current',
            said_at: m.said_at,
          }));
        return new Response(
          JSON.stringify({ memories: list, counts: {}, total: list.length, next: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'DELETE' && url.pathname.startsWith('/v1/spaces/')) {
        if (forceNextGeniffyDeleteFailure) {
          return new Response(
            JSON.stringify({
              error: { code: 'internal_error', message: 'Simulated Geniffy outage' },
            }),
            {
              status: 403,
              headers: {
                'Content-Type': 'application/json',
                'X-Request-Id': 'req_geniffy_fail_999',
              },
            },
          );
        }
        const targetSpace = decodeURIComponent(url.pathname.slice('/v1/spaces/'.length));
        if (!geniffySpaces.has(targetSpace)) {
          return new Response(
            JSON.stringify({ error: { code: 'not_found', message: 'Space not found' } }),
            { status: 404, headers: { 'Content-Type': 'application/json' } },
          );
        }
        geniffySpaces.delete(targetSpace);
        geniffyTimezones.delete(targetSpace);
        return new Response(null, { status: 204 });
      }

      return new Response(JSON.stringify({ error: { code: 'unhandled', message: url.pathname } }), {
        status: 404,
      });
    }

    // 2. Firestore REST API emulation (enforcing token uid == path uid ownership!)
    if (url.hostname === 'firestore.googleapis.com') {
      const authHeader = headersObj.get('Authorization') || '';
      const callerUid = authHeader.replace(/^Bearer token_/, '').trim();
      if (!callerUid) {
        return new Response('Unauthorized', { status: 401 });
      }

      // Single GET doc
      if (method === 'GET' && url.pathname.includes('/documents/')) {
        const rel = normalizeDbPrefix(url.pathname);
        if (!rel.startsWith(`users/${callerUid}`)) {
          return new Response('PERMISSION_DENIED: Cross-owner read blocked', { status: 403 });
        }
        const fields = firestoreDocs.get(rel);
        if (!fields) {
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            name: `projects/test/databases/(default)/documents/${rel}`,
            fields,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      // :commit batched writes/deletes
      if (method === 'POST' && url.pathname.endsWith('/documents:commit')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const writes = (body.writes || []) as Array<any>;
        for (const w of writes) {
          if (w.update) {
            const rel = normalizeDbPrefix(w.update.name);
            if (!rel.startsWith(`users/${callerUid}`)) {
              return new Response('PERMISSION_DENIED: Cross-owner write blocked', { status: 403 });
            }
            const nextFields = { ...(w.update.fields || {}) };
            for (const tr of w.updateTransforms || []) {
              if (tr.setToServerValue === 'REQUEST_TIME') {
                nextFields[tr.fieldPath] = { timestampValue: new Date().toISOString() };
              }
            }
            firestoreDocs.set(rel, nextFields);
          } else if (w.delete) {
            const rel = normalizeDbPrefix(w.delete);
            if (!rel.startsWith(`users/${callerUid}`)) {
              return new Response('PERMISSION_DENIED: Cross-owner delete blocked', { status: 403 });
            }
            firestoreDocs.delete(rel);
          }
        }
        return new Response(JSON.stringify({ writeResults: writes.map(() => ({})) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // :runQuery
      if (method === 'POST' && url.pathname.includes(':runQuery')) {
        const parentRel = normalizeDbPrefix(url.pathname.replace(/:runQuery$/, ''));
        if (!parentRel.startsWith(`users/${callerUid}`)) {
          return new Response('PERMISSION_DENIED: Cross-owner query blocked', { status: 403 });
        }
        const body = JSON.parse(String(init?.body || '{}'));
        const colId = body.structuredQuery?.from?.[0]?.collectionId || '';
        const prefix = `${parentRel}/${colId}/`;

        const results: Array<{ document: any }> = [];
        for (const [rel, fields] of firestoreDocs.entries()) {
          if (!rel.startsWith(prefix)) continue;
          const rest = rel.slice(prefix.length);
          if (rest.includes('/')) continue; // direct child collection only
          if (fields.ownerId?.stringValue !== callerUid) continue;
          results.push({
            document: {
              name: `projects/test/databases/(default)/documents/${rel}`,
              fields,
            },
          });
        }
        return new Response(JSON.stringify(results), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return originalFetch(input, init);
  }) as typeof fetch;

  return {
    firestoreDocs,
    geniffySpaces,
    setForcedGeniffyFailure(enabled: boolean) {
      forceNextGeniffyDeleteFailure = enabled;
    },
    seedDirectFirestoreDoc(relPath: string, fields: Record<string, any>) {
      firestoreDocs.set(relPath, fields);
    },
    countShopDocs(uid: string, shopId: string) {
      const prefix = `users/${uid}/shops/${shopId}`;
      let count = 0;
      for (const k of firestoreDocs.keys()) {
        if (k === prefix || k.startsWith(`${prefix}/`)) count++;
      }
      return count;
    },
  };
}

async function runTests() {
  const harness = setupLocalHarness();
  const ownerA = 'owner_alpha';
  const tokenA = `token_${ownerA}`;
  const ownerB = 'owner_bravo';
  const tokenB = `token_${ownerB}`;
  const reqId = 'test-req-001';

  // --- TEST 1: Create Shop 1, add customer & order, verify memory exists ---
  const shop1Id = generateFreshShopId();
  await initShopSpace(shop1Id, reqId);
  const shop1 = await createShopProfile(ownerA, tokenA, reqId, {
    shopId: shop1Id,
    shopName: 'Ananda Kirana',
    ownerName: 'Ananda Das',
    locality: 'Ballygunge',
    phone: '+91 90000 11111',
    shopType: 'Kirana',
    preferredLanguage: 'bn',
    isDemo: false,
  });
  assert.equal(shop1.shopKey, shop1Id);

  const cust1Id = `${shop1Id}_cust_test1`;
  harness.seedDirectFirestoreDoc(`users/${ownerA}/shops/${shop1Id}/customers/${cust1Id}`, {
    ownerId: { stringValue: ownerA },
    name: { stringValue: 'Test Buyer' },
    balanceDue: { integerValue: '350' },
  });
  harness.seedDirectFirestoreDoc(
    `users/${ownerA}/shops/${shop1Id}/customers/${cust1Id}/timeline/ord_1`,
    {
      ownerId: { stringValue: ownerA },
      customerId: { stringValue: cust1Id },
      entryType: { stringValue: 'order_due' },
      amount: { integerValue: '350' },
    },
  );
  harness.seedDirectFirestoreDoc(`users/${ownerA}/shops/${shop1Id}/deliveries/del_1`, {
    ownerId: { stringValue: ownerA },
    customerId: { stringValue: cust1Id },
  });
  harness.seedDirectFirestoreDoc(`users/${ownerA}/shops/${shop1Id}/priceList/item_rice`, {
    ownerId: { stringValue: ownerA },
    name: { stringValue: 'Miniket rice' },
  });

  await remember(
    shop1Id,
    cust1Id,
    'On 2026-12-18, Test Buyer ordered: 5 kg Miniket rice. Balance after order: ₹350.',
    '2026-12-18',
    { externalId: 'order-del_1', waitForLearning: USE_LIVE_GENIFFY },
  );

  const recalledBefore = await recall(shop1Id, cust1Id, 'Miniket rice balance');
  assert.match(recalledBefore, /Miniket rice/i, 'Geniffy recall must return saved order memory');
  assert.equal(harness.countShopDocs(ownerA, shop1Id), 5, 'Shop 1 must have all 5 Firestore docs');
  console.log('✓ Test 1a passed: Shop 1 created, customer/order stored in Firestore & Geniffy.');

  // --- TEST 2: Safety check — if Geniffy resetShop fails, Firestore docs MUST remain intact ---
  if (!USE_LIVE_GENIFFY) {
    harness.setForcedGeniffyFailure(true);
    let caughtErr: any = null;
    try {
      await resetShop(shop1Id, reqId);
      // Should never reach Firestore deletion
      await deleteAllShopDocuments(ownerA, shop1Id, tokenA, reqId);
    } catch (err) {
      caughtErr = err;
    } finally {
      harness.setForcedGeniffyFailure(false);
    }
    assert.ok(caughtErr, 'resetShop failure must abort reset');
    assert.ok(caughtErr.requestId, 'Error must carry requestId for logging & Retry UI');
    assert.equal(
      harness.countShopDocs(ownerA, shop1Id),
      5,
      'Firestore rows MUST remain untouched when Geniffy reset fails',
    );
    console.log(`✓ Test 1b passed: Failed Geniffy reset (requestId=${caughtErr.requestId}) preserved all Firestore docs.`);
  }

  // --- TEST 3: Call resetShop + deleteAllShopDocuments -> confirm briefing empty & rows gone + idempotent ---
  await resetShop(shop1Id, reqId);
  const delRes = await deleteAllShopDocuments(ownerA, shop1Id, tokenA, reqId);
  assert.equal(delRes.deletedDocuments, 5, 'All 5 Shop 1 Firestore documents must be deleted');
  assert.equal(harness.countShopDocs(ownerA, shop1Id), 0, 'Zero Shop 1 docs may remain in Firestore');

  const recalledAfterReset = await recall(shop1Id, cust1Id, 'Miniket rice balance');
  assert.equal(
    recalledAfterReset,
    'Nothing is known about this customer yet.',
    'Briefing after resetShop must return empty',
  );

  // Idempotency check: running reset a second time must not error
  const secondResetMem = await resetShop(shop1Id, reqId);
  assert.equal(secondResetMem.forgotten, false, 'Second resetShop should succeed idempotently');
  const secondResetDb = await deleteAllShopDocuments(ownerA, shop1Id, tokenA, reqId);
  assert.equal(secondResetDb.deletedDocuments, 0, 'Second DB delete should succeed cleanly');
  console.log('✓ Test 1c passed: resetShop cleared memory & Firestore, briefing empty, 2nd reset idempotent.');

  // --- TEST 4: Register a 2nd fresh shop -> confirm brand-new shopId & zero leak from 1st shop ---
  const shop2Id = generateFreshShopId();
  assert.notEqual(shop2Id, shop1Id, 'Brand-new shop must never reuse old shopId');
  await initShopSpace(shop2Id, reqId);
  await createShopProfile(ownerA, tokenA, reqId, {
    shopId: shop2Id,
    shopName: 'New Dawn Store',
    ownerName: 'Ananda Das',
    locality: 'Salt Lake',
    phone: '',
    shopType: 'Wholesaler',
    preferredLanguage: 'en',
    isDemo: false,
  });

  const shop2RecallOfOldCustomer = await recall(shop2Id, cust1Id, 'Miniket rice');
  assert.equal(
    shop2RecallOfOldCustomer,
    'Nothing is known about this customer yet.',
    'Second shop must have zero memory leakage from first shop',
  );
  const ownerAShops = await listOwnerShops(ownerA, tokenA, reqId);
  assert.equal(ownerAShops.length, 1);
  assert.equal(ownerAShops[0].shopKey, shop2Id);
  console.log(`✓ Test 2 passed: Second fresh shop (${shop2Id}) isolated with zero leak from ${shop1Id}.`);

  // --- TEST 5: Cross-owner isolation — Owner B CANNOT resolve or delete Owner A's shop ---
  // Even if Owner B runs resolveOwnerActiveShop or tries deleting Owner A's shop path:
  const ownerBResolved = await resolveOwnerActiveShop(ownerB, tokenB, reqId);
  assert.equal(ownerBResolved.shopId, '', 'Owner B must never resolve Owner A active shopId');

  let crossOwnerBlocked = false;
  try {
    await deleteAllShopDocuments(ownerA, shop2Id, tokenB, reqId);
  } catch {
    crossOwnerBlocked = true;
  }
  assert.equal(crossOwnerBlocked, true, 'Owner B token must be denied when attempting to delete Owner A shop');
  assert.equal(harness.countShopDocs(ownerA, shop2Id), 1, 'Owner A Shop 2 must remain intact');
  console.log('✓ Test 3 passed: Owner B cannot resolve or reset Owner A’s shop.');

  // Cleanup if live Geniffy was used
  if (USE_LIVE_GENIFFY) {
    await resetShop(shop2Id, reqId);
  }

  console.log('\nALL RESET & ONBOARDING ISOLATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
