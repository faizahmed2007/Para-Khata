import { Geniffy, GeniffyError, NotFoundError, type Memory, type Source } from 'geniffy';

export interface ErrorWithRequestId extends Error {
  requestId?: string;
}

let sharedClient: Geniffy | null = null;

function getClient(): Geniffy {
  if (!process.env.GENIFFY_API_KEY) {
    throw new Error('GENIFFY_API_KEY is not configured in server secrets.');
  }
  if (!sharedClient) {
    sharedClient = new Geniffy({
      apiKey: process.env.GENIFFY_API_KEY,
    });
  }
  return sharedClient;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._@+\-]/g, '_').slice(0, 100);
}

function customerProjectLabel(customerId: string): string {
  return `cust_${sanitizeId(customerId)}`;
}

function logGeniffyError(action: string, error: unknown, requestId?: string): never {
  if (error instanceof GeniffyError) {
    const effectiveReqId = error.requestId || requestId || 'none';
    console.error(
      `[Geniffy] ${action} failed (status=${error.status ?? 'unknown'}, code=${error.code ?? 'unknown'}, requestId=${effectiveReqId}): ${error.message}`,
    );
    const wrapped = error as ErrorWithRequestId;
    wrapped.requestId = effectiveReqId;
    throw wrapped;
  }
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`[Geniffy] ${action} failed (requestId=${requestId ?? 'none'}): ${msg}`);
  const err: ErrorWithRequestId = error instanceof Error ? error : new Error(msg);
  if (requestId) err.requestId = requestId;
  throw err;
}

/**
 * Returns a Geniffy client scoped strictly to the authenticated shopkeeper's space.
 * shopId must come from the verified Firebase sign-in token, never from the request body.
 */
export function spaceFor(shopId: string): Geniffy {
  if (!shopId || !shopId.trim()) {
    throw new Error('Verified shopId is required for Geniffy space.');
  }
  return getClient().space(`shop_${sanitizeId(shopId)}`);
}

/**
 * Initializes an empty Geniffy space for a newly created shop (timezone Asia/Kolkata).
 */
export async function initShopSpace(shopId: string, requestId?: string): Promise<void> {
  const mem = spaceFor(shopId);
  try {
    await mem.setTimezone('Asia/Kolkata', { dateOrder: 'DMY' });
  } catch (error) {
    logGeniffyError(`initShopSpace(${shopId})`, error, requestId);
  }
}

/**
 * Forgets the entire Geniffy space `shop_${shopId}`.
 * Idempotent: if the space does not exist yet (NotFoundError), resolves cleanly.
 * If Geniffy returns any real failure, logs requestId and throws so the caller keeps Firestore intact.
 */
export async function resetShop(shopId: string, requestId?: string): Promise<{ forgotten: boolean }> {
  if (!shopId || !shopId.trim()) {
    throw new Error('Verified shopId is required to reset shop memory.');
  }
  const spaceName = `shop_${sanitizeId(shopId)}`;
  try {
    await getClient().forgetSpace(spaceName);
    return { forgotten: true };
  } catch (error) {
    if (error instanceof NotFoundError || (error instanceof GeniffyError && error.status === 404)) {
      console.info(
        `[Geniffy] resetShop(${spaceName}) space already absent (idempotent, requestId=${requestId ?? 'none'})`,
      );
      return { forgotten: false };
    }
    logGeniffyError(`resetShop(${spaceName})`, error, requestId);
  }
}

/**
 * Recalls what is known about a customer before calling Gemini.
 * Returns "Nothing is known about this customer yet." when empty.
 */
export async function recall(
  shopId: string,
  customerId: string,
  cue: string,
): Promise<string> {
  const mem = spaceFor(shopId);
  const project = customerProjectLabel(customerId);
  try {
    const briefingText = await mem.briefing({
      project,
      cue: cue || 'recent orders, balance, promises, and preferences',
    });

    const trimmed = briefingText?.trim() || '';
    if (
      !trimmed ||
      /nothing is stored about this/i.test(trimmed) ||
      /nothing is known/i.test(trimmed) ||
      /no memories/i.test(trimmed)
    ) {
      // Check memories.list in case a recent memory hasn't entered briefing summary yet
      const page = await mem.memories.list({ labels: { project }, limit: 15 });
      if (page.memories.length === 0) {
        return 'Nothing is known about this customer yet.';
      }
      return page.memories
        .map((m) => `${m.said_at ? `[${m.said_at}] ` : ''}${m.text}`)
        .join('\n');
    }

    return trimmed;
  } catch (error) {
    logGeniffyError(`recall(${shopId}, ${customerId})`, error);
  }
}

/**
 * Saves a dated memory for a customer with a stable externalId and customer project label.
 */
export async function remember(
  shopId: string,
  customerId: string,
  text: string,
  date: string,
  options?: {
    externalId?: string;
    title?: string;
    waitForLearning?: boolean;
  },
): Promise<Source> {
  const mem = spaceFor(shopId);
  const project = customerProjectLabel(customerId);
  const extId =
    options?.externalId ||
    `cust-${sanitizeId(customerId)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  try {
    const source = await mem.memories.add({
      text,
      title: options?.title || `Para Khata (${customerId})`,
      saidAt: date,
      externalId: extId,
      labels: { project },
      timezone: 'Asia/Kolkata',
    });

    if (options?.waitForLearning) {
      await mem.sources.wait(source.id, { timeoutMs: 45000 });
    }

    return source;
  } catch (error) {
    logGeniffyError(`remember(${shopId}, ${customerId})`, error);
  }
}

/**
 * Waits until a Geniffy source has finished learning.
 */
export async function waitForSource(shopId: string, sourceId: string): Promise<Source> {
  const mem = spaceFor(shopId);
  try {
    return await mem.sources.wait(sourceId, { timeoutMs: 45000 });
  } catch (error) {
    logGeniffyError(`waitForSource(${shopId}, ${sourceId})`, error);
  }
}

/**
 * Finds the outdated memory for this customer and corrects it; if none is found, adds newText.
 */
export async function correctMemory(
  shopId: string,
  customerId: string,
  newText: string,
  options?: {
    cue?: string;
    date?: string;
    externalId?: string;
    waitForLearning?: boolean;
  },
): Promise<{ corrected: boolean; source: Source }> {
  const mem = spaceFor(shopId);
  const project = customerProjectLabel(customerId);
  try {
    const searchCue = options?.cue || newText;
    let matches: Memory[] = [];

    try {
      matches = await mem.search(searchCue, {
        labels: { project },
        limit: 5,
      });
    } catch (searchErr) {
      if (searchErr instanceof GeniffyError) {
        console.error(
          `[Geniffy] correctMemory search fallback (requestId=${searchErr.requestId ?? 'none'}): ${searchErr.message}`,
        );
      }
    }

    if (matches.length === 0) {
      const listed = await mem.memories.list({ labels: { project }, limit: 10 });
      matches = listed.memories;
    }

    if (matches.length > 0) {
      const target = matches[0];
      const result = await mem.memories.correct(target.id, newText);
      if (options?.waitForLearning && result.source?.id) {
        await mem.sources.wait(result.source.id, { timeoutMs: 45000 });
      }
      return { corrected: result.corrected, source: result.source };
    }

    const added = await remember(
      shopId,
      customerId,
      newText,
      options?.date || new Date().toISOString().slice(0, 10),
      {
        externalId: options?.externalId,
        waitForLearning: options?.waitForLearning,
      },
    );
    return { corrected: false, source: added };
  } catch (error) {
    logGeniffyError(`correctMemory(${shopId}, ${customerId})`, error);
  }
}

/**
 * Returns what is remembered about a customer for the "What do you remember?" view.
 */
export async function context(
  shopId: string,
  customerId: string,
): Promise<{
  summary: string;
  memories: Array<{
    id: number;
    text: string;
    kind: string;
    saidAt: string | null;
  }>;
}> {
  const mem = spaceFor(shopId);
  const project = customerProjectLabel(customerId);
  try {
    const [briefingText, page] = await Promise.all([
      mem.briefing({
        project,
        cue: 'orders, items, balance, payments, promises, language and delivery preferences',
      }),
      mem.memories.list({ labels: { project }, limit: 50 }),
    ]);

    const cleanedSummary =
      briefingText?.trim() &&
      !/nothing is stored about this/i.test(briefingText)
        ? briefingText.trim()
        : page.memories.length > 0
          ? page.memories.map((m) => m.text).join('\n')
          : 'Nothing is known about this customer yet.';

    return {
      summary: cleanedSummary,
      memories: page.memories.map((m) => ({
        id: m.id,
        text: m.text,
        kind: m.kind,
        saidAt: m.said_at ?? null,
      })),
    };
  } catch (error) {
    logGeniffyError(`context(${shopId}, ${customerId})`, error);
  }
}

/**
 * Deletes all Geniffy sources labelled for this customer without deleting the whole shop space.
 */
export async function forget(
  shopId: string,
  customerId: string,
): Promise<{ deletedSources: number }> {
  const mem = spaceFor(shopId);
  const project = customerProjectLabel(customerId);
  try {
    const deletedSources = await mem.sources.deleteLabelled({ project });
    return { deletedSources };
  } catch (error) {
    logGeniffyError(`forget(${shopId}, ${customerId})`, error);
  }
}
