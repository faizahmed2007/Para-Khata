import { ReactNode, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { AppRoute } from '../types/khata';
import { RegisterShopModal } from './RegisterShopModal';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  title: string;
  subtitle: string;
  contextualBack?: {
    label: string;
    onBack: () => void;
  };
  children: ReactNode;
}

export function AppShell({
  route,
  onNavigate,
  title,
  subtitle,
  contextualBack,
  children,
}: AppShellProps) {
  const {
    user,
    shops,
    activeShop,
    activeShopKey,
    switchShop,
    authError,
    syncError,
    clearSyncError,
    signInWithGoogle,
    signOutGoogle,
  } = useKhata();

  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const [registerShopOpen, setRegisterShopOpen] = useState(false);

  const activeTab =
    route.name === 'today'
      ? 'today'
      : route.name === 'new-message' || route.name === 'draft-order'
        ? 'new-message'
        : route.name === 'reports'
          ? 'reports'
          : route.name === 'settings'
            ? 'settings'
            : 'customers';

  return (
    <div className="min-h-screen w-full bg-light-surface text-light-on-surface font-body">
      <div className="min-h-screen max-w-md md:max-w-5xl mx-auto flex flex-col bg-light-surface pb-24 md:pb-12">
        {contextualBack ? (
          <header className="bg-light-primary text-light-on-primary px-4 md:px-6 py-3 flex items-center justify-between gap-4 border-b border-light-on-primary-container sticky top-0 z-20">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={contextualBack.onBack}
                aria-label={contextualBack.label}
                className="inline-flex items-center justify-center w-12 h-12 rounded text-light-on-primary hover:bg-light-on-primary-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  arrow_back
                </span>
              </button>
              <div className="min-w-0">
                <h1 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-primary truncate">
                  {title}
                </h1>
                <p className="font-mono text-xs text-light-primary-container truncate">
                  {subtitle}
                </p>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-2 shrink-0 print:hidden" aria-label="Desktop navigation">
              <button
                type="button"
                onClick={() => onNavigate({ name: 'today' })}
                className="px-3 py-2 rounded text-sm font-label font-semibold text-light-primary-container hover:bg-light-on-primary-container whitespace-nowrap transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'new-message' })}
                className="px-3 py-2 rounded text-sm font-label font-semibold text-light-primary-container hover:bg-light-on-primary-container whitespace-nowrap transition-colors"
              >
                New Message
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'customers' })}
                className="px-3 py-2 rounded text-sm font-label font-semibold text-light-primary-container hover:bg-light-on-primary-container whitespace-nowrap transition-colors"
              >
                Customers
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'reports' })}
                className="px-3 py-2 rounded text-sm font-label font-semibold text-light-primary-container hover:bg-light-on-primary-container whitespace-nowrap transition-colors"
              >
                Reports
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'settings' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Settings
              </button>
            </nav>
          </header>
        ) : (
          <header className="bg-light-primary text-light-on-primary px-4 md:px-6 py-4 flex items-center justify-between gap-2 border-b border-light-on-primary-container sticky top-0 z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-2xl shrink-0" aria-hidden="true">
                menu_book
              </span>
              <div className="min-w-0">
                <h1 className="font-headline text-xl md:text-2xl leading-[28px] font-bold tracking-[-0.25px] text-light-on-primary truncate">
                  {title}
                </h1>
                <p className="font-mono text-xs text-light-primary-container truncate">
                  {subtitle}
                </p>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1 print:hidden" aria-label="Desktop navigation">
              <button
                type="button"
                onClick={() => onNavigate({ name: 'today' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'today'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'new-message' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'new-message'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                New Message
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'customers' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'customers'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Customers
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'reports' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'reports'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Reports
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'settings' })}
                className={`px-3 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Settings
              </button>
            </nav>

            <div className="relative flex items-center gap-1.5 shrink-0 print:hidden">
              <button
                type="button"
                onClick={() => setShopMenuOpen((v) => !v)}
                aria-expanded={shopMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1 min-h-9 px-2.5 py-1 rounded-full bg-light-on-primary-container text-light-primary-container hover:bg-light-on-primary/20 font-label text-xs font-semibold max-w-[140px] sm:max-w-[190px] transition-colors"
              >
                <span className="material-symbols-outlined text-sm shrink-0" aria-hidden="true">
                  storefront
                </span>
                <span className="truncate">{activeShop.shopName}</span>
                <span className="material-symbols-outlined text-sm shrink-0" aria-hidden="true">
                  expand_more
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate({ name: 'settings' })}
                title="Shop settings & Danger zone"
                aria-label="Settings"
                className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-on-primary/15 text-light-on-primary hover:bg-light-on-primary/25 transition-colors"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  settings
                </span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={signOutGoogle}
                  title={`Signed in as ${user.email || 'Owner'} — click to sign out`}
                  aria-label="Sign out"
                  className="inline-flex items-center justify-center gap-1 min-h-9 px-2.5 py-1 rounded-full bg-light-on-primary/15 text-light-on-primary hover:bg-light-on-primary/25 font-label text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    logout
                  </span>
                  <span className="hidden lg:inline">Sign out</span>
                </button>
              )}

              {/* Shop Switcher & Settings Dropdown */}
              {shopMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShopMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-40 w-64 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-xl py-2 flex flex-col"
                  >
                    <div className="px-3 py-1.5 border-b border-light-surface-container">
                      <span className="font-label text-[11px] font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        Your shops ({shops.length})
                      </span>
                    </div>

                    <div className="max-h-56 overflow-y-auto py-1">
                      {shops.map((shop) => {
                        const isActive = shop.shopKey === activeShopKey;
                        return (
                          <button
                            key={shop.shopKey}
                            type="button"
                            role="menuitem"
                            onClick={async () => {
                              await switchShop(shop.shopKey);
                              setShopMenuOpen(false);
                              onNavigate({ name: 'today' });
                            }}
                            className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-light-surface-container-low transition-colors ${
                              isActive ? 'bg-light-primary-container/60' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-title text-sm font-semibold text-light-on-surface truncate">
                                {shop.shopName}
                              </p>
                              {shop.locality && (
                                <p className="font-body text-xs text-light-on-surface-variant truncate">
                                  {shop.locality}
                                </p>
                              )}
                            </div>
                            {isActive && (
                              <span
                                className="material-symbols-outlined text-base text-light-primary shrink-0"
                                aria-hidden="true"
                              >
                                check
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="border-t border-light-surface-container pt-1.5 px-2 flex flex-col gap-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShopMenuOpen(false);
                          setRegisterShopOpen(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-light-primary hover:bg-light-primary-container font-label text-sm font-semibold transition-colors"
                      >
                        <span className="material-symbols-outlined text-base" aria-hidden="true">
                          add_business
                        </span>
                        <span>Register a new shop</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShopMenuOpen(false);
                          onNavigate({ name: 'settings' });
                        }}
                        className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-xs font-semibold transition-colors"
                      >
                        <span className="material-symbols-outlined text-base" aria-hidden="true">
                          settings
                        </span>
                        <span>Settings &amp; Danger Zone</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </header>
        )}

        {/* Test data only banner for demo shops */}
        {activeShop.isDemo && (
          <div
            role="status"
            className="mx-4 md:mx-6 mt-3 px-4 py-2 rounded-xl bg-due-container border border-due/40 text-on-due-container flex items-center justify-between gap-3 text-xs sm:text-sm print:hidden"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-due shrink-0" aria-hidden="true">
                science
              </span>
              <span className="font-semibold">Test data only</span>
              <span className="hidden sm:inline text-on-due-container/85">
                — Demo shop with sample customers &amp; rates. Use Settings to delete and start fresh.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'settings' })}
              className="font-label text-xs font-semibold underline shrink-0"
            >
              Settings
            </button>
          </div>
        )}

        {authError && (
          <div className="mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded bg-light-error-container border border-light-error text-light-on-error-container flex items-center justify-between gap-3 text-sm">
            <span>{authError}</span>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="font-label font-semibold underline shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {syncError && (
          <div className="mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded bg-light-error-container border border-light-error text-light-on-error-container flex items-center justify-between gap-3 text-sm">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={clearSyncError}
              className="font-label font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 px-4 md:px-6 pt-4 flex flex-col gap-7">{children}</main>

        {/* Bottom Navigation (Mobile Stitch Shell — 4 tabs) */}
        <nav
          aria-label="Main navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 max-w-md mx-auto bg-light-surface-container-lowest border-t border-light-outline-variant grid grid-cols-4 print:hidden"
        >
          <button
            type="button"
            onClick={() => onNavigate({ name: 'today' })}
            aria-current={activeTab === 'today' ? 'page' : undefined}
            className={`min-h-16 py-2 flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'today'
                ? 'text-light-primary border-t-2 border-light-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                activeTab === 'today' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              today
            </span>
            <span className="font-label text-[11px] font-semibold">Today</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'new-message' })}
            aria-current={activeTab === 'new-message' ? 'page' : undefined}
            className={`min-h-16 py-2 flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'new-message'
                ? 'text-light-primary border-t-2 border-light-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                activeTab === 'new-message' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              add_comment
            </span>
            <span className="font-label text-[11px] font-semibold">Message</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'customers' })}
            aria-current={activeTab === 'customers' ? 'page' : undefined}
            className={`min-h-16 py-2 flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'customers'
                ? 'text-light-primary border-t-2 border-light-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                activeTab === 'customers' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              group
            </span>
            <span className="font-label text-[11px] font-semibold">Customers</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ name: 'reports' })}
            aria-current={activeTab === 'reports' ? 'page' : undefined}
            className={`min-h-16 py-2 flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'reports'
                ? 'text-light-primary border-t-2 border-light-primary'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                activeTab === 'reports' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              bar_chart
            </span>
            <span className="font-label text-[11px] font-semibold">Reports</span>
          </button>
        </nav>
      </div>

      {/* Register Shop Modal */}
      <RegisterShopModal
        open={registerShopOpen}
        onClose={() => setRegisterShopOpen(false)}
        onCreated={() => onNavigate({ name: 'today' })}
      />
    </div>
  );
}
