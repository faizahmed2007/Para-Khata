import { ReactNode, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { SHOP_NAME } from '../data/seedData';
import { AppRoute } from '../types/khata';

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
    cloudLoading,
    authError,
    syncError,
    clearSyncError,
    signInWithGoogle,
    signOutGoogle,
    resetDemoData,
  } = useKhata();

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const activeTab =
    route.name === 'today'
      ? 'today'
      : route.name === 'new-message' || route.name === 'draft-order'
        ? 'new-message'
        : 'customers';

  const handleConfirmReset = async () => {
    await resetDemoData();
    setResetConfirmOpen(false);
    onNavigate({ name: 'today' });
  };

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

            <nav className="hidden md:flex items-center gap-2 shrink-0" aria-label="Desktop navigation">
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
            </nav>
          </header>
        ) : (
          <header className="bg-light-primary text-light-on-primary px-4 md:px-6 py-4 flex items-center justify-between gap-3 border-b border-light-on-primary-container sticky top-0 z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-2xl shrink-0" aria-hidden="true">
                menu_book
              </span>
              <div className="min-w-0">
                <h1 className="font-headline text-2xl leading-[30px] font-bold tracking-[-0.25px] text-light-on-primary truncate">
                  {title}
                </h1>
                <p className="font-mono text-xs text-light-primary-container truncate">
                  {subtitle}
                </p>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1" aria-label="Desktop navigation">
              <button
                type="button"
                onClick={() => onNavigate({ name: 'today' })}
                className={`px-3.5 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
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
                className={`px-3.5 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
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
                className={`px-3.5 py-2 rounded text-sm font-label font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'customers'
                    ? 'bg-light-on-primary text-light-primary'
                    : 'text-light-primary-container hover:bg-light-on-primary-container'
                }`}
              >
                Customers
              </button>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-label text-xs font-semibold px-2.5 py-1 rounded-full bg-light-on-primary-container text-light-primary-container whitespace-nowrap">
                {SHOP_NAME}
              </span>
              {user && (
                <>
                  <button
                    type="button"
                    onClick={() => setResetConfirmOpen(true)}
                    disabled={cloudLoading}
                    title="Reset demo data for Maa Tara Stores"
                    className="hidden sm:inline-flex items-center gap-1 min-h-9 px-2.5 py-1 rounded-full bg-light-on-primary/15 text-light-on-primary hover:bg-light-on-primary/25 font-label text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">
                      restart_alt
                    </span>
                    <span>Reset demo data</span>
                  </button>
                  <button
                    type="button"
                    onClick={signOutGoogle}
                    title={`Signed in as ${user.email || 'Owner'} — click to sign out`}
                    className="inline-flex items-center gap-1 min-h-9 px-2.5 py-1 rounded-full bg-light-on-primary/15 text-light-on-primary hover:bg-light-on-primary/25 font-label text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">
                      logout
                    </span>
                    <span className="hidden lg:inline">Sign out</span>
                  </button>
                </>
              )}
            </div>
          </header>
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

        {/* Bottom Navigation (Mobile Stitch Shell) */}
        <nav
          aria-label="Main navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 max-w-md mx-auto bg-light-surface-container-lowest border-t border-light-outline-variant grid grid-cols-3"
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
            <span className="font-label text-xs font-semibold">Today</span>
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
            <span className="font-label text-xs font-semibold">New Message</span>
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
            <span className="font-label text-xs font-semibold">Customers</span>
          </button>
        </nav>
      </div>

      {/* Reset Demo Data Confirmation Dialog */}
      {resetConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="reset-demo-title"
        >
          <div
            className="absolute inset-0"
            onClick={() => setResetConfirmOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-sm rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-light-on-surface shadow-xl">
            <h2 id="reset-demo-title" className="font-title text-[18px] font-semibold mb-2">
              Reset Maa Tara Stores demo data?
            </h2>
            <p className="font-body text-sm text-light-on-surface-variant mb-6">
              This will restore Rina Das and Sourav Sen with ₹0 settled balances and clear saved customer memories for this test shop.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="min-h-11 px-4 rounded bg-light-surface-container-low text-light-on-surface font-label text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={cloudLoading}
                onClick={handleConfirmReset}
                className="min-h-11 px-4 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {cloudLoading ? 'Resetting...' : 'Reset demo data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
