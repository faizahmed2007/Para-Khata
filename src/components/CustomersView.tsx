import { useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { formatINR, langDisplayName } from '../data/seedData';
import { AppRoute } from '../types/khata';
import { AddCustomerModal } from './AddCustomerModal';
import { AppShell } from './AppShell';

interface CustomersViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function CustomersView({ onNavigate }: CustomersViewProps) {
  const { customers, cloudLoading, resetDemoData } = useKhata();
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const query = search.trim().toLowerCase();
  const sortedCustomers = [...customers]
    .sort((a, b) => b.balanceDue - a.balanceDue || a.name.localeCompare(b.name))
    .filter((c) => {
      if (!query) return true;
      return `${c.name} ${c.lane} ${c.phone}`.toLowerCase().includes(query);
    });

  return (
    <AppShell
      route={{ name: 'customers' }}
      onNavigate={onNavigate}
      title="Customers"
      subtitle={`${customers.length} active khatas`}
    >
      {/* Search Input & Add Action */}
      <div className="flex flex-col gap-2">
        <div className="flex items-stretch gap-2">
          <label className="relative flex-1 flex items-center">
            <span className="sr-only">Search customers</span>
            <span
              className="material-symbols-outlined absolute left-3 text-light-outline pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or lane..."
              className="min-h-12 w-full pl-11 pr-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-body text-base placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-12 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 whitespace-nowrap shrink-0 transition-opacity"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              person_add
            </span>
            <span>Add</span>
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-xs font-semibold text-light-on-surface-variant">
            Sorted by highest due first
          </span>
          <button
            type="button"
            disabled={cloudLoading}
            onClick={resetDemoData}
            className="sm:hidden inline-flex items-center gap-1 font-label text-xs font-semibold text-light-primary hover:underline disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              restart_alt
            </span>
            <span>Reset demo data</span>
          </button>
        </div>
      </div>

      {/* Customer List */}
      {sortedCustomers.length === 0 ? (
        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-3xl text-light-outline" aria-hidden="true">
            person_search
          </span>
          <p className="font-body text-sm text-light-on-surface-variant">
            {query ? `No customers matching "${search}"` : 'No customers in your khata yet.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (query) setSearch('');
                else setAddOpen(true);
              }}
              className="min-h-11 px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-primary font-label text-sm font-semibold"
            >
              {query ? 'Clear search' : '+ Add first customer'}
            </button>
            {!query && (
              <button
                type="button"
                disabled={cloudLoading}
                onClick={resetDemoData}
                className="min-h-11 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold"
              >
                Reset demo data
              </button>
            )}
          </div>
        </div>
      ) : (
        <section
          aria-label="Customer balances"
          className="grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          {sortedCustomers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              onClick={() => onNavigate({ name: 'customer-detail', customerId: customer.id })}
              className="text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex items-center justify-between gap-3 hover:bg-light-surface-container-low transition-colors duration-100"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-title text-[18px] leading-6 font-semibold text-light-on-surface truncate">
                    {customer.name}
                  </h2>
                  <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant shrink-0">
                    {langDisplayName(customer.preferredLanguage)}
                  </span>
                </div>
                <p className="font-body text-sm text-light-on-surface-variant truncate">
                  {customer.lane} · {customer.statusText}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-headline text-[20px] leading-[26px] font-semibold tabular-nums ${
                    customer.balanceDue > 0 ? 'text-due' : 'text-paid'
                  }`}
                >
                  {formatINR(customer.balanceDue)}
                </span>
                <span
                  className="material-symbols-outlined text-light-outline"
                  aria-hidden="true"
                >
                  chevron_right
                </span>
              </div>
            </button>
          ))}
        </section>
      )}

      <AddCustomerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(created) =>
          onNavigate({ name: 'customer-detail', customerId: created.id })
        }
      />
    </AppShell>
  );
}
