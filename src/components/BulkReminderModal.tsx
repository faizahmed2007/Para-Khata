import { useCallback, useEffect, useMemo, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { formatINR, langDisplayName } from '../data/seedData';
import { apiFetch } from '../lib/api';
import { Customer, ReminderLang } from '../types/khata';

interface BulkReminderModalProps {
  open: boolean;
  overdueCustomers: Customer[];
  allDueCustomers: Customer[];
  onClose: () => void;
}

interface DraftRowState {
  lang: ReminderLang;
  message: string;
  loading: boolean;
  error: string | null;
  copied: boolean;
  logged: boolean;
}

export function BulkReminderModal({
  open,
  overdueCustomers,
  allDueCustomers,
  onClose,
}: BulkReminderModalProps) {
  const { activeShop, logReminderSent } = useKhata();
  const [scope, setScope] = useState<'overdue' | 'all'>('overdue');
  const [rows, setRows] = useState<Record<string, DraftRowState>>({});
  const [copiedAll, setCopiedAll] = useState(false);
  const [loggingAll, setLoggingAll] = useState(false);
  const [loggedAllDone, setLoggedAllDone] = useState(false);

  const targetCustomers = useMemo(() => {
    if (scope === 'overdue' && overdueCustomers.length > 0) return overdueCustomers;
    if (scope === 'all') return allDueCustomers;
    return overdueCustomers.length > 0 ? overdueCustomers : allDueCustomers;
  }, [scope, overdueCustomers, allDueCustomers]);

  const draftOne = useCallback(
    async (customer: Customer, langOverride?: ReminderLang) => {
      const targetLang = langOverride || customer.preferredLanguage || 'en';
      setRows((prev) => ({
        ...prev,
        [customer.id]: {
          lang: targetLang,
          message: prev[customer.id]?.message || '',
          loading: true,
          error: null,
          copied: false,
          logged: prev[customer.id]?.logged || false,
        },
      }));

      try {
        const res = await apiFetch<{ message: string }>('/api/reminder', {
          method: 'POST',
          body: JSON.stringify({
            customerName: customer.name,
            balanceDue: customer.balanceDue,
            statusText: customer.statusText,
            language: targetLang,
            shopName: activeShop.shopName,
          }),
        });
        setRows((prev) => ({
          ...prev,
          [customer.id]: {
            lang: targetLang,
            message: res.message || '',
            loading: false,
            error: null,
            copied: false,
            logged: prev[customer.id]?.logged || false,
          },
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to draft reminder.';
        setRows((prev) => ({
          ...prev,
          [customer.id]: {
            lang: targetLang,
            message: prev[customer.id]?.message || '',
            loading: false,
            error: msg,
            copied: false,
            logged: prev[customer.id]?.logged || false,
          },
        }));
      }
    },
    [activeShop.shopName],
  );

  useEffect(() => {
    if (!open) return;
    setCopiedAll(false);
    setLoggedAllDone(false);
    const list = overdueCustomers.length > 0 ? overdueCustomers : allDueCustomers;
    if (overdueCustomers.length === 0 && allDueCustomers.length > 0) {
      setScope('all');
    } else {
      setScope('overdue');
    }
    list.forEach((c) => {
      draftOne(c, c.preferredLanguage || 'en');
    });
  }, [open, overdueCustomers, allDueCustomers, draftOne]);

  if (!open) return null;

  const buildWhatsAppHref = (customer: Customer, msg: string) => {
    const cleanDigits = customer.phone.replace(/\D/g, '');
    return `https://wa.me/${cleanDigits || '91'}?text=${encodeURIComponent(msg)}`;
  };

  const handleCopyOne = (customerId: string) => {
    const msg = rows[customerId]?.message;
    if (navigator.clipboard && msg) {
      navigator.clipboard.writeText(msg).catch(() => {});
    }
    setRows((prev) => ({
      ...prev,
      [customerId]: {
        ...prev[customerId],
        copied: true,
      },
    }));
    setTimeout(() => {
      setRows((prev) =>
        prev[customerId] ? { ...prev, [customerId]: { ...prev[customerId], copied: false } } : prev,
      );
    }, 1500);
  };

  const handleOpenWhatsAppOne = async (customer: Customer) => {
    const lang = rows[customer.id]?.lang || customer.preferredLanguage || 'en';
    setRows((prev) => ({
      ...prev,
      [customer.id]: {
        ...prev[customer.id],
        logged: true,
      },
    }));
    await logReminderSent(customer.id, lang);
  };

  const readyRows = targetCustomers.filter((c) => (rows[c.id]?.message || '').trim().length > 0);
  const totalDueSum = targetCustomers.reduce((s, c) => s + c.balanceDue, 0);
  const anyLoading = targetCustomers.some((c) => rows[c.id]?.loading);

  const handleCopyAllLinks = () => {
    if (readyRows.length === 0) return;
    const bundle = readyRows
      .map((c, idx) => {
        const msg = rows[c.id]?.message || '';
        const href = buildWhatsAppHref(c, msg);
        return `${idx + 1}. ${c.name} (${formatINR(c.balanceDue)})\nMessage: ${msg}\nWhatsApp link: ${href}`;
      })
      .join('\n\n');

    if (navigator.clipboard) {
      navigator.clipboard.writeText(bundle).catch(() => {});
    }
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2200);
  };

  const handleLogAllPrepared = async () => {
    if (targetCustomers.length === 0) return;
    setLoggingAll(true);
    try {
      await Promise.all(
        targetCustomers.map((c) => {
          const lang = rows[c.id]?.lang || c.preferredLanguage || 'en';
          return logReminderSent(c.id, lang);
        }),
      );
      setRows((prev) => {
        const next = { ...prev };
        targetCustomers.forEach((c) => {
          if (next[c.id]) {
            next[c.id] = { ...next[c.id], logged: true };
          }
        });
        return next;
      });
      setLoggedAllDone(true);
    } finally {
      setLoggingAll(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-reminder-title"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative w-full max-w-2xl mx-auto flex flex-col max-h-[90vh] bg-light-surface-container-lowest border border-light-outline-variant rounded-t-2xl md:rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <header className="px-4 sm:px-5 pt-4 pb-3 border-b border-light-outline-variant bg-light-surface flex items-start justify-between gap-3">
          <div>
            <h2
              id="bulk-reminder-title"
              className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface"
            >
              Bulk payment reminders
            </h2>
            <p className="font-body text-xs sm:text-sm text-light-on-surface-variant">
              {targetCustomers.length} overdue customer{targetCustomers.length === 1 ? '' : 's'} ·{' '}
              <span className="font-semibold text-due tabular-nums">{formatINR(totalDueSum)}</span>{' '}
              total due · Drafted in each customer&apos;s preferred language
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk reminders"
            className="inline-flex items-center justify-center w-10 h-10 rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {/* Scope & Quick Bulk Actions */}
        <div className="px-4 sm:px-5 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container p-0.5">
            <button
              type="button"
              onClick={() => {
                setScope('overdue');
                overdueCustomers.forEach((c) => {
                  if (!rows[c.id]) draftOne(c, c.preferredLanguage || 'en');
                });
              }}
              className={`px-2.5 py-1 rounded text-xs font-label font-semibold transition-colors ${
                scope === 'overdue'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              Due today / overdue ({overdueCustomers.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('all');
                allDueCustomers.forEach((c) => {
                  if (!rows[c.id]) draftOne(c, c.preferredLanguage || 'en');
                });
              }}
              className={`px-2.5 py-1 rounded text-xs font-label font-semibold transition-colors ${
                scope === 'all'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              All with balance ({allDueCustomers.length})
            </button>
          </div>

          <button
            type="button"
            disabled={anyLoading}
            onClick={() =>
              targetCustomers.forEach((c) =>
                draftOne(c, rows[c.id]?.lang || c.preferredLanguage || 'en'),
              )
            }
            className="inline-flex items-center gap-1 text-xs font-label font-semibold text-light-primary hover:underline disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              refresh
            </span>
            <span>Redraft all</span>
          </button>
        </div>

        {/* Scrollable List of Customer Reminder Links */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3">
          {targetCustomers.length === 0 ? (
            <div className="p-6 text-center text-sm text-light-on-surface-variant">
              No overdue customers to remind right now.
            </div>
          ) : (
            targetCustomers.map((customer) => {
              const state = rows[customer.id] || {
                lang: customer.preferredLanguage || 'en',
                message: '',
                loading: false,
                error: null,
                copied: false,
                logged: false,
              };
              const href = buildWhatsAppHref(customer, state.message);
              const fontClass =
                state.lang === 'bn'
                  ? 'font-bengali'
                  : state.lang === 'hi'
                    ? 'font-devanagari'
                    : 'font-body';

              return (
                <article
                  key={customer.id}
                  className="rounded-xl border border-light-outline-variant bg-light-surface p-3.5 flex flex-col gap-2.5"
                >
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-title text-base font-semibold text-light-on-surface">
                          {customer.name}
                        </h3>
                        <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant">
                          {langDisplayName(state.lang)}
                        </span>
                        {state.logged && (
                          <span className="inline-flex items-center gap-1 font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-paid-container text-on-paid-container">
                            <span className="material-symbols-outlined text-xs" aria-hidden="true">
                              check_circle
                            </span>
                            <span>Logged</span>
                          </span>
                        )}
                      </div>
                      <p className="font-body text-xs text-light-on-surface-variant">
                        {customer.phone} · {customer.statusText}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-headline text-lg font-bold text-due tabular-nums">
                        {formatINR(customer.balanceDue)}
                      </span>
                      <select
                        aria-label={`Language for ${customer.name}`}
                        value={state.lang}
                        onChange={(e) => draftOne(customer, e.target.value as ReminderLang)}
                        className="min-h-8 px-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-xs font-label font-semibold outline-none focus:border-light-primary"
                      >
                        <option value="bn">বাংলা</option>
                        <option value="hi">हिन्दी</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                  </header>

                  {state.error && (
                    <div className="px-2.5 py-1.5 rounded bg-light-error-container border border-light-error text-light-on-error-container text-xs flex items-center justify-between gap-2">
                      <span>{state.error}</span>
                      <button
                        type="button"
                        onClick={() => draftOne(customer, state.lang)}
                        className="font-label font-semibold underline shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={state.loading ? 'Drafting polite reminder...' : state.message}
                    readOnly={state.loading}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) => ({
                        ...prev,
                        [customer.id]: { ...state, message: val },
                      }));
                    }}
                    placeholder="Write or generate payment reminder..."
                    className={`w-full p-2.5 rounded bg-light-surface-container-lowest border border-light-outline text-sm ${fontClass} text-light-on-surface outline-none focus:border-light-primary`}
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={state.loading || !state.message.trim()}
                      onClick={() => handleCopyOne(customer.id)}
                      className="inline-flex items-center gap-1 min-h-9 px-3 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-primary font-label text-xs font-semibold hover:bg-light-primary-container disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        {state.copied ? 'check' : 'content_copy'}
                      </span>
                      <span>{state.copied ? 'Copied' : 'Copy'}</span>
                    </button>

                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleOpenWhatsAppOne(customer)}
                      aria-disabled={state.loading || !state.message.trim()}
                      className={`inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded bg-paid text-on-paid font-label text-xs font-semibold hover:opacity-90 ${
                        state.loading || !state.message.trim()
                          ? 'pointer-events-none opacity-50'
                          : ''
                      }`}
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        chat
                      </span>
                      <span>Send WhatsApp</span>
                    </a>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Sticky Bulk Footer */}
        <footer className="px-4 sm:px-5 py-3 border-t border-light-outline-variant bg-light-surface flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-body text-light-on-surface-variant">
            {loggedAllDone ? (
              <span className="text-paid font-semibold">
                All {targetCustomers.length} reminders logged in khata timelines.
              </span>
            ) : (
              <span>
                {readyRows.length} of {targetCustomers.length} reminder links ready
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={readyRows.length === 0}
              onClick={handleCopyAllLinks}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-primary font-label text-sm font-semibold hover:bg-light-primary-container disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                {copiedAll ? 'check' : 'link'}
              </span>
              <span>
                {copiedAll ? 'All links copied!' : `Copy all links (${readyRows.length})`}
              </span>
            </button>

            <button
              type="button"
              disabled={targetCustomers.length === 0 || loggingAll}
              onClick={handleLogAllPrepared}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                done_all
              </span>
              <span>{loggingAll ? 'Logging...' : 'Mark all prepared'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
