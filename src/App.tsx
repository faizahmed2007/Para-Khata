import { useState } from 'react';
import { CustomerDetailView } from './components/CustomerDetailView';
import { CustomersView } from './components/CustomersView';
import { DraftOrderView } from './components/DraftOrderView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewMessageView } from './components/NewMessageView';
import { OnboardingView } from './components/OnboardingView';
import { ReminderSheet } from './components/ReminderSheet';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TodayView } from './components/TodayView';
import { KhataProvider, useKhata } from './context/KhataContext';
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
              Digital Khata for Neighbourhood Retail
            </p>
          </div>
        </div>

        <div className="p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-lg font-semibold text-light-on-surface">
              Shop owner sign-in
            </h2>
            <p className="font-body text-sm text-light-on-surface-variant text-pretty">
              Sign in with Google to set up your shop ledger, manage customer balances, and draft orders from messages or voice notes.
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
        </div>
      </div>
    </div>
  );
}

function ParaKhataApp() {
  const { user, authReady, cloudLoading, needsOnboarding } = useKhata();
  const [route, setRoute] = useState<AppRoute>({ name: 'today' });
  const [reminderCustomer, setReminderCustomer] = useState<Customer | null>(null);

  if (!authReady || (user && cloudLoading && !needsOnboarding)) {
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

  if (needsOnboarding) {
    return <OnboardingView onComplete={() => setRoute({ name: 'today' })} />;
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
      {route.name === 'settings' && <SettingsView onNavigate={setRoute} />}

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
