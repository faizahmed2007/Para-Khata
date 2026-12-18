import { useEffect, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import {
  DEFAULT_SAMPLE_WHATSAPP,
  formatINR,
  getTodayIso,
  matchCatalogRate,
} from '../data/seedData';
import { AppRoute, DraftOrderItem, OrderUnit } from '../types/khata';
import { AppShell } from './AppShell';

interface DraftOrderViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function DraftOrderView({ onNavigate }: DraftOrderViewProps) {
  const { activeShop, priceList, customers, draftOrder, confirmDraftOrder } = useKhata();

  const fallbackCustomer =
    customers.find((c) => c.id === draftOrder?.customerId) ||
    customers.find((c) => c.id === 'rina_das') ||
    customers[0];

  const [items, setItems] = useState<DraftOrderItem[]>(draftOrder?.items || []);
  const [deliveryDate, setDeliveryDate] = useState(
    draftOrder?.deliveryDate || getTodayIso(),
  );
  const [slotLabel, setSlotLabel] = useState(draftOrder?.slotLabel || '');
  const [addToBalance, setAddToBalance] = useState(true);
  const [paidNowInput, setPaidNowInput] = useState('0');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (draftOrder) {
      setItems(draftOrder.items);
      setDeliveryDate(draftOrder.deliveryDate || getTodayIso());
      setSlotLabel(draftOrder.slotLabel || '');
    }
  }, [draftOrder]);

  if (!draftOrder || !fallbackCustomer) {
    return (
      <AppShell
        route={{ name: 'draft-order' }}
        onNavigate={onNavigate}
        title="Draft Order"
        subtitle="No draft active"
        contextualBack={{
          label: 'Back to New Message',
          onBack: () => onNavigate({ name: 'new-message' }),
        }}
      >
        <div className="max-w-md mx-auto bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-3xl text-light-outline" aria-hidden="true">
            receipt_long
          </span>
          <p className="font-body text-sm text-light-on-surface-variant">
            Start from New Message by pasting or speaking a customer order.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'new-message' })}
            className="min-h-11 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold"
          >
            Go to New Message
          </button>
        </div>
      </AppShell>
    );
  }

  const customer = fallbackCustomer;
  const originalMessage = draftOrder.originalMessage || DEFAULT_SAMPLE_WHATSAPP;
  const recalledMemory =
    draftOrder.recalledMemory || 'Nothing is known about this customer yet.';
  const unclear = draftOrder.unclear || [];

  const updateItem = (id: string, patch: Partial<DraftOrderItem>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (typeof patch.name === 'string') {
          const norm = patch.name.trim().toLowerCase();
          const customMatch = priceList.find((p) => {
            const pNorm = p.name.trim().toLowerCase();
            return pNorm === norm || (norm && (norm.includes(pNorm) || pNorm.includes(norm)));
          });
          const matched = customMatch
            ? { rate: customMatch.rate, unit: customMatch.unit }
            : activeShop.isDemo
              ? matchCatalogRate(patch.name)
              : null;
          if (matched && (it.rate === 0 || it.rateMatched)) {
            next.rate = matched.rate;
            next.unit = matched.unit;
            next.rateMatched = true;
          }
        }
        return next;
      }),
    );
  };

  const addEmptyItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${prev.length}`,
        name: '',
        qty: 1,
        unit: 'kg',
        rate: 0,
        source: 'message',
      },
    ]);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const orderTotal = items.reduce(
    (sum, item) => sum + Math.round((item.qty || 0) * (item.rate || 0)),
    0,
  );
  const prevDue = customer.balanceDue || 0;
  const paidNow = Math.max(0, Math.round(Number(paidNowInput) || 0));
  const totalOutstanding = addToBalance
    ? Math.max(0, prevDue + orderTotal - paidNow)
    : Math.max(0, prevDue - paidNow);

  const handleConfirm = async () => {
    if (items.every((i) => !i.name.trim())) return;
    setConfirming(true);
    try {
      await confirmDraftOrder(
        {
          ...draftOrder,
          customerId: customer.id,
          originalMessage,
          items,
          deliveryDate,
          slotLabel,
        },
        { addToBalance, paidNow },
      );
      onNavigate({ name: 'today' });
    } finally {
      setConfirming(false);
    }
  };

  return (
    <AppShell
      route={{ name: 'draft-order' }}
      onNavigate={onNavigate}
      title="Draft Order"
      subtitle={customer.name}
      contextualBack={{
        label: 'Back to New Message',
        onBack: () =>
          onNavigate({ name: 'new-message', preselectedCustomerId: customer.id }),
      }}
    >
      <div className="max-w-2xl w-full mx-auto flex flex-col gap-4">
        {/* Original Message */}
        <section
          aria-label="Original WhatsApp message"
          className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-3 flex flex-col gap-1"
        >
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Original message
          </span>
          <p className="font-body text-sm text-light-on-surface text-pretty">
            &ldquo;{originalMessage}&rdquo;
          </p>
        </section>

        {/* Memory Used Panel (from Geniffy recall before Gemini) */}
        <section
          aria-label="Memory used"
          className="bg-light-tertiary-container/60 border border-light-tertiary/40 rounded-xl p-3.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-base text-light-tertiary"
              aria-hidden="true"
            >
              psychology
            </span>
            <h2 className="font-label text-xs font-semibold uppercase tracking-wide text-light-on-tertiary-container">
              Memory used
            </h2>
          </div>
          <p className="font-body text-sm text-light-on-tertiary-container whitespace-pre-line text-pretty">
            {recalledMemory}
          </p>
        </section>

        {/* Unclear / Clarification Prompts (when Gemini refuses to guess) */}
        {unclear.length > 0 && (
          <section
            role="region"
            aria-label="Needs clarification"
            className="bg-due-container border border-due rounded-xl p-4 flex items-start gap-3 text-on-due-container"
          >
            <span className="material-symbols-outlined text-xl text-due shrink-0 mt-0.5" aria-hidden="true">
              help
            </span>
            <div className="flex flex-col gap-1.5">
              <h2 className="font-title text-base font-semibold">
                Need clarification from {customer.name}
              </h2>
              <ul className="list-disc pl-4 font-body text-sm flex flex-col gap-1">
                {unclear.map((question, idx) => (
                  <li key={idx}>{question}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Payment or Promise Mentioned */}
        {draftOrder.paymentOrPromiseMentioned && (
          <div className="px-4 py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center gap-2.5 text-sm">
            <span className="material-symbols-outlined text-lg text-light-primary" aria-hidden="true">
              event_note
            </span>
            <span className="font-body text-light-on-surface">
              <strong>Noted from message:</strong> {draftOrder.paymentOrPromiseMentioned}
            </span>
          </div>
        )}

        {/* Existing Due from Ledger */}
        {prevDue > 0 && (
          <div
            role="region"
            aria-label="Previous due balance"
            className="flex items-center gap-3 px-4 py-3 rounded-xl bg-due-container border border-due text-on-due-container"
          >
            <span className="material-symbols-outlined text-lg text-due shrink-0" aria-hidden="true">
              schedule
            </span>
            <div>
              <h2 className="font-title text-base font-semibold text-on-due-container tabular-nums">
                Previous due: {formatINR(prevDue)} ({customer.statusText})
              </h2>
              <p className="font-body text-sm text-on-due-container">
                Read from {customer.name}&apos;s khata ledger.
              </p>
            </div>
          </div>
        )}

        {/* Editable Item Rows */}
        <section aria-label="Order items" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface">
              Items ({items.length})
            </h2>
            <button
              type="button"
              onClick={addEmptyItem}
              className="inline-flex items-center gap-1 min-h-10 px-3 rounded text-light-primary font-label text-[13px] font-semibold hover:bg-light-primary-container transition-colors"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                add
              </span>
              <span>Add item</span>
            </button>
          </div>

          {items.length === 0 ? (
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center flex flex-col items-center gap-3">
              <p className="font-body text-sm text-light-on-surface-variant">
                No confirmed items yet. Ask {customer.name} what they need or add items below.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({ name: 'new-message', preselectedCustomerId: customer.id })
                  }
                  className="min-h-11 px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-sm font-semibold"
                >
                  Edit message
                </button>
                <button
                  type="button"
                  onClick={addEmptyItem}
                  className="min-h-11 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold"
                >
                  + Add item manually
                </button>
              </div>
            </div>
          ) : (
            items.map((item) => {
              const rowAmt = Math.round((item.qty || 0) * (item.rate || 0));
              return (
                <article
                  key={item.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      placeholder="Item name"
                      aria-label="Item name"
                      className="flex-1 min-w-0 min-h-10 px-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-title text-base font-semibold focus:border-light-primary focus:ring-1 focus:ring-light-primary outline-none"
                    />
                    {item.source === 'memory' && (
                      <span className="font-label text-xs font-semibold px-2 py-1 rounded bg-light-tertiary-container text-light-on-tertiary-container shrink-0">
                        Filled from memory
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label="Remove item"
                      className="inline-flex items-center justify-center w-10 h-10 rounded text-light-outline hover:bg-light-error-container hover:text-light-error transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-lg" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 items-end">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                        Qty
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={item.qty}
                        onChange={(e) =>
                          updateItem(item.id, {
                            qty: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="min-h-10 w-full px-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-sm tabular-nums outline-none focus:border-light-primary"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                        Unit
                      </span>
                      <select
                        value={item.unit}
                        onChange={(e) =>
                          updateItem(item.id, { unit: e.target.value as OrderUnit })
                        }
                        className="min-h-10 w-full px-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-sm outline-none focus:border-light-primary"
                      >
                        <option value="kg">kg</option>
                        <option value="500 g">500 g</option>
                        <option value="g">g</option>
                        <option value="L">L</option>
                        <option value="pkt">pkt</option>
                        <option value="pc">pc</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                        Rate (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={item.rate}
                        onChange={(e) =>
                          updateItem(item.id, {
                            rate: parseFloat(e.target.value) || 0,
                            rateMatched: false,
                          })
                        }
                        className="min-h-10 w-full px-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-sm tabular-nums outline-none focus:border-light-primary"
                      />
                    </label>

                    <div className="flex flex-col items-end gap-1">
                      <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                        Amount
                      </span>
                      <span className="min-h-10 flex items-center font-headline text-[18px] font-semibold text-light-on-surface tabular-nums">
                        {formatINR(rowAmt)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Delivery Date & Slot */}
        {items.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[13px] font-semibold text-light-on-surface">
                  Delivery date
                </span>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="min-h-12 w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-body text-base focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-[13px] font-semibold text-light-on-surface">
                  Delivery slot (optional)
                </span>
                <input
                  type="text"
                  maxLength={60}
                  value={slotLabel}
                  onChange={(e) => setSlotLabel(e.target.value)}
                  placeholder="e.g. Evening 6 PM"
                  className="min-h-12 w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-body text-base focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
                />
              </label>
            </div>

            {/* Amount Paid Now & Khata Balance Toggle */}
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-3.5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addToBalance}
                    onChange={(e) => setAddToBalance(e.target.checked)}
                    className="w-5 h-5 rounded text-light-primary border-light-outline focus:ring-light-primary"
                  />
                  <span className="font-body text-sm text-light-on-surface">
                    Record on {customer.name}&apos;s khata
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                    Paid now (₹):
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={paidNowInput}
                    onChange={(e) => setPaidNowInput(e.target.value)}
                    aria-label="Amount paid now"
                    className="w-24 min-h-10 px-2.5 rounded bg-light-surface-container-lowest border border-light-outline text-sm font-mono tabular-nums outline-none focus:border-light-primary"
                  />
                </div>
              </div>
            </div>

            {/* Order Total & Total Outstanding */}
            <section
              aria-label="Order totals"
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-body text-base text-light-on-surface-variant">
                  Order total
                </span>
                <span className="font-headline text-[20px] font-semibold text-light-on-surface tabular-nums">
                  {formatINR(orderTotal)}
                </span>
              </div>
              {prevDue > 0 && (
                <div className="flex items-center justify-between text-sm text-due">
                  <span className="font-body">Previous due</span>
                  <span className="font-mono font-semibold tabular-nums">
                    +{formatINR(prevDue)}
                  </span>
                </div>
              )}
              {paidNow > 0 && (
                <div className="flex items-center justify-between text-sm text-paid">
                  <span className="font-body">Paid now</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{formatINR(paidNow)}
                  </span>
                </div>
              )}
              <div className="border-t border-light-surface-container pt-3 flex items-center justify-between">
                <span className="font-title text-[18px] font-semibold text-due">
                  Total outstanding
                </span>
                <span className="font-headline text-2xl font-bold text-due tabular-nums">
                  {formatINR(totalOutstanding)}
                </span>
              </div>
            </section>

            {/* Confirm Order CTA */}
            <button
              type="button"
              disabled={confirming || items.every((i) => !i.name.trim())}
              onClick={handleConfirm}
              className="inline-flex items-center justify-center gap-2 min-h-14 w-full px-6 py-3 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:bg-light-on-primary-container disabled:opacity-50 transition-colors"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                check
              </span>
              <span>{confirming ? 'Saving order & memory...' : 'Confirm order'}</span>
            </button>
          </>
        )}
      </div>
    </AppShell>
  );
}
