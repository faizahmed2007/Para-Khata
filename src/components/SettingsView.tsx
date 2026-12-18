import { FormEvent, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { langDisplayName } from '../data/seedData';
import { AppRoute, OrderUnit } from '../types/khata';
import { AppShell } from './AppShell';

interface SettingsViewProps {
  onNavigate: (route: AppRoute) => void;
}

const PRICE_UNITS: OrderUnit[] = ['kg', 'L', 'g', '500 g', 'pkt', 'pc'];

export function SettingsView({ onNavigate }: SettingsViewProps) {
  const {
    activeShop,
    priceList,
    addPriceListItem,
    removePriceListItem,
    resetAndStartFresh,
    resettingShop,
    resetError,
    clearResetError,
  } = useKhata();

  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState<OrderUnit>('kg');
  const [itemRate, setItemRate] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [addingPrice, setAddingPrice] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [typedShopName, setTypedShopName] = useState('');

  const handleAddPrice = async (e: FormEvent) => {
    e.preventDefault();
    setPriceError(null);
    const cleanName = itemName.trim();
    const numericRate = Number(itemRate);
    if (!cleanName) {
      setPriceError('Item name is required.');
      return;
    }
    if (!Number.isFinite(numericRate) || numericRate < 0 || itemRate.trim() === '') {
      setPriceError('Enter a valid rate in ₹.');
      return;
    }
    setAddingPrice(true);
    try {
      await addPriceListItem({ name: cleanName, unit: itemUnit, rate: numericRate });
      setItemName('');
      setItemUnit('kg');
      setItemRate('');
    } catch (err) {
      setPriceError(err instanceof Error ? err.message : 'Failed to add item.');
    } finally {
      setAddingPrice(false);
    }
  };

  const openDeleteDialog = () => {
    clearResetError();
    setTypedShopName('');
    setDeleteDialogOpen(true);
  };

  const closeDeleteDialog = () => {
    if (resettingShop) return;
    setDeleteDialogOpen(false);
  };

  const shopNameMatches = typedShopName.trim() === activeShop.shopName;

  const executeReset = async () => {
    if (!shopNameMatches || resettingShop) return;
    try {
      await resetAndStartFresh(typedShopName.trim());
      setDeleteDialogOpen(false);
      onNavigate({ name: 'today' });
    } catch {
      // resetError is set in KhataContext with requestId & Retry stays visible in dialog
    }
  };

  return (
    <AppShell
      route={{ name: 'settings' }}
      onNavigate={onNavigate}
      title="Settings"
      subtitle={activeShop.shopName}
      contextualBack={{
        label: 'Back to Today',
        onBack: () => onNavigate({ name: 'today' }),
      }}
    >
      <div className="max-w-2xl w-full mx-auto flex flex-col gap-6">
        {/* Shop Profile Card */}
        <section
          aria-label="Shop details"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-title text-lg font-semibold text-light-on-surface">
                {activeShop.shopName}
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant">
                {activeShop.locality || 'No area set'}
                {activeShop.ownerName ? ` · Owner: ${activeShop.ownerName}` : ''}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-light-surface-container font-label text-xs font-semibold text-light-on-surface-variant">
              {activeShop.shopType || 'Kirana'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-light-surface-container text-sm">
            <div>
              <span className="font-label text-xs text-light-on-surface-variant block">
                Preferred reminder language
              </span>
              <span className="font-semibold text-light-on-surface">
                {langDisplayName(activeShop.preferredLanguage)}
              </span>
            </div>
            <div>
              <span className="font-label text-xs text-light-on-surface-variant block">
                Shop phone
              </span>
              <span className="font-mono text-light-on-surface">
                {activeShop.phone || 'Not provided'}
              </span>
            </div>
          </div>
        </section>

        {/* Shop Price List Card */}
        {activeShop.shopKey !== 'default' && (
          <section
            aria-label="Shop price list"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-5 flex flex-col gap-4"
          >
            <div>
              <h2 className="font-title text-lg font-semibold text-light-on-surface">
                Price list ({priceList.length})
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant">
                Rates added here are applied automatically when drafting orders.
              </p>
            </div>

            {priceError && (
              <div className="px-3 py-2 rounded bg-light-error-container border border-light-error text-light-on-error-container text-sm">
                {priceError}
              </div>
            )}

            <form onSubmit={handleAddPrice} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <label className="sm:col-span-5 flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Item name
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Atta"
                  className="min-h-11 px-3 py-2 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-primary"
                />
              </label>

              <label className="sm:col-span-3 flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Unit
                </span>
                <select
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value as OrderUnit)}
                  className="min-h-11 px-2.5 py-2 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-primary"
                >
                  {PRICE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Rate (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  placeholder="45"
                  className="min-h-11 px-2.5 py-2 rounded bg-light-surface border border-light-outline font-mono text-sm outline-none focus:border-light-primary"
                />
              </label>

              <button
                type="submit"
                disabled={addingPrice}
                className="sm:col-span-2 min-h-11 px-3 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60"
              >
                {addingPrice ? 'Adding...' : 'Add'}
              </button>
            </form>

            {priceList.length === 0 ? (
              <p className="font-body text-sm text-light-on-surface-variant bg-light-surface-container-low rounded-xl p-4 text-center">
                No items on your price list yet.
              </p>
            ) : (
              <ul className="divide-y divide-light-surface-container border border-light-outline-variant rounded-xl overflow-hidden">
                {priceList.map((item) => (
                  <li
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="font-title font-semibold text-light-on-surface">
                      {item.name}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-light-primary">
                        ₹{item.rate}/{item.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => removePriceListItem(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="text-light-outline hover:text-light-error transition-colors"
                      >
                        <span className="material-symbols-outlined text-lg" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Danger Zone: Reset and start fresh */}
        <section
          aria-label="Danger zone"
          className="bg-light-error-container/40 border border-light-error rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2 text-light-error">
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              warning
            </span>
            <h2 className="font-title text-lg font-semibold">Danger zone</h2>
          </div>

          <p className="font-body text-sm text-light-on-surface">
            Reset <strong>{activeShop.shopName}</strong> and start fresh. This permanently erases your shop ledger and everything remembered about your customers.
          </p>

          <div>
            <button
              type="button"
              onClick={openDeleteDialog}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded bg-light-error text-light-on-error font-label text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                delete_forever
              </span>
              <span>Delete all data</span>
            </button>
          </div>
        </section>
      </div>

      {/* Confirmation Dialog for Delete all data */}
      {deleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-all-title"
        >
          <div
            className="absolute inset-0"
            onClick={closeDeleteDialog}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-error p-6 text-light-on-surface shadow-xl flex flex-col gap-4">
            <header className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-2xl text-light-error shrink-0 mt-0.5" aria-hidden="true">
                delete_forever
              </span>
              <div>
                <h3 id="delete-all-title" className="font-title text-lg font-semibold text-light-on-surface">
                  Delete all data for {activeShop.shopName}?
                </h3>
                <p className="font-body text-sm font-semibold text-light-error mt-0.5">
                  This cannot be undone.
                </p>
              </div>
            </header>

            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-3.5 text-sm text-light-on-surface flex flex-col gap-1.5">
              <p className="font-label text-xs font-semibold uppercase tracking-wide text-light-on-surface-variant">
                Everything listed below will be permanently deleted:
              </p>
              <ul className="list-disc pl-5 font-body text-sm space-y-1">
                <li>All customers</li>
                <li>All orders</li>
                <li>All payments</li>
                <li>All promises</li>
                <li>Your price list</li>
                <li>All reminders</li>
                <li>Everything remembered about your customers</li>
                <li>The shop profile ({activeShop.shopName})</li>
              </ul>
            </div>

            {resetError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-light-error-container border border-light-error text-light-on-error-container text-sm flex flex-col gap-2"
              >
                <p>{resetError.message}</p>
                {resetError.requestId && (
                  <p className="font-mono text-xs">
                    Reference ID: {resetError.requestId}
                  </p>
                )}
              </div>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                Type <strong className="font-mono">{activeShop.shopName}</strong> to enable deletion:
              </span>
              <input
                type="text"
                value={typedShopName}
                disabled={resettingShop}
                onChange={(e) => setTypedShopName(e.target.value)}
                placeholder={activeShop.shopName}
                className="min-h-11 px-3 py-2 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-error"
              />
            </label>

            {resettingShop && (
              <div className="flex items-center gap-2 text-sm text-light-on-surface-variant">
                <span className="material-symbols-outlined text-lg animate-spin text-light-error" aria-hidden="true">
                  progress_activity
                </span>
                <span>Forgetting shop memory space and deleting ledger documents...</span>
              </div>
            )}

            <footer className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resettingShop}
                onClick={closeDeleteDialog}
                className="min-h-11 px-4 rounded bg-light-surface-container-low text-light-on-surface font-label text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!shopNameMatches || resettingShop}
                onClick={executeReset}
                className="min-h-11 px-4 rounded bg-light-error text-light-on-error font-label text-sm font-semibold hover:opacity-90 disabled:opacity-40"
              >
                {resettingShop
                  ? 'Deleting everything...'
                  : resetError
                    ? 'Retry delete everything'
                    : 'Delete everything'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </AppShell>
  );
}
