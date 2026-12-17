import { useState } from 'react';
import { CustomerDetailView } from './components/CustomerDetailView';
import { CustomersView } from './components/CustomersView';
import { DraftOrderView } from './components/DraftOrderView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewMessageView } from './components/NewMessageView';
import { RegisterShopModal } from './components/RegisterShopModal';
import { ReminderSheet } from './components/ReminderSheet';
import { ReportsView } from './components/ReportsView';
import { TodayView } from './components/TodayView';
import { KhataProvider, useKhata } from './context/KhataContext';
import { MAA_TARA_PRICE_LIST, SHOP_NAME } from './data/seedData';
import { AppRoute, Customer } from './types/khata';

function SignInScreen() {
  const { signInWithGoogle, authError } = useKhata();

  return (
    <div className="min-h-screen w-full bg-light-surface flex flex-col items-center justify-center p-4 font-body">
      <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl overflow-hidden shadow-sm">
        <div className="bg-light-primary text-light-on-primary px-6 py-5 flex items-center gap-3">
          <span className="material-symbols-outlined text-3xl" aria-hidden="true">
            menu_book
          </span>
          <div>
            <h1 className="font-headline text-2xl font-bold tracking-[-0.25px]">
              Para Khata
            </h1>
            <p className="font-mono text-xs text-light-primary-container">
              {SHOP_NAME} · Digital Khata
            </p>
          </div>
        </div>

        <div className="p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-lg font-semibold text-light-on-surface">
              Shop owner sign-in
            </h2>
            <p className="font-body text-sm text-light-on-surface-variant text-pretty">
              Sign in with Google to manage your digital khata ledger, register shops, review monthly collections, and draft customer orders.
            </p>
          </div>

          {authError && (
            <div className="px-3 py-2.5 rounded bg-light-error-container border border-light-error text-light-on-error-container text-sm">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            className="inline-flex items-center justify-center gap-2.5 min-h-13 w-full px-5 py-3 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:bg-light-on-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              login
            </span>
            <span>Sign in with Google</span>
          </button>

          <div className="pt-3 border-t border-light-surface-container flex flex-col gap-2">
            <span className="font-label text-xs font-semibold text-light-on-surface-variant">
              {SHOP_NAME} standard rate card
            </span>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-body text-light-on-surface-variant">
              {MAA_TARA_PRICE_LIST.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded bg-light-surface-container-low"
                >
                  <span>{item.canonicalName}</span>
                  <span className="font-mono font-semibold text-light-on-surface">
                    ₹{item.rate}/{item.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SetupWorkspaceScreen() {
  const { user, cloudLoading, resetDemoData, signOutGoogle } = useKhata();
  const [registerOpen, setRegisterOpen] = useState(false);

  return (
    <div className="min-h-screen w-full bg-light-surface flex flex-col items-center justify-center p-4 font-body">
      <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl overflow-hidden shadow-sm">
        <div className="bg-light-primary text-light-on-primary px-6 py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">
              storefront
            </span>
            <div>
              <h1 className="font-headline text-xl font-bold">Para Khata</h1>
              <p className="font-mono text-xs text-light-primary-container">
                {user?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOutGoogle}
            className="px-3 py-1.5 rounded-full bg-light-on-primary/15 text-xs font-label font-semibold"
          >
            Sign out
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-lg font-semibold text-light-on-surface">
              Choose how to start
            </h2>
            <p className="font-body text-sm text-light-on-surface-variant text-pretty">
              Register your own retail shop or load the <strong>{SHOP_NAME}</strong> demo khata with Rina Das and Sourav Sen.
            </p>
          </div>

          <button
            type="button"
            disabled={cloudLoading}
            onClick={() => setRegisterOpen(true)}
            className="inline-flex items-center justify-center gap-2 min-h-13 w-full px-5 py-3 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              add_business
            </span>
            <span>Register a new shop</span>
          </button>

          <button
            type="button"
            disabled={cloudLoading}
            onClick={resetDemoData}
            className="inline-flex items-center justify-center gap-2 min-h-12 w-full px-5 py-2.5 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-[15px] font-semibold hover:bg-light-surface-container disabled:opacity-60 transition-colors"
          >
            <span className="material-symbols-outlined text-xl text-light-primary" aria-hidden="true">
              play_arrow
            </span>
            <span>{cloudLoading ? 'Setting up Maa Tara Stores...' : 'Load Maa Tara Stores demo'}</span>
          </button>
        </div>
      </div>

      <RegisterShopModal open={registerOpen} onClose={() => setRegisterOpen(false)} />
    </div>
  );
}

function ParaKhataApp() {
  const { user, authReady, profileSeeded, cloudLoading } = useKhata();
  const [route, setRoute] = useState<AppRoute>({ name: 'today' });
  const [reminderCustomer, setReminderCustomer] = useState<Customer | null>(null);

  if (!authReady || (user && !profileSeeded && cloudLoading)) {
    return (
      <div className="min-h-screen w-full bg-light-surface flex flex-col items-center justify-center gap-3 font-body text-light-on-surface-variant">
        <span className="material-symbols-outlined text-3xl text-light-primary animate-spin">
          progress_activity
        </span>
        <span className="font-label text-sm font-semibold">Loading Para Khata...</span>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  if (!profileSeeded) {
    return <SetupWorkspaceScreen />;
  }

  return (
    <>
      {route.name === 'today' && (
        <TodayView
          onNavigate={setRoute}
          onRemind={(customer) => setReminderCustomer(customer)}
        />
      )}
      {route.name === 'new-message' && (
        <NewMessageView
          preselectedCustomerId={route.preselectedCustomerId}
          onNavigate={setRoute}
        />
      )}
      {route.name === 'draft-order' && <DraftOrderView onNavigate={setRoute} />}
      {route.name === 'customers' && <CustomersView onNavigate={setRoute} />}
      {route.name === 'customer-detail' && (
        <CustomerDetailView
          customerId={route.customerId}
          onNavigate={setRoute}
          onRemind={(customer) => setReminderCustomer(customer)}
        />
      )}
      {route.name === 'reports' && <ReportsView onNavigate={setRoute} />}

      <ReminderSheet
        customer={reminderCustomer}
        onClose={() => setReminderCustomer(null)}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KhataProvider>
        <ParaKhataApp />
      </KhataProvider>
    </ErrorBoundary>
  );
}
