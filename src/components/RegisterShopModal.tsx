import { FormEvent, useEffect, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { ReminderLang, ShopInfo, ShopType } from '../types/khata';

interface RegisterShopModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (shop: ShopInfo) => void;
}

const SHOP_TYPES: ShopType[] = ['Kirana', 'Wholesaler', 'Home kitchen', 'Other'];

export function RegisterShopModal({ open, onClose, onCreated }: RegisterShopModalProps) {
  const { user, registerFreshShop, finishOnboarding } = useKhata();
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [locality, setLocality] = useState('');
  const [phone, setPhone] = useState('');
  const [shopType, setShopType] = useState<ShopType>('Kirana');
  const [preferredLanguage, setPreferredLanguage] = useState<ReminderLang>('en');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setOwnerName((prev) => prev || user?.displayName || '');
      setError(null);
    }
  }, [open, user]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !ownerName.trim() || !locality.trim()) {
      setError('Shop name, owner name, and area/neighbourhood are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await registerFreshShop({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        locality: locality.trim(),
        phone: phone.trim(),
        shopType,
        preferredLanguage,
      });
      finishOnboarding();
      setShopName('');
      setLocality('');
      setPhone('');
      onCreated?.(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register shop.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-shop-title"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-light-on-surface shadow-xl flex flex-col gap-4"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="material-symbols-outlined text-2xl text-light-primary"
              aria-hidden="true"
            >
              add_business
            </span>
            <div>
              <h2
                id="register-shop-title"
                className="font-title text-[18px] font-semibold text-light-on-surface"
              >
                Register a new shop
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant">
                Create a separate digital khata ledger and memory space
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center w-10 h-10 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {error && (
          <div className="px-3 py-2 rounded bg-light-error-container border border-light-error text-light-on-error-container text-sm">
            {error}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="font-label text-[13px] font-semibold text-light-on-surface">
            Shop name *
          </span>
          <input
            type="text"
            required
            maxLength={80}
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="e.g. Annapurna Grocery"
            className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-sm focus:border-light-primary outline-none"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Owner name *
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Shopkeeper name"
              className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-sm focus:border-light-primary outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Area or neighbourhood *
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="e.g. Gariahat, Kolkata"
              className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-sm focus:border-light-primary outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Shop type
            </span>
            <select
              value={shopType}
              onChange={(e) => setShopType(e.target.value as ShopType)}
              className="min-h-11 w-full px-2.5 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface text-sm outline-none focus:border-light-primary"
            >
              {SHOP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Reminder lang
            </span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as ReminderLang)}
              className="min-h-11 w-full px-2.5 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface text-sm outline-none focus:border-light-primary"
            >
              <option value="en">English</option>
              <option value="bn">Bengali</option>
              <option value="hi">Hindi</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Phone (optional)
            </span>
            <input
              type="tel"
              maxLength={24}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 90000 55555"
              className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-mono text-sm focus:border-light-primary outline-none"
            />
          </label>
        </div>

        <footer className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 rounded bg-light-surface-container-low text-light-on-surface font-label text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !shopName.trim()}
            className="min-h-11 px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 disabled:opacity-60"
          >
            {saving ? 'Registering...' : 'Register shop'}
          </button>
        </footer>
      </form>
    </div>
  );
}
