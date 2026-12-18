import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { formatINR, getTodayIso } from '../data/seedData';
import { exportCustomerKhataPdf } from '../lib/pdfExport';
import { AppRoute, Customer, ReminderLang, TimelineEntry } from '../types/khata';
import { AppShell } from './AppShell';

interface CustomerDetailViewProps {
  customerId: string;
  onNavigate: (route: AppRoute) => void;
  onRemind: (customer: Customer) => void;
}

export function CustomerDetailView({
  customerId,
  onNavigate,
  onRemind,
}: CustomerDetailViewProps) {
  const {
    activeShop,
    customers,
    deliveries,
    timelines,
    memoryContexts,
    loadCustomerDetails,
    fetchCustomerMemory,
    recordPayment,
    addPromise,
    updatePreferredLanguage,
    forgetCustomer,
  } = useKhata();

  const customer = customers.find((c) => c.id === customerId);
  const entries = timelines[customerId] || [];
  const memoryContext = memoryContexts[customerId];

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [savingPayment, setSavingPayment] = useState(false);

  const [promiseOpen, setPromiseOpen] = useState(false);
  const [promiseText, setPromiseText] = useState('');
  const [promiseDateIso, setPromiseDateIso] = useState(getTodayIso());

  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);

  const [forgetOpen, setForgetOpen] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  const loadMemory = useCallback(async () => {
    setMemoryLoading(true);
    setMemoryError(null);
    try {
      await fetchCustomerMemory(customerId);
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Failed to load memory.');
    } finally {
      setMemoryLoading(false);
    }
  }, [customerId, fetchCustomerMemory]);

  useEffect(() => {
    loadCustomerDetails(customerId);
    loadMemory();
  }, [customerId, loadCustomerDetails, loadMemory]);

  useEffect(() => {
    if (customer) {
      setPayAmount(String(customer.balanceDue > 0 ? customer.balanceDue : 100));
    }
  }, [customer]);

  if (!customer) {
    return (
      <AppShell
        route={{ name: 'customers' }}
        onNavigate={onNavigate}
        title="Customer not found"
        subtitle={activeShop.shopName}
        contextualBack={{
          label: 'Back to Customers',
          onBack: () => onNavigate({ name: 'customers' }),
        }}
      >
        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center flex flex-col items-center gap-3">
          <p className="font-body text-base text-light-on-surface-variant">
            This customer account is no longer in your khata.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'customers' })}
            className="min-h-12 px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold"
          >
            Back to Customers
          </button>
        </div>
      </AppShell>
    );
  }

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    const amt = parseInt(payAmount, 10) || 0;
    if (amt <= 0) return;
    setSavingPayment(true);
    try {
      await recordPayment(customer.id, amt, payMethod);
      setPaymentOpen(false);
      await loadMemory();
    } finally {
      setSavingPayment(false);
    }
  };

  const handleSavePromise = async (e: FormEvent) => {
    e.preventDefault();
    if (!promiseText.trim()) return;
    await addPromise(customer.id, promiseText.trim(), promiseDateIso || getTodayIso());
    setPromiseText('');
    setPromiseOpen(false);
    await loadMemory();
  };

  const handleLanguageChange = async (lang: ReminderLang) => {
    await updatePreferredLanguage(customer.id, lang);
  };

  const handleConfirmForget = async () => {
    setForgetting(true);
    try {
      await forgetCustomer(customer.id);
      setForgetOpen(false);
      onNavigate({ name: 'customers' });
    } finally {
      setForgetting(false);
    }
  };

  const renderEntryIcon = (entry: TimelineEntry) => {
    switch (entry.entryType) {
      case 'order':
        return { icon: 'shopping_bag', color: 'text-light-primary', titleColor: 'text-light-on-surface-variant' };
      case 'order_due':
        return { icon: 'receipt_long', color: 'text-due', titleColor: 'text-due' };
      case 'promise':
        return { icon: 'event_note', color: 'text-due', titleColor: 'text-light-on-surface-variant' };
      case 'payment':
        return { icon: 'check_circle', color: 'text-paid', titleColor: 'text-paid' };
      case 'reminder':
        return { icon: 'chat', color: 'text-light-tertiary', titleColor: 'text-light-tertiary' };
    }
  };

  return (
    <AppShell
      route={{ name: 'customer-detail', customerId: customer.id }}
      onNavigate={onNavigate}
      title={customer.name}
      subtitle={`${customer.phone} · ${customer.lane}`}
      contextualBack={{
        label: 'Back to Customers',
        onBack: () => onNavigate({ name: 'customers' }),
      }}
    >
      {/* Balance Card at Top */}
      <section
        aria-label="Current balance"
        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-[13px] font-semibold text-light-on-surface-variant">
            Total balance due
          </span>
          <span
            className={`font-label text-xs font-semibold px-2.5 py-1 rounded ${
              customer.balanceDue > 0
                ? 'bg-due-container text-on-due-container'
                : 'bg-paid-container text-on-paid-container'
            }`}
          >
            {customer.statusText}
          </span>
        </div>

        <p
          className={`font-display text-[32px] leading-[38px] font-bold tracking-[-0.5px] tabular-nums ${
            customer.balanceDue > 0 ? 'text-due' : 'text-paid'
          }`}
        >
          {formatINR(customer.balanceDue)}
        </p>

        {/* Preferred Reminder Language Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-surface-container">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Preferred reminder language
          </span>
          <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container p-0.5">
            {(
              [
                { id: 'en', label: 'English' },
                { id: 'bn', label: 'বাংলা' },
                { id: 'hi', label: 'हिन्दी' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleLanguageChange(opt.id)}
                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  customer.preferredLanguage === opt.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[1.5fr_1fr] md:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setPaymentOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-12 px-3 py-2 rounded bg-paid text-on-paid font-label text-[15px] font-semibold whitespace-nowrap hover:opacity-90 transition-opacity"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              payments
            </span>
            <span>Record payment</span>
          </button>

          <button
            type="button"
            onClick={() => onRemind(customer)}
            className="inline-flex items-center justify-center gap-1.5 min-h-12 px-3 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-[15px] font-semibold hover:bg-light-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              chat
            </span>
            <span>Remind</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigate({ name: 'new-message', preselectedCustomerId: customer.id })
            }
            className="col-span-2 md:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-12 px-3 py-2 rounded bg-light-primary-container text-light-on-primary-container font-label text-[15px] font-semibold hover:opacity-90 transition-opacity"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              add_comment
            </span>
            <span>New order</span>
          </button>
        </div>

        {/* Export Khata PDF & Print Row */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-light-surface-container print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-xs font-semibold hover:bg-light-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              print
            </span>
            <span>Print khata</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportCustomerKhataPdf({
                shop: activeShop,
                customer,
                timeline: entries,
                pendingDeliveries: deliveries.filter(
                  (d) => d.customerId === customer.id && d.status === 'pending',
                ),
              })
            }
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-primary text-light-primary font-label text-xs font-semibold hover:bg-light-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Export Khata PDF</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-7 items-start">
        {/* Dated Timeline */}
        <section aria-label="Khata timeline" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface">
              Timeline
            </h2>
            <button
              type="button"
              onClick={() => setPromiseOpen((v) => !v)}
              className="inline-flex items-center gap-1 min-h-10 px-3 rounded text-light-primary font-label text-[13px] font-semibold hover:bg-light-primary-container transition-colors"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                event_note
              </span>
              <span>Add promise</span>
            </button>
          </div>

          {promiseOpen && (
            <form
              onSubmit={handleSavePromise}
              className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-4 flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    Promise note
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={250}
                    value={promiseText}
                    onChange={(e) => setPromiseText(e.target.value)}
                    placeholder="Will pay on Friday"
                    className="min-h-11 px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-sm outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    Promised date
                  </span>
                  <input
                    type="date"
                    required
                    value={promiseDateIso}
                    onChange={(e) => setPromiseDateIso(e.target.value)}
                    className="min-h-11 px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-sm outline-none focus:border-light-primary"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPromiseOpen(false)}
                  className="min-h-10 px-3 rounded text-sm font-label font-semibold text-light-on-surface-variant"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-10 px-4 rounded bg-due text-on-due text-sm font-label font-semibold"
                >
                  Save promise
                </button>
              </div>
            </form>
          )}

          {entries.length === 0 ? (
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center text-sm text-light-on-surface-variant">
              No orders or payments recorded yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {entries.map((entry) => {
                const style = renderEntryIcon(entry);
                const isPromise = entry.entryType === 'promise';
                return (
                  <article
                    key={entry.id}
                    className={`${
                      isPromise
                        ? 'bg-light-surface-container-low'
                        : 'bg-light-surface-container-lowest'
                    } border border-light-outline-variant rounded-xl p-3 flex items-center justify-between gap-3`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`material-symbols-outlined text-lg ${style.color} mt-0.5 shrink-0`}
                        aria-hidden="true"
                      >
                        {style.icon}
                      </span>
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className={`font-mono text-xs ${style.titleColor}`}>
                          {entry.title}
                        </span>
                        <p className="font-body text-sm text-light-on-surface break-words">
                          {entry.description}
                        </p>
                      </div>
                    </div>
                    {entry.amount !== 0 && (
                      <span
                        className={`font-title text-base font-semibold tabular-nums shrink-0 ${
                          entry.entryType === 'payment'
                            ? 'text-paid'
                            : entry.entryType === 'order_due'
                              ? 'text-due'
                              : 'text-light-on-surface'
                        }`}
                      >
                        {formatINR(entry.amount)}
                      </span>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="flex flex-col gap-7">
          {/* What do you remember? (Live Geniffy context) */}
          <section
            aria-label="What do you remember"
            className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-lg text-light-primary"
                  aria-hidden="true"
                >
                  psychology
                </span>
                <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface">
                  What do you remember?
                </h2>
              </div>
              <button
                type="button"
                disabled={memoryLoading}
                onClick={loadMemory}
                className="min-h-10 px-2.5 rounded text-light-primary font-label text-xs font-semibold hover:bg-light-primary-container transition-colors disabled:opacity-50"
              >
                {memoryLoading ? 'Checking...' : 'Refresh'}
              </button>
            </div>

            {memoryError ? (
              <div className="p-3 rounded bg-light-error-container text-light-on-error-container text-xs">
                {memoryError}
              </div>
            ) : memoryLoading && !memoryContext ? (
              <p className="font-body text-sm text-light-on-surface-variant">
                Reading remembered notes for {customer.name}...
              </p>
            ) : (
              <>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded p-3">
                  <p className="font-body text-sm text-light-on-surface whitespace-pre-line text-pretty">
                    {memoryContext?.summary || 'Nothing is known about this customer yet.'}
                  </p>
                </div>

                {memoryContext && memoryContext.memories.length > 0 && (
                  <ul className="flex flex-col gap-2">
                    {memoryContext.memories.map((mem) => (
                      <li
                        key={mem.id}
                        className="bg-light-surface-container-lowest border border-light-outline-variant rounded px-3 py-2 flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-light-on-surface-variant">
                          <span>{mem.kind}</span>
                          {mem.saidAt && <span>{mem.saidAt}</span>}
                        </div>
                        <p className="font-body text-xs text-light-on-surface text-pretty">
                          {mem.text}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            <div className="flex items-center justify-between gap-2 bg-light-surface-container-lowest border border-light-outline-variant rounded px-3 py-2.5">
              <span className="font-body text-sm text-light-on-surface">
                Delivery preference
              </span>
              <span className="font-label text-[13px] font-semibold text-light-on-surface-variant shrink-0">
                {customer.deliveryPreference || 'Anytime'}
              </span>
            </div>
          </section>

          {/* Forget this customer */}
          <section
            aria-label="Customer removal"
            className="pt-3 border-t border-light-outline-variant flex flex-col gap-2"
          >
            <button
              type="button"
              onClick={() => setForgetOpen(true)}
              className="inline-flex items-center justify-center gap-2 min-h-12 w-full px-4 py-3 rounded bg-light-error-container text-light-on-error-container border border-light-error font-label text-[15px] font-semibold hover:bg-light-error hover:text-light-on-error transition-colors"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                person_remove
              </span>
              <span>Forget this customer</span>
            </button>
          </section>
        </div>
      </div>

      {/* Record Payment Modal */}
      {paymentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-dialog-title"
        >
          <div
            className="absolute inset-0"
            onClick={() => setPaymentOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSavePayment}
            className="relative w-full max-w-sm rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-light-on-surface shadow-xl"
          >
            <header className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2
                  id="payment-dialog-title"
                  className="font-title text-[18px] font-semibold text-light-on-surface"
                >
                  Record payment
                </h2>
                <p className="font-body text-sm text-light-on-surface-variant">
                  {customer.name} · {formatINR(customer.balanceDue)} due
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentOpen(false)}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-10 h-10 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="mb-6 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[13px] font-semibold text-light-on-surface">
                  Amount received (₹)
                </span>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="min-h-12 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-headline text-[20px] font-semibold tabular-nums outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                />
              </label>

              <div className="flex flex-col gap-1">
                <span className="font-label text-[13px] font-semibold text-light-on-surface">
                  Payment mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {['UPI', 'Cash'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPayMethod(mode)}
                      className={`min-h-11 rounded font-label text-sm font-semibold border transition-colors ${
                        payMethod === mode
                          ? 'bg-paid-container text-on-paid-container border-paid'
                          : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <footer className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPaymentOpen(false)}
                className="min-h-12 px-4 py-2 rounded bg-light-surface-container-low text-light-on-surface font-label text-[15px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPayment}
                className="min-h-12 px-4 py-2 rounded bg-paid text-on-paid font-label text-[15px] font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {savingPayment ? 'Saving...' : 'Save payment'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* Forget Customer Confirmation Alert Dialog */}
      {forgetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="forget-dialog-title"
          aria-describedby="forget-dialog-body"
        >
          <div
            className="absolute inset-0"
            onClick={() => setForgetOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-sm rounded-2xl bg-light-surface-container-lowest border border-light-error p-6 text-light-on-surface shadow-xl">
            <header className="mb-3">
              <h2
                id="forget-dialog-title"
                className="font-title text-[18px] font-semibold text-light-error"
              >
                Forget {customer.name}?
              </h2>
            </header>
            <div id="forget-dialog-body" className="mb-6">
              <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                Their khata ledger ({formatINR(customer.balanceDue)} due), order timeline, and all Geniffy memories for this customer will be permanently deleted.
              </p>
            </div>
            <footer className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setForgetOpen(false)}
                className="min-h-12 px-4 py-2 rounded bg-light-surface-container-low text-light-on-surface font-label text-[15px] font-semibold"
              >
                Keep customer
              </button>
              <button
                type="button"
                disabled={forgetting}
                onClick={handleConfirmForget}
                className="inline-flex items-center justify-center min-h-12 px-4 py-2 rounded bg-light-error text-light-on-error font-label text-[15px] font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {forgetting ? 'Forgetting...' : 'Forget customer'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </AppShell>
  );
}
