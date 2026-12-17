import { Customer, OrderUnit, ReminderLang } from '../types/khata';

export const SHOP_NAME = 'Maa Tara Stores';
export const SHOP_LOCALITY = 'Ballygunge';

export function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayHeaderDate(): string {
  const now = new Date();
  return now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export interface RateItem {
  id: string;
  canonicalName: string;
  unit: OrderUnit;
  rate: number;
  aliases: string[];
}

export const MAA_TARA_PRICE_LIST: RateItem[] = [
  {
    id: 'miniket-rice',
    canonicalName: 'Miniket rice',
    unit: 'kg',
    rate: 70,
    aliases: ['miniket rice', 'miniket', 'rice', 'chal', 'chawal'],
  },
  {
    id: 'mustard-oil',
    canonicalName: 'Mustard oil',
    unit: 'L',
    rate: 180,
    aliases: ['mustard oil', 'sarso tel', 'sorsher tel', 'oil', 'tel'],
  },
  {
    id: 'masoor-dal',
    canonicalName: 'Masoor dal',
    unit: 'kg',
    rate: 110,
    aliases: ['masoor dal', 'musur dal', 'dal', 'lentils'],
  },
  {
    id: 'sugar',
    canonicalName: 'Sugar',
    unit: 'kg',
    rate: 50,
    aliases: ['sugar', 'chini'],
  },
  {
    id: 'salt',
    canonicalName: 'Salt',
    unit: 'kg',
    rate: 30,
    aliases: ['salt', 'noon', 'namak'],
  },
  {
    id: 'atta',
    canonicalName: 'Atta',
    unit: 'kg',
    rate: 45,
    aliases: ['atta', 'wheat flour', 'flour'],
  },
];

export function matchCatalogRate(itemName: string): RateItem | null {
  const normalized = itemName.trim().toLowerCase();
  if (!normalized) return null;
  for (const item of MAA_TARA_PRICE_LIST) {
    if (item.canonicalName.toLowerCase() === normalized) return item;
  }
  for (const item of MAA_TARA_PRICE_LIST) {
    if (item.aliases.some((alias) => normalized.includes(alias) || alias.includes(normalized))) {
      return item;
    }
  }
  return null;
}

export const DEFAULT_SAMPLE_WHATSAPP =
  '5 kg miniket rice, 2 L mustard oil, 1 kg masoor dal, 1 kg sugar, 1 kg salt';

export function buildDemoCustomers(ownerId: string): Customer[] {
  return [
    {
      id: 'rina_das',
      ownerId,
      name: 'Rina Das',
      phone: '+91 90000 11111',
      lane: 'Lake Terrace',
      balanceDue: 0,
      statusText: 'Settled',
      promisedDate: '',
      preferredLanguage: 'bn',
      deliveryPreference: 'Evening',
    },
    {
      id: 'sourav_sen',
      ownerId,
      name: 'Sourav Sen',
      phone: '+91 90000 22222',
      lane: 'Gariahat Rd',
      balanceDue: 0,
      statusText: 'Settled',
      promisedDate: '',
      preferredLanguage: 'en',
      deliveryPreference: 'Morning',
    },
  ];
}

export function formatINR(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-IN');
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatShortDateLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return formatShortDateLabel(getTodayIso());
  }
  const day = parsed.getDate().toString().padStart(2, '0');
  const month = parsed.toLocaleString('en-US', { month: 'short' });
  return `${day} ${month}`;
}

export function langDisplayName(lang: ReminderLang): string {
  if (lang === 'bn') return 'বাংলা';
  if (lang === 'hi') return 'हिन्दी';
  return 'English';
}
