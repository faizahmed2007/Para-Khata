import { FormEvent, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { Customer, ReminderLang } from '../types/khata';

interface AddCustomerModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (customer: Customer) => void;
}

export function AddCustomerModal({ open, onClose, onCreated }: AddCustomerModalProps) {
  const { activeShop, addCustomer } = useKhata();
  const defaultLang = activeShop.preferredLanguage || 'bn';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lane, setLane] = useState('');
  const [deliveryPreference, setDeliveryPreference] = useState('Evening 6 PM');
  const [preferredLanguage, setPreferredLanguage] = useState<ReminderLang>(defaultLang);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await addCustomer({
        name,
        phone: phone.trim() || '+91 90000 00000',
        lane: lane.trim() || activeShop.locality || 'Local',
        deliveryPreference,
        preferredLanguage,
      });
      setName('');
      setPhone('');
      setLane('');
      setDeliveryPreference('Evening 6 PM');
      setPreferredLanguage(defaultLang);
      onCreated?.(created);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-customer-title"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-sm rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-light-on-surface shadow-xl flex flex-col gap-4"
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="add-customer-title"
              className="font-title text-[18px] font-semibold text-light-on-surface"
            >
              Add new customer
            </h2>
            <p className="font-body text-sm text-light-on-surface-variant">
              Open a new {activeShop.shopName} account
            </p>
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

        <label className="flex flex-col gap-1">
          <span className="font-label text-[13px] font-semibold text-light-on-surface">
            Customer name *
          </span>
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tapas Roy"
            className="min-h-12 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-base focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-[13px] font-semibold text-light-on-surface">
            Phone number
          </span>
          <input
            type="tel"
            maxLength={24}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 90000 33333"
            className="min-h-12 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-mono text-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-[13px] font-semibold text-light-on-surface">
            Lane / Neighborhood
          </span>
          <input
            type="text"
            maxLength={80}
            value={lane}
            onChange={(e) => setLane(e.target.value)}
            placeholder="e.g. Lake Terrace"
            className="min-h-12 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-base focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Preferred language
            </span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as ReminderLang)}
              className="min-h-12 w-full px-2.5 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-sm focus:border-light-primary outline-none"
            >
              <option value="bn">বাংলা (Bengali)</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="en">English</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Delivery slot
            </span>
            <input
              type="text"
              maxLength={80}
              value={deliveryPreference}
              onChange={(e) => setDeliveryPreference(e.target.value)}
              placeholder="Evening 6 PM"
              className="min-h-12 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface font-body text-sm focus:border-light-primary outline-none"
            />
          </label>
        </div>

        <p className="font-body text-xs text-light-on-surface-variant">
          Use test names and fake phone numbers.
        </p>

        <footer className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 px-4 py-2 rounded bg-light-surface-container-low text-light-on-surface font-label text-[15px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="min-h-12 px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:opacity-90 disabled:opacity-60"
          >
            {saving ? 'Adding...' : 'Add customer'}
          </button>
        </footer>
      </form>
    </div>
  );
}
