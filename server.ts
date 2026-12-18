import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireVerifiedShop, type AuthenticatedRequest } from './server/auth.ts';
import {
  addShopPriceListItem,
  createShopProfile,
  deleteAllShopDocuments,
  deleteShopPriceListItem,
  generateFreshShopId,
  getShopPriceList,
  resolveOwnerActiveShop,
  seedDemoShopData,
  type ReminderLang,
  type ShopType,
} from './server/firestoreRest.ts';
import {
  draftOrderEndToEnd,
  generatePoliteReminderWithGemini,
  transcribeOrderAudioWithGemini,
} from './server/gemini.ts';
import {
  context as getCustomerMemoryContext,
  correctMemory,
  forget as forgetCustomerMemory,
  initShopSpace,
  recall,
  remember,
  resetShop,
  type ErrorWithRequestId,
} from './server/memory.ts';
import { MAA_TARA_PRICE_LIST, type CustomPriceEntry } from './server/pricing.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SHOP_TYPES = new Set<ShopType>([
  'Kirana',
  'Wholesaler',
  'Home kitchen',
  'Other',
]);
const ALLOWED_UNITS = new Set<CustomPriceEntry['unit']>([
  'kg',
  'L',
  'g',
  '500 g',
  'pkt',
  'pc',
]);

function extractRequestId(error: unknown, fallback?: string): string {
  const err = error as ErrorWithRequestId | undefined;
  return err?.requestId || fallback || 'none';
}

function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 24);
}

/**
 * Resolves the shopId strictly from the verified owner UID + Firestore owner profile.
 * Never trusts shopId from request bodies or query strings.
 */
async function requireActiveOwnerShop(req: AuthenticatedRequest): Promise<{
  shopId: string;
  shopName: string;
  isDemo: boolean;
}> {
  const ownerUid = req.ownerUid!;
  const idToken = req.idToken!;
  const requestId = req.requestId || 'unknown';
  const resolved = await resolveOwnerActiveShop(ownerUid, idToken, requestId);
  if (!resolved.shopId) {
    const err = new Error('No active shop found for this owner. Please register a shop first.') as ErrorWithRequestId;
    err.requestId = requestId;
    throw err;
  }
  return {
    shopId: resolved.shopId,
    shopName: resolved.shop?.shopName || 'Para Khata Store',
    isDemo: Boolean(resolved.shop?.isDemo),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/price-list', (_req, res) => {
    res.json({ items: MAA_TARA_PRICE_LIST });
  });

  // Register a fresh shop (server generates brand-new shopId, writes Firestore, creates empty Geniffy space)
  app.post('/api/shop/register', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;
      const body = req.body as {
        shopName?: string;
        ownerName?: string;
        locality?: string;
        phone?: string;
        shopType?: string;
        preferredLanguage?: string;
      };

      const shopName = typeof body.shopName === 'string' ? body.shopName.trim() : '';
      const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
      const locality = typeof body.locality === 'string' ? body.locality.trim() : '';
      const phone = normalizePhone(body.phone);
      const shopTypeRaw = typeof body.shopType === 'string' ? body.shopType.trim() : 'Kirana';
      const langRaw =
        typeof body.preferredLanguage === 'string' ? body.preferredLanguage.trim() : 'en';

      const fieldErrors: Record<string, string> = {};
      if (!shopName) fieldErrors.shopName = 'Shop name is required.';
      else if (shopName.length > 80) fieldErrors.shopName = 'Shop name must be 80 characters or less.';

      if (!ownerName) fieldErrors.ownerName = 'Owner name is required.';
      else if (ownerName.length > 80) fieldErrors.ownerName = 'Owner name must be 80 characters or less.';

      if (!locality) fieldErrors.locality = 'Area or neighbourhood is required.';
      else if (locality.length > 80) fieldErrors.locality = 'Area must be 80 characters or less.';

      if (phone && !/^[0-9+\-\s()]{6,24}$/.test(phone)) {
        fieldErrors.phone = 'Enter a valid phone number or leave blank.';
      }

      if (Object.keys(fieldErrors).length > 0) {
        return res.status(400).json({
          error: 'Please check the highlighted shop details.',
          fieldErrors,
          requestId,
        });
      }

      const shopType: ShopType = ALLOWED_SHOP_TYPES.has(shopTypeRaw as ShopType)
        ? (shopTypeRaw as ShopType)
        : 'Kirana';
      const preferredLanguage: ReminderLang =
        langRaw === 'bn' || langRaw === 'hi' ? langRaw : 'en';

      const shopId = generateFreshShopId();

      // Create empty Geniffy space for the brand-new shopId first so space readiness is verified
      await initShopSpace(shopId, requestId);

      // Persist shop profile in Firestore and link as owner's activeShopId
      const shop = await createShopProfile(ownerUid, idToken, requestId, {
        shopId,
        shopName,
        ownerName,
        locality,
        phone,
        shopType,
        preferredLanguage,
        isDemo: false,
      });

      return res.status(201).json({ shop, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to register shop.';
      console.error(`Error in /api/shop/register (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Load separate demo shop ("Maa Tara Stores (demo)") on onboarding only
  app.post('/api/shop/load-demo', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;
      const ownerDisplayName =
        typeof (req.body as { ownerName?: string })?.ownerName === 'string'
          ? (req.body as { ownerName: string }).ownerName.trim()
          : '';

      const shopId = generateFreshShopId();
      await initShopSpace(shopId, requestId);
      const shop = await seedDemoShopData(
        ownerUid,
        ownerDisplayName || 'Maa Tara Owner',
        idToken,
        requestId,
        shopId,
      );

      return res.status(201).json({ shop, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to load demo shop.';
      console.error(`Error in /api/shop/load-demo (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Danger Zone: Reset and start fresh.
  // 1. Resolve shopId strictly from verified sign-in token / Firestore owner record (NEVER req.body).
  // 2. Order: (a) resetShop(shopId) in Geniffy FIRST; (b) ONLY if (a) succeeds, batch delete all Firestore docs.
  // 3. Idempotent if called twice.
  app.post('/api/shop/reset', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;

      const resolved = await resolveOwnerActiveShop(ownerUid, idToken, requestId);
      if (!resolved.shopId) {
        // Already clean — idempotent reset succeeds without touching anything
        return res.json({
          reset: true,
          alreadyEmpty: true,
          deletedDocuments: 0,
          requestId,
        });
      }

      const targetShopId = resolved.shopId;
      const expectedName = resolved.shop?.shopName;
      const confirmShopName =
        typeof (req.body as { confirmShopName?: string })?.confirmShopName === 'string'
          ? (req.body as { confirmShopName: string }).confirmShopName.trim()
          : '';

      if (expectedName && confirmShopName && confirmShopName !== expectedName) {
        return res.status(400).json({
          error: `Shop name confirmation did not match "${expectedName}".`,
          requestId,
        });
      }

      // (a) Forget the whole Geniffy space `shop_${shopId}` FIRST.
      // If this throws, we stop immediately and keep all Firestore data intact.
      const memoryResult = await resetShop(targetShopId, requestId);

      // (b) Only if (a) succeeded: delete every Firestore doc for this shop in batches.
      const firestoreResult = await deleteAllShopDocuments(
        ownerUid,
        targetShopId,
        idToken,
        requestId,
      );

      return res.json({
        reset: true,
        forgottenMemorySpace: memoryResult.forgotten,
        deletedDocuments: firestoreResult.deletedDocuments,
        requestId,
      });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to reset shop data.';
      console.error(`Error in /api/shop/reset (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({
        error: `Could not complete reset safely. No ledger records were deleted. (${msg})`,
        requestId: errReqId,
      });
    }
  });

  // Server-backed shop price list management
  app.get('/api/shop/price-list', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;
      const { shopId } = await requireActiveOwnerShop(req);
      const items = await getShopPriceList(ownerUid, shopId, idToken, requestId);
      return res.json({ items, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to fetch shop price list.';
      console.error(`Error in GET /api/shop/price-list (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  app.post('/api/shop/price-list', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;
      const { shopId } = await requireActiveOwnerShop(req);
      const body = req.body as { name?: string; unit?: string; rate?: number };

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const unitRaw = typeof body.unit === 'string' ? body.unit.trim() : 'kg';
      const rate = Number(body.rate);

      if (!name || name.length > 80) {
        return res.status(400).json({ error: 'Item name (1–80 characters) is required.', requestId });
      }
      if (!ALLOWED_UNITS.has(unitRaw as CustomPriceEntry['unit'])) {
        return res.status(400).json({ error: 'Invalid unit selected.', requestId });
      }
      if (!Number.isFinite(rate) || rate < 0 || rate > 1_000_000) {
        return res.status(400).json({ error: 'Enter a valid rate in ₹.', requestId });
      }

      const created = await addShopPriceListItem(ownerUid, shopId, idToken, requestId, {
        name,
        unit: unitRaw as CustomPriceEntry['unit'],
        rate,
      });

      return res.status(201).json({ item: created, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to add price list item.';
      console.error(`Error in POST /api/shop/price-list (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  app.delete(
    '/api/shop/price-list/:itemId',
    requireVerifiedShop,
    async (req: AuthenticatedRequest, res) => {
      const requestId = req.requestId!;
      try {
        const ownerUid = req.ownerUid!;
        const idToken = req.idToken!;
        const { shopId } = await requireActiveOwnerShop(req);
        const itemId = String(req.params.itemId || '').trim();
        if (!itemId || !/^[a-zA-Z0-9_-]+$/.test(itemId)) {
          return res.status(400).json({ error: 'Invalid price item ID.', requestId });
        }
        await deleteShopPriceListItem(ownerUid, shopId, itemId, idToken, requestId);
        return res.json({ deleted: true, requestId });
      } catch (error) {
        const errReqId = extractRequestId(error, requestId);
        const msg = error instanceof Error ? error.message : 'Failed to delete price list item.';
        console.error(`Error in DELETE /api/shop/price-list (requestId=${errReqId}): ${msg}`);
        return res.status(502).json({ error: msg, requestId: errReqId });
      }
    },
  );

  // Step 1-4 of product flow: recall customer memory -> Gemini parse -> deterministic pricing
  app.post('/api/parse-order', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const ownerUid = req.ownerUid!;
      const idToken = req.idToken!;
      const { shopId, shopName, isDemo } = await requireActiveOwnerShop(req);

      const { customerId, customerName, message, previousDue, todayIso } = req.body as {
        customerId?: string;
        customerName?: string;
        message?: string;
        previousDue?: number;
        todayIso?: string;
      };

      if (!customerId || typeof customerId !== 'string') {
        return res.status(400).json({ error: 'Customer ID is required.', requestId });
      }
      if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Order message text is required.', requestId });
      }
      if (message.length > 2000) {
        return res
          .status(400)
          .json({ error: 'Order message is too long (max 2000 characters).', requestId });
      }

      // 1. Recall from Geniffy BEFORE calling Gemini
      const [recalledMemory, customPriceList] = await Promise.all([
        recall(shopId, customerId, message.trim()),
        getShopPriceList(ownerUid, shopId, idToken, requestId),
      ]);

      // Use shop's configured price list (or Maa Tara fallback only if demo/legacy shop has no entries)
      const effectivePriceList =
        customPriceList.length > 0 || !isDemo ? customPriceList : undefined;

      // 2. Call Gemini + apply shop's price list & compute totals in code
      const drafted = await draftOrderEndToEnd({
        customerName: customerName || 'Customer',
        message: message.trim(),
        recalledMemory,
        previousDue: Number(previousDue) || 0,
        todayIso:
          typeof todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
            ? todayIso
            : new Date().toISOString().slice(0, 10),
        shopName,
        customPriceList: effectivePriceList,
      });

      return res.json(drafted);
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to parse order message.';
      console.error(`Error in /api/parse-order (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Step 5 of product flow: save confirmed order + original message/preferences to Geniffy
  app.post('/api/orders/confirm', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const {
        customerId,
        customerName,
        originalMessage,
        itemsSummary,
        orderTotal,
        newBalance,
        deliveryDate,
        slotLabel,
        paymentOrPromiseMentioned,
        preferredLanguage,
        orderId,
      } = req.body as {
        customerId?: string;
        customerName?: string;
        originalMessage?: string;
        itemsSummary?: string;
        orderTotal?: number;
        newBalance?: number;
        deliveryDate?: string;
        slotLabel?: string;
        paymentOrPromiseMentioned?: string;
        preferredLanguage?: string;
        orderId?: string;
      };

      if (!customerId || !customerName || !itemsSummary) {
        return res.status(400).json({ error: 'Missing confirmed order details.', requestId });
      }

      const dateStr = deliveryDate || new Date().toISOString().slice(0, 10);
      const summaryLine = [
        `On ${dateStr}, ${customerName} ordered: ${itemsSummary}. Order total: ₹${Math.round(orderTotal || 0)}.`,
        slotLabel ? `Delivery slot preference: ${slotLabel}.` : '',
        `Balance after order: ₹${Math.round(newBalance || 0)}.`,
        originalMessage ? `Original customer message: "${originalMessage.slice(0, 300)}".` : '',
        preferredLanguage ? `Preferred language: ${preferredLanguage}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      await remember(shopId, customerId, summaryLine, dateStr, {
        externalId: orderId ? `order-${orderId}` : undefined,
        title: `${customerName} — Order (${dateStr})`,
      });

      if (paymentOrPromiseMentioned && paymentOrPromiseMentioned.trim()) {
        await remember(
          shopId,
          customerId,
          `On ${dateStr}, ${customerName} noted: ${paymentOrPromiseMentioned.trim()}.`,
          dateStr,
          {
            externalId: orderId ? `promise-${orderId}` : undefined,
            title: `${customerName} — Promise (${dateStr})`,
          },
        );
      }

      return res.json({ saved: true, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to save order to memory.';
      console.error(`Error in /api/orders/confirm (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Order change: update Geniffy memory via correctMemory
  app.post('/api/orders/change', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const { customerId, customerName, itemsSummary, orderTotal, newBalance, date } =
        req.body as {
          customerId?: string;
          customerName?: string;
          itemsSummary?: string;
          orderTotal?: number;
          newBalance?: number;
          date?: string;
        };

      if (!customerId || !customerName || !itemsSummary) {
        return res.status(400).json({ error: 'Missing order change details.', requestId });
      }
      const dateStr = date || new Date().toISOString().slice(0, 10);
      const text = `On ${dateStr}, ${customerName}'s order was updated to: ${itemsSummary} (order total ₹${Math.round(orderTotal || 0)}). Updated balance due: ₹${Math.round(newBalance || 0)}.`;

      const result = await correctMemory(shopId, customerId, text, {
        cue: 'ordered balance',
        date: dateStr,
      });

      return res.json({ corrected: result.corrected, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to update order memory.';
      console.error(`Error in /api/orders/change (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Payment recorded: update Geniffy memory with new balance via correctMemory
  app.post('/api/payments/memory', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const { customerId, customerName, amountPaid, newBalance, method, date } = req.body as {
        customerId?: string;
        customerName?: string;
        amountPaid?: number;
        newBalance?: number;
        method?: string;
        date?: string;
      };

      if (!customerId || !customerName) {
        return res.status(400).json({ error: 'Customer ID and name are required.', requestId });
      }

      const dateStr = date || new Date().toISOString().slice(0, 10);
      const text = `On ${dateStr}, ${customerName} paid ₹${Math.round(amountPaid || 0)} via ${method || 'UPI'}. Current remaining balance due: ₹${Math.round(newBalance || 0)}.`;

      const result = await correctMemory(shopId, customerId, text, {
        cue: 'remaining balance due',
        date: dateStr,
      });

      return res.json({ corrected: result.corrected, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to update payment memory.';
      console.error(`Error in /api/payments/memory (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Save a customer promise in Geniffy
  app.post('/api/promises/memory', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const { customerId, customerName, promiseText, date } = req.body as {
        customerId?: string;
        customerName?: string;
        promiseText?: string;
        date?: string;
      };

      if (!customerId || !customerName || !promiseText) {
        return res.status(400).json({ error: 'Promise details are required.', requestId });
      }

      const dateStr = date || new Date().toISOString().slice(0, 10);
      await remember(
        shopId,
        customerId,
        `On ${dateStr}, ${customerName} promised: ${promiseText.trim()}.`,
        dateStr,
        { title: `${customerName} — Promise (${dateStr})` },
      );

      return res.json({ saved: true, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to save promise memory.';
      console.error(`Error in /api/promises/memory (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Draft polite reminder message with Gemini in chosen language using ledger balance
  app.post('/api/reminder', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopName: activeShopName } = await requireActiveOwnerShop(req);
      const { customerName, balanceDue, statusText, language, shopName } = req.body as {
        customerName?: string;
        balanceDue?: number;
        statusText?: string;
        language?: 'en' | 'bn' | 'hi';
        shopName?: string;
      };

      if (!customerName || typeof balanceDue !== 'number') {
        return res.status(400).json({ error: 'Customer name and balanceDue are required.', requestId });
      }

      const lang = language === 'bn' || language === 'hi' ? language : 'en';
      const message = await generatePoliteReminderWithGemini({
        customerName,
        balanceDue: Math.max(0, Math.round(balanceDue)),
        statusText: statusText || 'Pending in khata',
        language: lang,
        shopName: shopName || activeShopName || 'Para Khata Store',
      });

      return res.json({ message, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to draft reminder.';
      console.error(`Error in /api/reminder (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // "What do you remember?" view backed by Geniffy context()
  app.get('/api/memory/context', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const customerId = String(req.query.customerId || '').trim();
      if (!customerId) {
        return res.status(400).json({ error: 'customerId query param is required.', requestId });
      }
      const data = await getCustomerMemoryContext(shopId, customerId);
      return res.json(data);
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to fetch customer memory.';
      console.error(`Error in /api/memory/context (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Forget customer in Geniffy (deleteLabelled for that customer only)
  app.post('/api/memory/forget', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const { customerId } = req.body as { customerId?: string };
      if (!customerId || typeof customerId !== 'string') {
        return res.status(400).json({ error: 'customerId is required.', requestId });
      }
      const result = await forgetCustomerMemory(shopId, customerId);
      return res.json(result);
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to forget customer memory.';
      console.error(`Error in /api/memory/forget (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Save preferred reminder language in Geniffy customer memory
  app.post('/api/preferences/memory', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { shopId } = await requireActiveOwnerShop(req);
      const { customerId, customerName, preferredLanguage } = req.body as {
        customerId?: string;
        customerName?: string;
        preferredLanguage?: 'en' | 'bn' | 'hi';
      };

      if (!customerId || !customerName) {
        return res.status(400).json({ error: 'Customer ID and name are required.', requestId });
      }
      const langLabel =
        preferredLanguage === 'bn'
          ? 'Bengali (বাংলা)'
          : preferredLanguage === 'hi'
            ? 'Hindi (हिन्दी)'
            : 'English';
      const dateStr = new Date().toISOString().slice(0, 10);

      await remember(
        shopId,
        customerId,
        `${customerName} prefers reminders and communication in ${langLabel}.`,
        dateStr,
        {
          externalId: `pref-lang-${customerId}`,
          title: `${customerName} — Language preference`,
        },
      );

      return res.json({ saved: true, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to save preference memory.';
      console.error(`Error in /api/preferences/memory (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  // Voice notes transcription (Bengali, Hindi, English) via Gemini
  app.post('/api/transcribe', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    const requestId = req.requestId!;
    try {
      const { audioBase64, mimeType, languageHint } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        languageHint?: 'en' | 'bn' | 'hi';
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'Audio data is required.', requestId });
      }
      if (audioBase64.length > 14_000_000) {
        return res.status(413).json({ error: 'Audio file is too large (max 10 MB).', requestId });
      }

      const safeHint =
        languageHint === 'bn' || languageHint === 'hi' || languageHint === 'en'
          ? languageHint
          : undefined;

      const text = await transcribeOrderAudioWithGemini({
        audioBase64,
        mimeType: mimeType || 'audio/webm',
        languageHint: safeHint,
      });

      if (!text) {
        return res
          .status(422)
          .json({ error: 'Audio was unclear or contained no recognizable speech.', requestId });
      }
      return res.json({ text, requestId });
    } catch (error) {
      const errReqId = extractRequestId(error, requestId);
      const msg = error instanceof Error ? error.message : 'Failed to transcribe audio.';
      console.error(`Error in /api/transcribe (requestId=${errReqId}): ${msg}`);
      return res.status(502).json({ error: msg, requestId: errReqId });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Para Khata server running on http://0.0.0.0:${port}`);
  });
}

startServer();
