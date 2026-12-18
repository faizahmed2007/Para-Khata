export interface PriceListItem {
  id: string;
  canonicalName: string;
  unit: 'kg' | 'L';
  rate: number;
  aliases: string[];
}

export const MAA_TARA_PRICE_LIST: PriceListItem[] = [
  {
    id: 'miniket-rice',
    canonicalName: 'Miniket rice',
    unit: 'kg',
    rate: 70,
    aliases: [
      'miniket rice',
      'miniket',
      'rice',
      'chal',
      'chawal',
      'gobindobhog rice',
      'gobindobhog chal',
      'basmati rice',
    ],
  },
  {
    id: 'mustard-oil',
    canonicalName: 'Mustard oil',
    unit: 'L',
    rate: 180,
    aliases: [
      'mustard oil',
      'sarso tel',
      'sorsher tel',
      'dhara mustard oil',
      'kachi ghani',
      'oil',
      'tel',
    ],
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
    aliases: ['salt', 'noon', 'namak', 'tata salt'],
  },
  {
    id: 'atta',
    canonicalName: 'Atta',
    unit: 'kg',
    rate: 45,
    aliases: ['atta', 'aashirvaad atta', 'wheat flour', 'flour'],
  },
];

export interface RawParsedOrderItem {
  name: string;
  qty: number;
  unit: string;
  source: 'message' | 'memory';
}

export interface PricedOrderItem {
  name: string;
  qty: number;
  unit: 'kg' | '500 g' | 'g' | 'L' | 'pkt' | 'pc';
  rate: number;
  amount: number;
  source: 'message' | 'memory';
  rateMatched: boolean;
}

const VALID_UNITS = new Set(['kg', '500 g', 'g', 'L', 'pkt', 'pc']);

export interface CustomPriceEntry {
  id: string;
  name: string;
  unit: PricedOrderItem['unit'];
  rate: number;
}

export function findPriceListMatch(
  itemName: string,
  customPriceList?: CustomPriceEntry[],
): { canonicalName: string; unit: PricedOrderItem['unit']; rate: number } | null {
  const normalized = itemName.trim().toLowerCase();
  if (!normalized) return null;

  if (customPriceList) {
    for (const entry of customPriceList) {
      if (entry.name.trim().toLowerCase() === normalized) {
        return { canonicalName: entry.name, unit: entry.unit, rate: entry.rate };
      }
    }
    for (const entry of customPriceList) {
      const n = entry.name.trim().toLowerCase();
      if (n && (normalized.includes(n) || n.includes(normalized))) {
        return { canonicalName: entry.name, unit: entry.unit, rate: entry.rate };
      }
    }
    // Also check known multilingual aliases if the custom shop includes that canonical item name
    for (const known of MAA_TARA_PRICE_LIST) {
      const customMatch = customPriceList.find(
        (c) => c.name.trim().toLowerCase() === known.canonicalName.toLowerCase(),
      );
      if (
        customMatch &&
        known.aliases.some((alias) => normalized.includes(alias) || alias.includes(normalized))
      ) {
        return {
          canonicalName: customMatch.name,
          unit: customMatch.unit,
          rate: customMatch.rate,
        };
      }
    }
    return null;
  }

  for (const entry of MAA_TARA_PRICE_LIST) {
    if (entry.canonicalName.toLowerCase() === normalized) {
      return entry;
    }
  }
  for (const entry of MAA_TARA_PRICE_LIST) {
    if (
      entry.aliases.some(
        (alias) => normalized.includes(alias) || alias.includes(normalized),
      )
    ) {
      return entry;
    }
  }
  return null;
}

export function normalizeQuantityAndUnit(
  qty: number,
  rawUnit: string,
): { qty: number; unit: PricedOrderItem['unit'] } {
  const cleanQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
  const u = (rawUnit || '').trim().toLowerCase();

  if (u === '500 g' || u === '500g') {
    return { qty: 0.5 * cleanQty, unit: 'kg' };
  }
  if (u === 'g' || u === 'gm' || u === 'grams') {
    if (cleanQty >= 100) {
      return { qty: Number((cleanQty / 1000).toFixed(3)), unit: 'kg' };
    }
    return { qty: cleanQty, unit: 'g' };
  }
  if (u === 'l' || u === 'ltr' || u === 'litre' || u === 'liter') {
    return { qty: cleanQty, unit: 'L' };
  }
  if (u === 'ml') {
    return { qty: Number((cleanQty / 1000).toFixed(3)), unit: 'L' };
  }
  if (VALID_UNITS.has(rawUnit)) {
    return { qty: cleanQty, unit: rawUnit as PricedOrderItem['unit'] };
  }
  return { qty: cleanQty, unit: 'kg' };
}

/**
 * Applies rates from the shop's price list (or Maa Tara default when customPriceList is omitted)
 * and computes all line amounts, orderTotal, and totalOutstanding in code.
 */
export function priceOrderItems(
  rawItems: RawParsedOrderItem[],
  previousDue: number,
  customPriceList?: CustomPriceEntry[],
): {
  items: PricedOrderItem[];
  orderTotal: number;
  previousDue: number;
  totalOutstanding: number;
} {
  const items: PricedOrderItem[] = rawItems.map((raw) => {
    const matched = findPriceListMatch(raw.name, customPriceList);
    const norm = normalizeQuantityAndUnit(raw.qty, raw.unit);
    const finalName = matched ? matched.canonicalName : raw.name.trim();
    const finalUnit = matched ? matched.unit : norm.unit;
    const rate = matched ? matched.rate : 0;
    const amount = Math.round(norm.qty * rate);

    return {
      name: finalName,
      qty: norm.qty,
      unit: finalUnit,
      rate,
      amount,
      source: raw.source === 'memory' ? 'memory' : 'message',
      rateMatched: Boolean(matched),
    };
  });

  const orderTotal = items.reduce((sum, it) => sum + it.amount, 0);
  const cleanPrev = Math.max(0, Math.round(previousDue || 0));
  return {
    items,
    orderTotal,
    previousDue: cleanPrev,
    totalOutstanding: orderTotal + cleanPrev,
  };
}
