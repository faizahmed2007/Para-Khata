import 'dotenv/config';
import assert from 'node:assert/strict';
import {
  correctMemory,
  forget,
  recall,
  remember,
  waitForSource,
} from '../server/memory.ts';
import { draftOrderEndToEnd } from '../server/gemini.ts';

async function runAcceptanceTest() {
  if (!process.env.GENIFFY_API_KEY) {
    console.error('ERROR: GENIFFY_API_KEY is not set in environment.');
    process.exit(1);
  }
  if (!process.env.GEMINI_API_KEY) {
    console.error('ERROR: GEMINI_API_KEY is not set in environment.');
    process.exit(1);
  }

  const shopId = `test_maa_tara_${Date.now()}`;
  const rinaId = 'rina_das';
  const souravId = 'sourav_sen';
  const today = '2026-12-17';

  console.log(`Running Para Khata acceptance test in shop_${shopId}...`);

  // Step 1: Rina orders 5 kg rice, 2 L mustard oil, 1 kg dal, 1 kg sugar, 1 kg salt: total ₹900.
  // She pays ₹450. Balance ₹450.
  console.log('\n[Step 1] Rina places initial order (₹900) and pays ₹450 (balance ₹450)...');
  const orderDraft1 = await draftOrderEndToEnd({
    customerName: 'Rina Das',
    message: '5 kg miniket rice, 2 L mustard oil, 1 kg masoor dal, 1 kg sugar, 1 kg salt',
    recalledMemory: await recall(shopId, rinaId, 'last order'),
    previousDue: 0,
    todayIso: today,
  });

  assert.equal(orderDraft1.orderTotal, 900, `Expected ₹900, got ₹${orderDraft1.orderTotal}`);
  console.log('  Order 1 total verified: ₹' + orderDraft1.orderTotal);

  const srcOrder = await remember(
    shopId,
    rinaId,
    'On 2026-12-17, Rina Das ordered 5 kg Miniket rice, 2 L Mustard oil, 1 kg Masoor dal, 1 kg Sugar, 1 kg Salt. Order total ₹900.',
    today,
    { externalId: 'order-rina-1' },
  );
  const srcPay = await remember(
    shopId,
    rinaId,
    'On 2026-12-17, Rina Das paid ₹450 against ₹900. Remaining balance due: ₹450.',
    today,
    { externalId: 'pay-rina-1' },
  );

  // Step 2: Wait for learning with sources.wait, then start a new session.
  console.log('[Step 2] Waiting for Geniffy learning via sources.wait...');
  await waitForSource(shopId, srcOrder.id);
  await waitForSource(shopId, srcPay.id);
  console.log('  Sources learned.');

  // Step 3: Rina sends "same as last time, plus 2 kg atta".
  // Expected: the five items filled from memory plus atta, order total ₹990, previous due ₹450 flagged, total outstanding ₹1,440.
  console.log('\n[Step 3] New session: Rina sends "same as last time, plus 2 kg atta"...');
  const rinaMemory = await recall(shopId, rinaId, 'same as last time, plus 2 kg atta');
  console.log('  Recalled memory for Rina:\n   ', rinaMemory.replace(/\n/g, '\n    '));

  const orderDraft2 = await draftOrderEndToEnd({
    customerName: 'Rina Das',
    message: 'same as last time, plus 2 kg atta',
    recalledMemory: rinaMemory,
    previousDue: 450,
    todayIso: today,
  });

  console.log('  Parsed items:', orderDraft2.items);
  assert.equal(orderDraft2.items.length, 6, `Expected 6 items, got ${orderDraft2.items.length}`);
  assert.equal(orderDraft2.orderTotal, 990, `Expected order total ₹990, got ₹${orderDraft2.orderTotal}`);
  assert.equal(orderDraft2.previousDue, 450, `Expected prev due ₹450, got ₹${orderDraft2.previousDue}`);
  assert.equal(orderDraft2.totalOutstanding, 1440, `Expected total outstanding ₹1,440, got ₹${orderDraft2.totalOutstanding}`);
  const attaItem = orderDraft2.items.find((i) => i.name.toLowerCase().includes('atta'));
  assert.ok(attaItem && attaItem.source === 'message', 'Atta should have source="message"');
  const memoryItems = orderDraft2.items.filter((i) => i.source === 'memory');
  assert.equal(memoryItems.length, 5, '5 items should be filled from memory');
  console.log('  Order 2 verified: 5 memory items + atta = ₹990, prev due ₹450, outstanding ₹1,440.');

  // Verify correctMemory works as well
  await correctMemory(
    shopId,
    rinaId,
    'On 2026-12-17, Rina Das remaining balance updated to ₹1,440.',
    { cue: 'remaining balance', date: today, waitForLearning: true },
  );

  // Step 4: Sourav sends "same as last time".
  // Expected: the app asks what he wants; none of Rina's data appears.
  console.log('\n[Step 4] New session: Sourav sends "same as last time"...');
  const souravMemory = await recall(shopId, souravId, 'same as last time');
  console.log('  Recalled memory for Sourav:', souravMemory);
  assert.equal(souravMemory, 'Nothing is known about this customer yet.');
  assert.ok(!souravMemory.toLowerCase().includes('rina'), 'Must not leak Rina data to Sourav');

  const souravDraft = await draftOrderEndToEnd({
    customerName: 'Sourav Sen',
    message: 'same as last time',
    recalledMemory: souravMemory,
    previousDue: 0,
    todayIso: today,
  });
  console.log('  Sourav unclear[]:', souravDraft.unclear);
  assert.equal(souravDraft.items.length, 0, 'Sourav should have 0 guessed items');
  assert.ok(souravDraft.unclear.length > 0, 'Sourav should get an unclear question asking what he wants');

  // Step 5: Forget Rina. Her briefing no longer returns her history.
  console.log('\n[Step 5] Forgetting Rina Das...');
  const forgetRes = await forget(shopId, rinaId);
  console.log('  Deleted sources:', forgetRes.deletedSources);
  const rinaAfterForget = await recall(shopId, rinaId, 'last order');
  console.log('  Recalled memory for Rina after forget:', rinaAfterForget);
  assert.equal(rinaAfterForget, 'Nothing is known about this customer yet.');

  console.log('\nALL 5 ACCEPTANCE TEST STEPS PASSED!');
}

runAcceptanceTest().catch((err) => {
  console.error('Acceptance test failed:', err);
  process.exit(1);
});
