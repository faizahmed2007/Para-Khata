import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireVerifiedShop, type AuthenticatedRequest } from './server/auth.ts';
import {
  draftOrderEndToEnd,
  generatePoliteReminderWithGemini,
  transcribeOrderAudioWithGemini,
} from './server/gemini.ts';
import {
  context as getCustomerMemoryContext,
  correctMemory,
  forget as forgetCustomerMemory,
  recall,
  remember,
} from './server/memory.ts';
import { MAA_TARA_PRICE_LIST } from './server/pricing.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/price-list', (_req, res) => {
    res.json({ items: MAA_TARA_PRICE_LIST });
  });

  // Step 1-4 of product flow: recall customer memory -> Gemini parse -> deterministic pricing
  app.post('/api/parse-order', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
      const { customerId, customerName, message, previousDue, todayIso } = req.body as {
        customerId?: string;
        customerName?: string;
        message?: string;
        previousDue?: number;
        todayIso?: string;
      };

      if (!customerId || typeof customerId !== 'string') {
        return res.status(400).json({ error: 'Customer ID is required.' });
      }
      if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ error: 'Order message text is required.' });
      }
      if (message.length > 2000) {
        return res.status(400).json({ error: 'Order message is too long (max 2000 characters).' });
      }

      // 1. Recall from Geniffy BEFORE calling Gemini
      const recalledMemory = await recall(shopId, customerId, message.trim());

      // 2. Call Gemini + apply Maa Tara Stores price list & compute totals in code
      const drafted = await draftOrderEndToEnd({
        customerName: customerName || 'Customer',
        message: message.trim(),
        recalledMemory,
        previousDue: Number(previousDue) || 0,
        todayIso:
          typeof todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
            ? todayIso
            : new Date().toISOString().slice(0, 10),
      });

      return res.json(drafted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to parse order message.';
      console.error('Error in /api/parse-order:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Step 5 of product flow: save confirmed order + original message/preferences to Geniffy
  app.post('/api/orders/confirm', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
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
        return res.status(400).json({ error: 'Missing confirmed order details.' });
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

      return res.json({ saved: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save order to memory.';
      console.error('Error in /api/orders/confirm:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Order change: update Geniffy memory via correctMemory
  app.post('/api/orders/change', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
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
        return res.status(400).json({ error: 'Missing order change details.' });
      }
      const dateStr = date || new Date().toISOString().slice(0, 10);
      const text = `On ${dateStr}, ${customerName}'s order was updated to: ${itemsSummary} (order total ₹${Math.round(orderTotal || 0)}). Updated balance due: ₹${Math.round(newBalance || 0)}.`;

      const result = await correctMemory(shopId, customerId, text, {
        cue: 'ordered balance',
        date: dateStr,
      });

      return res.json({ corrected: result.corrected });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update order memory.';
      console.error('Error in /api/orders/change:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Payment recorded: update Geniffy memory with new balance via correctMemory
  app.post('/api/payments/memory', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
      const { customerId, customerName, amountPaid, newBalance, method, date } = req.body as {
        customerId?: string;
        customerName?: string;
        amountPaid?: number;
        newBalance?: number;
        method?: string;
        date?: string;
      };

      if (!customerId || !customerName) {
        return res.status(400).json({ error: 'Customer ID and name are required.' });
      }

      const dateStr = date || new Date().toISOString().slice(0, 10);
      const text = `On ${dateStr}, ${customerName} paid ₹${Math.round(amountPaid || 0)} via ${method || 'UPI'}. Current remaining balance due: ₹${Math.round(newBalance || 0)}.`;

      const result = await correctMemory(shopId, customerId, text, {
        cue: 'remaining balance due',
        date: dateStr,
      });

      return res.json({ corrected: result.corrected });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update payment memory.';
      console.error('Error in /api/payments/memory:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Save a customer promise in Geniffy
  app.post('/api/promises/memory', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
      const { customerId, customerName, promiseText, date } = req.body as {
        customerId?: string;
        customerName?: string;
        promiseText?: string;
        date?: string;
      };

      if (!customerId || !customerName || !promiseText) {
        return res.status(400).json({ error: 'Promise details are required.' });
      }

      const dateStr = date || new Date().toISOString().slice(0, 10);
      await remember(
        shopId,
        customerId,
        `On ${dateStr}, ${customerName} promised: ${promiseText.trim()}.`,
        dateStr,
        { title: `${customerName} — Promise (${dateStr})` },
      );

      return res.json({ saved: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save promise memory.';
      console.error('Error in /api/promises/memory:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Draft polite reminder message with Gemini in chosen language using ledger balance
  app.post('/api/reminder', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const { customerName, balanceDue, statusText, language, shopName } = req.body as {
        customerName?: string;
        balanceDue?: number;
        statusText?: string;
        language?: 'en' | 'bn' | 'hi';
        shopName?: string;
      };

      if (!customerName || typeof balanceDue !== 'number') {
        return res.status(400).json({ error: 'Customer name and balanceDue are required.' });
      }

      const lang = language === 'bn' || language === 'hi' ? language : 'en';
      const message = await generatePoliteReminderWithGemini({
        customerName,
        balanceDue: Math.max(0, Math.round(balanceDue)),
        statusText: statusText || 'Pending in khata',
        language: lang,
        shopName: shopName || 'Maa Tara Stores',
      });

      return res.json({ message });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to draft reminder.';
      console.error('Error in /api/reminder:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // "What do you remember?" view backed by Geniffy context()
  app.get('/api/memory/context', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
      const customerId = String(req.query.customerId || '').trim();
      if (!customerId) {
        return res.status(400).json({ error: 'customerId query param is required.' });
      }
      const data = await getCustomerMemoryContext(shopId, customerId);
      return res.json(data);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to fetch customer memory.';
      console.error('Error in /api/memory/context:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Forget customer in Geniffy (deleteLabelled for that customer only)
  app.post('/api/memory/forget', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const shopId = req.shopId!;
      const { customerId } = req.body as { customerId?: string };
      if (!customerId || typeof customerId !== 'string') {
        return res.status(400).json({ error: 'customerId is required.' });
      }
      const result = await forgetCustomerMemory(shopId, customerId);
      return res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to forget customer memory.';
      console.error('Error in /api/memory/forget:', msg);
      return res.status(502).json({ error: msg });
    }
  });

  // Voice notes transcription (Bengali, Hindi, English) via Gemini
  app.post('/api/transcribe', requireVerifiedShop, async (req: AuthenticatedRequest, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'Audio data is required.' });
      }

      const text = await transcribeOrderAudioWithGemini({
        audioBase64,
        mimeType: mimeType || 'audio/webm',
      });

      if (!text) {
        return res.status(422).json({ error: 'Audio was unclear or contained no recognizable speech.' });
      }
      return res.json({ text });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to transcribe audio.';
      console.error('Error in /api/transcribe:', msg);
      return res.status(502).json({ error: msg });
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
