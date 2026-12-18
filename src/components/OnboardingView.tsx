import { FormEvent, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { OrderUnit, ReminderLang, ShopType } from '../types/khata';

interface OnboardingViewProps {
  onComplete: () => void;
}

const SHOP_TYPES: ShopType[] = ['Kirana', 'Wholesaler', 'Home kitchen', 'Other'];
const PRICE_UNITS: OrderUnit[] = ['kg', 'L', 'g', '500 g', 'pkt', 'pc'];

export function OnboardingView({ onComplete }: OnboardingViewProps) {
  const {
    user,
    shops,
    activeShop,
    onboardingStep,
    finishOnboarding,
    resetSuccessMessage,
    clearResetSuccessMessage,
    registerFreshShop,
    loadDemoShop,
    priceList,
    addPriceListItem,
    removePriceListItem,
    switchShop,
    signOutGoogle,
  } = useKhata();

  // Step 1: Register a fresh shop form
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState(user?.displayName || '');
  const [locality, setLocality] = useState('');
  const [phone, setPhone] = useState('');
  const [shopType, setShopType] = useState<ShopType>('Kirana');
  const [preferredLanguage, setPreferredLanguage] = useState<ReminderLang>('en');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  // Step 2: Add your price list (starts empty)
  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState<OrderUnit>('kg');
  const [itemRate, setItemRate] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [addingPrice, setAddingPrice] = useState(false);

  const validateShopForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!shopName.trim()) {
      errors.shopName = 'Please enter your shop name.';
    } else if (shopName.trim().length > 80) {
      errors.shopName = 'Shop name must be 80 characters or less.';
    }

    if (!ownerName.trim()) {
      errors.ownerName = 'Please enter the owner name.';
    } else if (ownerName.trim().length > 80) {
      errors.ownerName = 'Owner name must be 80 characters or less.';
    }

    if (!locality.trim()) {
      errors.locality = 'Please enter your area or neighbourhood.';
    } else if (locality.trim().length > 80) {
      errors.locality = 'Area must be 80 characters or less.';
    }

    if (phone.trim() && !/^[0-9+\-\s()]{6,24}$/.test(phone.trim())) {
      errors.phone = 'Enter a valid phone number or leave it blank.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validateShopForm()) return;

    setSubmitting(true);
    try {
      clearResetSuccessMessage();
      await registerFreshShop({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        locality: locality.trim(),
        phone: phone.trim(),
        shopType,
        preferredLanguage,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to register your shop.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadDemo = async () => {
    setSubmitError(null);
    setLoadingDemo(true);
    try {
      await loadDemoShop();
      onComplete();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to load demo shop.');
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleAddPriceItem = async (e: FormEvent) => {
    e.preventDefault();
    setPriceError(null);
    const cleanName = itemName.trim();
    const numericRate = Number(itemRate);
    if (!cleanName) {
      setPriceError('Enter an item name.');
      return;
    }
    if (!Number.isFinite(numericRate) || numericRate < 0 || itemRate.trim() === '') {
      setPriceError('Enter a valid rate in ₹.');
      return;
    }

    setAddingPrice(true);
    try {
      await addPriceListItem({
        name: cleanName,
        unit: itemUnit,
        rate: numericRate,
      });
      setItemName('');
      setItemUnit('kg');
      setItemRate('');
    } catch (err) {
      setPriceError(err instanceof Error ? err.message : 'Could not add item.');
    } finally {
      setAddingPrice(false);
    }
  };

  const handleFinishStep2 = () => {
    finishOnboarding();
    onComplete();
  };

  return (
    <div className="min-h-screen w-full bg-light-surface flex flex-col items-center justify-center p-4 py-8 font-body">
      <div className="w-full max-w-xl bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl overflow-hidden shadow-sm">
        {/* Top Bar */}
        <header className="bg-light-primary text-light-on-primary px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="material-symbols-outlined text-2xl shrink-0" aria-hidden="true">
              storefront
            </span>
            <div className="min-w-0">
              <h1 className="font-headline text-xl font-bold truncate">Para Khata</h1>
              <p className="font-mono text-xs text-light-primary-container truncate">
                {user?.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOutGoogle}
            className="px-3 py-1.5 rounded-full bg-light-on-primary/15 hover:bg-light-on-primary/25 text-xs font-label font-semibold shrink-0 transition-colors"
          >
            Sign out
          </button>
        </header>

        <div className="p-6 flex flex-col gap-5">
          {/* Success message after Danger Zone reset */}
          {resetSuccessMessage && (
            <div
              role="status"
              className="px-4 py-3 rounded-xl bg-paid-container border border-paid/40 text-on-paid-container flex items-start justify-between gap-3 text-sm"
            >
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-lg text-paid shrink-0" aria-hidden="true">
                  check_circle
                </span>
                <span>{resetSuccessMessage}</span>
              </div>
              <button
                type="button"
                onClick={clearResetSuccessMessage}
                aria-label="Dismiss message"
                className="text-on-paid-container/70 hover:text-on-paid-container"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
          )}

          {/* Step Indicator */}
          <div className="flex items-center gap-2 text-xs font-label font-semibold">
            <span
              className={`px-2.5 py-1 rounded-full ${
                onboardingStep === 'shop'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-paid-container text-on-paid-container'
              }`}
            >
              1. Register your shop
            </span>
            <span className="text-light-outline" aria-hidden="true">
              →
            </span>
            <span
              className={`px-2.5 py-1 rounded-full ${
                onboardingStep === 'price-list'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              2. Add your price list
            </span>
          </div>

          {onboardingStep === 'shop' ? (
            <>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-xl font-semibold text-light-on-surface">
                  Register your shop
                </h2>
                <p className="font-body text-sm text-light-on-surface-variant">
                  Start with a clean digital khata and private shop memory space.
                </p>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-light-error-container border border-light-error text-light-on-error-container text-sm"
                >
                  {submitError}
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} noValidate className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      Shop name *
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={shopName}
                      onChange={(e) => {
                        setShopName(e.target.value);
                        if (fieldErrors.shopName) {
                          setFieldErrors((prev) => ({ ...prev, shopName: '' }));
                        }
                      }}
                      placeholder="e.g. Ghosh Provision Store"
                      aria-invalid={Boolean(fieldErrors.shopName)}
                      className={`min-h-11 w-full px-3 py-2 rounded bg-light-surface border text-light-on-surface text-sm outline-none focus:ring-2 ${
                        fieldErrors.shopName
                          ? 'border-light-error focus:ring-light-error'
                          : 'border-light-outline focus:border-light-primary focus:ring-light-primary/30'
                      }`}
                    />
                    {fieldErrors.shopName && (
                      <span className="text-xs text-light-error font-medium">
                        {fieldErrors.shopName}
                      </span>
                    )}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      Owner name *
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={ownerName}
                      onChange={(e) => {
                        setOwnerName(e.target.value);
                        if (fieldErrors.ownerName) {
                          setFieldErrors((prev) => ({ ...prev, ownerName: '' }));
                        }
                      }}
                      placeholder="e.g. Subhashis Ghosh"
                      aria-invalid={Boolean(fieldErrors.ownerName)}
                      className={`min-h-11 w-full px-3 py-2 rounded bg-light-surface border text-light-on-surface text-sm outline-none focus:ring-2 ${
                        fieldErrors.ownerName
                          ? 'border-light-error focus:ring-light-error'
                          : 'border-light-outline focus:border-light-primary focus:ring-light-primary/30'
                      }`}
                    />
                    {fieldErrors.ownerName && (
                      <span className="text-xs text-light-error font-medium">
                        {fieldErrors.ownerName}
                      </span>
                    )}
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      Area or neighbourhood *
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={locality}
                      onChange={(e) => {
                        setLocality(e.target.value);
                        if (fieldErrors.locality) {
                          setFieldErrors((prev) => ({ ...prev, locality: '' }));
                        }
                      }}
                      placeholder="e.g. Salt Lake Sector II"
                      aria-invalid={Boolean(fieldErrors.locality)}
                      className={`min-h-11 w-full px-3 py-2 rounded bg-light-surface border text-light-on-surface text-sm outline-none focus:ring-2 ${
                        fieldErrors.locality
                          ? 'border-light-error focus:ring-light-error'
                          : 'border-light-outline focus:border-light-primary focus:ring-light-primary/30'
                      }`}
                    />
                    {fieldErrors.locality && (
                      <span className="text-xs text-light-error font-medium">
                        {fieldErrors.locality}
                      </span>
                    )}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      Phone (optional)
                    </span>
                    <input
                      type="tel"
                      maxLength={24}
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (fieldErrors.phone) {
                          setFieldErrors((prev) => ({ ...prev, phone: '' }));
                        }
                      }}
                      placeholder="+91 90000 00000"
                      aria-invalid={Boolean(fieldErrors.phone)}
                      className={`min-h-11 w-full px-3 py-2 rounded bg-light-surface border text-light-on-surface font-mono text-sm outline-none focus:ring-2 ${
                        fieldErrors.phone
                          ? 'border-light-error focus:ring-light-error'
                          : 'border-light-outline focus:border-light-primary focus:ring-light-primary/30'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <span className="text-xs text-light-error font-medium">
                        {fieldErrors.phone}
                      </span>
                    )}
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      Shop type
                    </span>
                    <select
                      value={shopType}
                      onChange={(e) => setShopType(e.target.value as ShopType)}
                      className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface text-sm outline-none focus:border-light-primary"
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
                      Preferred reminder language
                    </span>
                    <select
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as ReminderLang)}
                      className="min-h-11 w-full px-3 py-2 rounded bg-light-surface border border-light-outline text-light-on-surface text-sm outline-none focus:border-light-primary"
                    >
                      <option value="en">English</option>
                      <option value="bn">Bengali (বাংলা)</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                    </select>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting || loadingDemo}
                  className="inline-flex items-center justify-center gap-2 min-h-12 w-full px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors"
                >
                  <span className="material-symbols-outlined text-xl" aria-hidden="true">
                    add_business
                  </span>
                  <span>{submitting ? 'Creating shop & memory space...' : 'Create fresh shop'}</span>
                </button>
              </form>

              {/* Existing other shops if the user had additional shops after deleting one */}
              {shops.length > 0 && (
                <div className="border-t border-light-surface-container pt-4 flex flex-col gap-2">
                  <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                    Or open an existing shop
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {shops.map((s) => (
                      <button
                        key={s.shopKey}
                        type="button"
                        onClick={async () => {
                          await switchShop(s.shopKey);
                          onComplete();
                        }}
                        className="px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-sm font-label font-semibold text-light-on-surface"
                      >
                        {s.shopName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Separate Demo Shop Option (Onboarding Only) */}
              <div className="border-t border-light-surface-container pt-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-label text-xs font-semibold text-light-on-surface">
                      Just want to try Para Khata first?
                    </p>
                    <p className="font-body text-xs text-light-on-surface-variant">
                      Loads &ldquo;Maa Tara Stores (demo)&rdquo; with fake customers and sample rates in an isolated demo space.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting || loadingDemo}
                  onClick={handleLoadDemo}
                  className="inline-flex items-center justify-center gap-2 min-h-11 w-full px-4 py-2 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-sm font-semibold hover:bg-light-surface-container disabled:opacity-60 transition-colors"
                >
                  <span className="material-symbols-outlined text-lg text-light-primary" aria-hidden="true">
                    science
                  </span>
                  <span>{loadingDemo ? 'Loading demo shop...' : 'Load demo shop'}</span>
                </button>
              </div>
            </>
          ) : (
            /* Step 2: Add your price list (starts empty) */
            <>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-xl font-semibold text-light-on-surface">
                  Add your price list
                </h2>
                <p className="font-body text-sm text-light-on-surface-variant">
                  Add items for <strong>{activeShop.shopName}</strong> so orders are priced automatically, or skip for now and add them later in Settings.
                </p>
              </div>

              {priceError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-light-error-container border border-light-error text-light-on-error-container text-sm"
                >
                  {priceError}
                </div>
              )}

              <form onSubmit={handleAddPriceItem} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <label className="sm:col-span-5 flex flex-col gap-1">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    Item name
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Miniket rice"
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
                    placeholder="70"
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
                <div className="rounded-xl bg-light-surface-container-low border border-dashed border-light-outline-variant p-4 text-center text-sm text-light-on-surface-variant">
                  Your price list is empty. Add items above or click &ldquo;Skip for now&rdquo;.
                </div>
              ) : (
                <ul className="divide-y divide-light-surface-container border border-light-outline-variant rounded-xl overflow-hidden">
                  {priceList.map((item) => (
                    <li
                      key={item.id}
                      className="px-3.5 py-2.5 bg-light-surface-container-lowest flex items-center justify-between gap-3 text-sm"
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

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleFinishStep2}
                  className="min-h-11 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-label text-sm font-semibold hover:bg-light-surface-container"
                >
                  Skip for now
                </button>
                <button
                  type="button"
                  onClick={handleFinishStep2}
                  className="min-h-11 px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container"
                >
                  {priceList.length > 0 ? 'Save & open Today' : 'Continue to Today'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
