export type AppRoute =
  | { name: 'today' }
  | { name: 'new-message'; preselectedCustomerId?: string }
  | { name: 'draft-order' }
  | { name: 'customers' }
  | { name: 'customer-detail'; customerId: string }
  | { name: 'reports' }
  | { name: 'settings' };

export type ShopType = 'Kirana' | 'Wholesaler' | 'Home kitchen' | 'Other';

export type ReminderLang = 'en' | 'bn' | 'hi';

export interface ShopInfo {
  shopKey: string;
  ownerId: string;
  shopName: string;
  locality: string;
  ownerName: string;
  phone: string;
  shopType: ShopType;
  preferredLanguage: ReminderLang;
  isDemo?: boolean;
  isDefault?: boolean;
}

export interface PriceListItem {
  id: string;
  name: string;
  unit: OrderUnit;
  rate: number;
}

export type TimelineEntryType = 'order' | 'order_due' | 'promise' | 'payment' | 'reminder';

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  lane: string;
  balanceDue: number;
  statusText: string;
  promisedDate: string;
  preferredLanguage: ReminderLang;
  deliveryPreference: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Delivery {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  itemsSummary: string;
  amount: number;
  prevDue: number;
  deliveryDate: string;
  slotLabel: string;
  status: 'pending' | 'delivered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimelineEntry {
  id: string;
  ownerId: string;
  customerId: string;
  entryType: TimelineEntryType;
  dateLabel: string;
  title: string;
  description: string;
  amount: number;
  createdAt?: unknown;
  sortOrder?: number;
}

export type OrderUnit = 'kg' | '500 g' | 'g' | 'L' | 'pkt' | 'pc';

export interface DraftOrderItem {
  id: string;
  name: string;
  qty: number;
  unit: OrderUnit;
  rate: number;
  source: 'message' | 'memory';
  rateMatched?: boolean;
}

export interface DraftOrderState {
  customerId: string;
  originalMessage: string;
  recalledMemory: string;
  items: DraftOrderItem[];
  deliveryDate: string;
  slotLabel: string;
  paymentOrPromiseMentioned: string;
  unclear: string[];
}

export interface ParseOrderApiResponse {
  recalledMemory: string;
  items: Array<{
    name: string;
    qty: number;
    unit: OrderUnit;
    rate: number;
    amount: number;
    source: 'message' | 'memory';
    rateMatched: boolean;
  }>;
  orderTotal: number;
  previousDue: number;
  totalOutstanding: number;
  deliveryDate: string;
  paymentOrPromiseMentioned: string;
  unclear: string[];
  slotLabel: string;
}

export interface MemoryContextItem {
  id: number;
  text: string;
  kind: string;
  saidAt: string | null;
}

export interface MemoryContextResponse {
  summary: string;
  memories: MemoryContextItem[];
}
