import { useCallback, useEffect, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { formatINR, langDisplayName } from '../data/seedData';
import { apiFetch } from '../lib/api';
import { Customer, ReminderLang } from '../types/khata';

interface ReminderSheetProps {
  customer: Customer | null;
  onClose: () => void;
}

export function ReminderSheet({ customer, onClose }: ReminderSheetProps) {
  const { activeShop, customers, logReminderSent, updatePreferredLanguage } = useKhata();
  const liveCustomer = customer
    ? customers.find((c) => c.id === customer.id) || customer
    : null;
  const [lang, setLang] = useState<ReminderLang>('en');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);

  const fetchGeminiDraft = useCallback(
    async (targetCustomer: Customer, targetLang: ReminderLang) => {
      setLoading(true);
      setDraftError(null);
      try {
        const res = await apiFetch<{ message: string }>('/api/reminder', {
          method: 'POST',
          body: JSON.stringify({
            customerName: targetCustomer.name,
            balanceDue: targetCustomer.balanceDue,
            statusText: targetCustomer.statusText,
            language: targetLang,
            shopName: activeShop.shopName,
          }),
        });
        setMessage(res.message || '');
      } catch (err) {
        setDraftError(err instanceof Error ? err.message : 'Failed to draft reminder.');
      } finally {
        setLoading(false);
      }
    },
    [activeShop.shopName],
  );

  useEffect(() => {
    if (customer) {
      const initialLang = customer.preferredLanguage || 'en';
      setLang(initialLang);
      setCopied(false);
      setSentNotice(false);
      fetchGeminiDraft(customer, initialLang);
    }
  }, [customer, fetchGeminiDraft]);

  if (!liveCustomer) return null;

  const handleLangChange = (nextLang: ReminderLang) => {
    setLang(nextLang);
    fetchGeminiDraft(liveCustomer, nextLang);
  };

  const handleSavePreferredLanguage = async () => {
    setSavingDefault(true);
    try {
      await updatePreferredLanguage(liveCustomer.id, lang);
    } finally {
      setSavingDefault(false);
    }
  };

  const handleCopy = () => {
    if (navigator.clipboard && message) {
      navigator.clipboard.writeText(message).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const cleanDigits = liveCustomer.phone.replace(/\D/g, '');
  const waHref = `https://wa.me/${cleanDigits || '91'}?text=${encodeURIComponent(message)}`;

  const handleOpenWhatsApp = async () => {
    await logReminderSent(liveCustomer.id, lang);
    setSentNotice(true);
    setTimeout(() => {
      onClose();
    }, 900);
  };

  const textareaFontClass =
    lang === 'bn' ? 'font-bengali' : lang === 'hi' ? 'font-devanagari' : 'font-body';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end md:items-center md:justify-center bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-sheet-title"
    >
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-md md:max-w-lg mx-auto flex flex-col bg-light-surface-dim rounded-t-2xl md:rounded-2xl overflow-hidden shadow-2xl">
        {/* Context Header Behind Sheet */}
        <div className="px-4 pt-5 pb-4 flex items-center justify-between">
          <div>
            <p className="font-label text-[13px] font-semibold text-light-on-surface-variant">
              {activeShop.shopName} · Collections
            </p>
            <p className="font-title text-[18px] font-semibold text-light-on-surface">
              {liveCustomer.name}
            </p>
          </div>
          <span className="font-headline text-[20px] font-semibold text-due tabular-nums">
            {formatINR(liveCustomer.balanceDue)}
          </span>
        </div>

        {/* Reminder Bottom Sheet */}
        <section
          aria-label="Send payment reminder"
          className="bg-light-surface-container-lowest border-t border-light-outline-variant rounded-t-2xl px-4 pt-4 pb-6 flex flex-col gap-4"
        >
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2
                id="reminder-sheet-title"
                className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface"
              >
                Send reminder
              </h2>
              <p className="font-body text-sm text-due tabular-nums">
                {liveCustomer.name} · {formatINR(liveCustomer.balanceDue)} ({liveCustomer.statusText})
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close reminder sheet"
              className="inline-flex items-center justify-center w-12 h-12 rounded text-light-on-surface-variant hover:bg-light-surface-container-low transition-colors"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          {/* Language Toggle: English, বাংলা, हिन्दी */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-[13px] font-semibold text-light-on-surface">
                Language
              </span>
              {lang === liveCustomer.preferredLanguage ? (
                <span className="font-label text-[11px] font-semibold text-paid">
                  Saved preference for {liveCustomer.name}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={savingDefault}
                  onClick={handleSavePreferredLanguage}
                  className="font-label text-xs font-semibold text-light-primary hover:underline disabled:opacity-50"
                >
                  {savingDefault
                    ? 'Saving...'
                    : `Save ${langDisplayName(lang)} as default`}
                </button>
              )}
            </div>
            <div
              role="tablist"
              aria-label="Reminder language"
              className="grid grid-cols-3 gap-1 p-1 rounded bg-light-surface-container border border-light-outline-variant"
            >
              <button
                type="button"
                role="tab"
                aria-selected={lang === 'en'}
                onClick={() => handleLangChange('en')}
                className={`min-h-12 rounded font-label text-[15px] font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                English
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lang === 'bn'}
                onClick={() => handleLangChange('bn')}
                className={`min-h-12 rounded font-bengali text-[15px] font-semibold transition-colors ${
                  lang === 'bn'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lang === 'hi'}
                onClick={() => handleLangChange('hi')}
                className={`min-h-12 rounded font-devanagari text-[15px] font-semibold transition-colors ${
                  lang === 'hi'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                हिन्दी
              </button>
            </div>
          </div>

          {draftError && (
            <div className="px-3 py-2 rounded bg-light-error-container border border-light-error text-light-on-error-container text-xs flex items-center justify-between gap-2">
              <span>{draftError}</span>
              <button
                type="button"
                onClick={() => fetchGeminiDraft(liveCustomer, lang)}
                className="font-label font-semibold underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Editable Polite Message */}
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-label text-[13px] font-semibold text-light-on-surface">
                Polite message
              </span>
              {loading && (
                <span className="font-label text-xs text-light-primary">Drafting...</span>
              )}
            </div>
            <textarea
              rows={5}
              value={loading ? 'Drafting polite reminder...' : message}
              readOnly={loading}
              onChange={(e) => setMessage(e.target.value)}
              className={`w-full p-3 rounded bg-light-surface border border-light-outline text-light-on-surface ${textareaFontClass} text-base leading-6 focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none`}
            />
          </label>

          {sentNotice && (
            <div className="px-3 py-2 rounded bg-paid-container text-on-paid-container text-sm font-label font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                check_circle
              </span>
              <span>Reminder logged in {liveCustomer.name}&apos;s khata</span>
            </div>
          )}

          {/* Copy & Open in WhatsApp Buttons */}
          <div className="grid grid-cols-[1fr_1.8fr] gap-3">
            <button
              type="button"
              disabled={loading || !message.trim()}
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 min-h-12 px-3 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-[15px] font-semibold hover:bg-light-primary-container transition-colors disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                {copied ? 'check' : 'content_copy'}
              </span>
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenWhatsApp}
              aria-disabled={loading || !message.trim()}
              className={`inline-flex items-center justify-center gap-1.5 min-h-12 px-3 py-2 rounded bg-paid text-on-paid font-label text-[15px] font-semibold hover:opacity-90 transition-opacity ${
                loading || !message.trim() ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                chat
              </span>
              <span>Open in WhatsApp</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
