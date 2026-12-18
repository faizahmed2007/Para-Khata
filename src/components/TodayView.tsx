import { FormEvent, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { formatINR, formatShortDateLabel, getTodayHeaderDate, getTodayIso } from '../data/seedData';
import { AppRoute, Customer, Delivery } from '../types/khata';
import { AppShell } from './AppShell';
import { BulkReminderModal } from './BulkReminderModal';

interface TodayViewProps {
  onNavigate: (route: AppRoute) => void;
  onRemind: (customer: Customer) => void;
}

export function TodayView({ onNavigate, onRemind }: TodayViewProps) {
  const { activeShop, customers, deliveries, markDelivered, updatePendingOrder } = useKhata();
  const todayIso = getTodayIso();

  const [editingDelivery, setEditingDelivery] = useState<Delivery | null>(null);
  const [editSummary, setEditSummary] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState(todayIso);
  const [editSlot, setEditSlot] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [bulkRemindOpen, setBulkRemindOpen] = useState(false);

  // Deliveries dated today or overdue
  const todayOrOverdueDeliveries = deliveries
    .filter((d) => d.deliveryDate <= todayIso)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return a.deliveryDate.localeCompare(b.deliveryDate);
    });

  const pendingDeliveriesCount = todayOrOverdueDeliveries.filter(
    (d) => d.status === 'pending',
  ).length;

  // Collections due or promised by today
  const collectionsDue = customers
    .filter((c) => c.balanceDue > 0 && (!c.promisedDate || c.promisedDate <= todayIso))
    .sort((a, b) => b.balanceDue - a.balanceDue);

  const allDueCustomers = customers
    .filter((c) => c.balanceDue > 0)
    .sort((a, b) => b.balanceDue - a.balanceDue);

  const deferredPromisedCount = customers.filter(
    (c) => c.balanceDue > 0 && c.promisedDate && c.promisedDate > todayIso,
  ).length;

  const moneyToCollect = collectionsDue.reduce((sum, c) => sum + c.balanceDue, 0);

  const openEditModal = (delivery: Delivery) => {
    setEditingDelivery(delivery);
    setEditSummary(delivery.itemsSummary);
    setEditAmount(String(delivery.amount));
    setEditDate(delivery.deliveryDate);
    setEditSlot(delivery.slotLabel || '');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDelivery || !editSummary.trim()) return;
    setSavingEdit(true);
    try {
      await updatePendingOrder(editingDelivery.id, {
        itemsSummary: editSummary,
        amount: Number(editAmount) || 0,
        deliveryDate: editDate || todayIso,
        slotLabel: editSlot,
      });
      setEditingDelivery(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <AppShell
      route={{ name: 'today' }}
      onNavigate={onNavigate}
      title="Para Khata"
      subtitle={`${activeShop.shopName} · ${getTodayHeaderDate()}`}
    >
      {/* Summary Figures */}
      <section aria-label="Today summary" className="grid grid-cols-2 gap-3 items-stretch">
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <header className="flex items-center justify-between gap-1">
            <h2 className="font-label text-[13px] font-semibold text-light-on-surface-variant">
              Deliveries today
            </h2>
            <span
              className="material-symbols-outlined text-base text-light-primary"
              aria-hidden="true"
            >
              local_shipping
            </span>
          </header>
          <p className="font-display text-[32px] leading-[38px] font-bold tracking-[-0.5px] text-light-on-surface tabular-nums">
            {pendingDeliveriesCount}
          </p>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col justify-between gap-1">
          <header className="flex items-center justify-between gap-1">
            <h2 className="font-label text-[13px] font-semibold text-light-on-surface-variant">
              Money to collect
            </h2>
            <span className="material-symbols-outlined text-base text-due" aria-hidden="true">
              currency_rupee
            </span>
          </header>
          <p className="font-display text-[32px] leading-[38px] font-bold tracking-[-0.5px] text-due tabular-nums">
            {formatINR(moneyToCollect)}
          </p>
        </article>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 items-start">
        {/* Deliveries List */}
        <section aria-label="Deliveries today" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface">
              Deliveries
            </h2>
            <span className="font-label text-xs font-semibold px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant tabular-nums">
              {pendingDeliveriesCount} pending
            </span>
          </div>

          {todayOrOverdueDeliveries.length === 0 ? (
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 text-center flex flex-col items-center gap-3">
              <span
                className="material-symbols-outlined text-3xl text-light-primary"
                aria-hidden="true"
              >
                {deliveries.length === 0 ? 'add_comment' : 'local_shipping'}
              </span>
              <p className="font-body text-sm text-light-on-surface-variant">
                {deliveries.length === 0
                  ? 'No orders yet. Paste your first customer message.'
                  : 'No deliveries scheduled for today or overdue.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ name: 'new-message' })}
                className="inline-flex items-center justify-center gap-2 min-h-12 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  add_comment
                </span>
                <span>New Message</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {todayOrOverdueDeliveries.map((delivery) => {
                const isDone = delivery.status === 'delivered';
                const isOverdue = !isDone && delivery.deliveryDate < todayIso;
                return (
                  <article
                    key={delivery.id}
                    className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-3"
                  >
                    <header className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({
                              name: 'customer-detail',
                              customerId: delivery.customerId,
                            })
                          }
                          className="text-left font-title text-[18px] leading-6 font-semibold text-light-on-surface hover:text-light-primary transition-colors"
                        >
                          {delivery.customerName}
                        </button>
                        <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                          {delivery.itemsSummary}
                        </p>
                      </div>
                      <span className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface tabular-nums shrink-0">
                        {formatINR(delivery.amount)}
                      </span>
                    </header>

                    <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-surface-container">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isOverdue && (
                          <span className="font-label text-xs font-semibold px-2 py-1 rounded bg-light-error-container text-light-on-error-container">
                            Overdue · {formatShortDateLabel(delivery.deliveryDate)}
                          </span>
                        )}
                        {delivery.prevDue > 0 ? (
                          <span className="font-label text-xs font-semibold px-2 py-1 rounded bg-due-container text-on-due-container tabular-nums">
                            {formatINR(delivery.prevDue)} prev. due
                          </span>
                        ) : delivery.slotLabel ? (
                          <span className="font-label text-xs font-semibold px-2 py-1 rounded bg-light-surface-container text-light-on-surface-variant">
                            {delivery.slotLabel}
                          </span>
                        ) : !isOverdue ? (
                          <span className="font-label text-xs font-semibold px-2 py-1 rounded bg-light-surface-container text-light-on-surface-variant">
                            Today
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {!isDone && (
                          <button
                            type="button"
                            onClick={() => openEditModal(delivery)}
                            className="inline-flex items-center justify-center gap-1 min-h-12 px-3 py-2 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-sm font-semibold hover:bg-light-surface-container transition-colors"
                          >
                            <span className="material-symbols-outlined text-base" aria-hidden="true">
                              edit
                            </span>
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isDone}
                          onClick={() => markDelivered(delivery.id)}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-12 px-4 py-2 rounded font-label text-[15px] font-semibold transition-all duration-100 ${
                            isDone
                              ? 'bg-paid-container text-on-paid-container cursor-default'
                              : 'bg-paid text-on-paid hover:opacity-90 active:scale-95'
                          }`}
                        >
                          <span className="material-symbols-outlined text-base" aria-hidden="true">
                            {isDone ? 'done_all' : 'check_circle'}
                          </span>
                          <span>Delivered</span>
                        </button>
                      </div>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Collections List */}
        <section aria-label="Collections due" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface">
                Collections
              </h2>
              <span className="font-label text-xs font-semibold px-2.5 py-1 rounded-full bg-due-container text-on-due-container tabular-nums">
                {collectionsDue.length} due
              </span>
            </div>

            {allDueCustomers.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkRemindOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  campaign
                </span>
                <span>
                  Bulk remind overdue ({collectionsDue.length || allDueCustomers.length})
                </span>
              </button>
            )}
          </div>

          {collectionsDue.length === 0 ? (
            <div className="bg-paid-container border border-paid/30 rounded-xl p-6 text-center flex flex-col items-center gap-2">
              <span
                className="material-symbols-outlined text-3xl text-paid"
                aria-hidden="true"
              >
                verified
              </span>
              <p className="font-title text-base font-semibold text-on-paid-container">
                All collections settled for today
              </p>
              {deferredPromisedCount > 0 && (
                <p className="font-body text-xs text-on-paid-container">
                  {deferredPromisedCount} customer{deferredPromisedCount > 1 ? 's have' : ' has'} promised payment on a future date.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {collectionsDue.map((customer) => (
                <article
                  key={customer.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          name: 'customer-detail',
                          customerId: customer.id,
                        })
                      }
                      className="text-left font-title text-[18px] leading-6 font-semibold text-light-on-surface hover:text-light-primary truncate transition-colors"
                    >
                      {customer.name}
                    </button>
                    <p className="font-body text-sm text-light-on-surface-variant">
                      {customer.statusText}
                    </p>
                    <span className="font-headline text-[20px] leading-[26px] font-semibold text-due tabular-nums">
                      {formatINR(customer.balanceDue)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemind(customer)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-12 px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-[15px] font-semibold hover:bg-light-primary-container transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">
                      chat
                    </span>
                    <span>Remind</span>
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Edit Order Modal (Order change -> updates ledger + calls correctMemory) */}
      {editingDelivery && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-order-title"
        >
          <div
            className="absolute inset-0"
            onClick={() => setEditingDelivery(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveEdit}
            className="relative w-full max-w-sm rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-light-on-surface shadow-xl flex flex-col gap-4"
          >
            <header className="flex items-start justify-between gap-2">
              <div>
                <h2 id="edit-order-title" className="font-title text-[18px] font-semibold">
                  Edit order
                </h2>
                <p className="font-body text-sm text-light-on-surface-variant">
                  {editingDelivery.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDelivery(null)}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-10 h-10 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <label className="flex flex-col gap-1">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                Items summary
              </span>
              <textarea
                rows={3}
                required
                maxLength={300}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                className="p-2.5 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-primary"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Order total (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="min-h-11 px-2.5 rounded bg-light-surface border border-light-outline text-sm font-mono tabular-nums outline-none focus:border-light-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Delivery date
                </span>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="min-h-11 px-2.5 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-primary"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                Delivery slot
              </span>
              <input
                type="text"
                maxLength={60}
                value={editSlot}
                onChange={(e) => setEditSlot(e.target.value)}
                placeholder="Evening 6 PM"
                className="min-h-11 px-2.5 rounded bg-light-surface border border-light-outline text-sm outline-none focus:border-light-primary"
              />
            </label>

            <footer className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingDelivery(null)}
                className="min-h-11 px-4 rounded bg-light-surface-container-low text-light-on-surface font-label text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-11 px-4 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {savingEdit ? 'Updating...' : 'Save changes'}
              </button>
            </footer>
          </form>
        </div>
      )}
      <BulkReminderModal
        open={bulkRemindOpen}
        overdueCustomers={collectionsDue}
        allDueCustomers={allDueCustomers}
        onClose={() => setBulkRemindOpen(false)}
      />
    </AppShell>
  );
}
