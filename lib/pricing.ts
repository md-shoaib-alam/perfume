/**
 * BakhoorBliss™ Luxury Perfumery - Central Authoritative Pricing & Product Engine
 * 
 * This module acts as the SINGLE SOURCE OF TRUTH across the entire application
 * for product size variant resolution, unit pricing, and order calculations.
 * No component or API route should implement custom price calculation logic.
 */

export interface SizeOption {
  size: string;
  price: number;
  originalPrice: number;
  isSoldOut?: boolean;
}

export interface NormalizedItem {
  productId: string;
  name: string;
  size: string;
  price: number;
  quantity: number;
  image?: string;
  kind?: 'discovery-set';
  components?: Array<{ productId: string; name: string; size: string; image: string }>;
}

export interface NormalizedDiscoverySet {
  id: string;
  name: string;
  description: string;
  price: number;
  mrp: number;
  minPicks: number;
  maxPicks: number;
  sampleSize: string;
  poolProductIds: string[];
  image: string;
  isActive: boolean;
}

/**
 * Reads a discovery_sets document into a predictable shape. Appwrite returns an
 * empty string for absent columns, so every field is coerced rather than trusted.
 */
export function normalizeDiscoverySetDoc(doc: any): NormalizedDiscoverySet | null {
  if (!doc) return null;

  let poolProductIds: string[] = [];
  if (doc.poolProductIds) {
    try {
      const parsed =
        typeof doc.poolProductIds === 'string' ? JSON.parse(doc.poolProductIds) : doc.poolProductIds;
      if (Array.isArray(parsed)) {
        poolProductIds = parsed.map((id: any) => String(id).trim()).filter(Boolean);
      }
    } catch (e) {
      console.warn('Failed to parse discovery set poolProductIds:', e);
    }
  }

  const price = Math.max(0, Math.round(Number(doc.price) || 0));
  const mrp = Math.max(0, Math.round(Number(doc.mrp) || 0));
  const minPicks = Math.max(1, Math.floor(Number(doc.minPicks) || 1));
  const maxPicks = Math.max(minPicks, Math.floor(Number(doc.maxPicks) || minPicks));

  return {
    id: doc.$id || doc.id || '',
    name: String(doc.name || '').trim(),
    description: String(doc.description || '').trim(),
    price,
    mrp: mrp > price ? mrp : 0,
    minPicks,
    maxPicks,
    sampleSize: String(doc.sampleSize || '10ml').trim(),
    poolProductIds,
    image: String(doc.image || '').trim(),
    isActive: Boolean(doc.isActive)
  };
}

/**
 * Server-authoritative gate for a finished set. Returns the reason a pick
 * collection is unbuyable instead of clamping it into shape.
 */
export function validateDiscoverySetPicks(
  set: NormalizedDiscoverySet,
  pickedProductIds: string[]
): { valid: boolean; error?: string } {
  if (!set.isActive) return { valid: false, error: 'This discovery set is no longer available.' };
  if (set.price <= 0)
    return { valid: false, error: 'This discovery set has no price configured yet.' };
  if (set.poolProductIds.length === 0)
    return { valid: false, error: 'This discovery set has no fragrances to choose from yet.' };

  const ids = (pickedProductIds || []).map((id) => String(id).trim()).filter(Boolean);

  if (new Set(ids).size !== ids.length)
    return { valid: false, error: 'A discovery set cannot contain the same fragrance twice.' };

  if (ids.length < set.minPicks)
    return {
      valid: false,
      error: `Select at least ${set.minPicks} fragrances for this discovery set.`
    };

  if (ids.length > set.maxPicks)
    return {
      valid: false,
      error: `This discovery set allows a maximum of ${set.maxPicks} fragrances.`
    };

  const outsidePool = ids.filter((id) => !set.poolProductIds.includes(id));
  if (outsidePool.length > 0)
    return {
      valid: false,
      error: 'One or more selected fragrances are no longer part of this discovery set.'
    };

  return { valid: true };
}

/**
 * Normalizes size string for safe comparison (e.g. ' 15 ML ' -> '15ml')
 */
export function normalizeSizeKey(sizeStr: string | null | undefined): string {
  if (!sizeStr) return '100ml';
  return String(sizeStr).trim().toLowerCase().replace(/\s+/g, '');
}

/**
 * Extracts and standardizes sizeOptions from an Appwrite product document.
 * If sizeOptions is not explicitly configured on the record, it generates
 * mathematically consistent luxury tiers (15ml, 50ml, 100ml).
 */
export function resolveProductSizeOptions(doc: any): SizeOption[] {
  if (!doc) return [];

  const basePrice = Math.max(0, Number(doc.price) || 0);
  const baseOriginalPrice = Math.max(basePrice, Number(doc.originalPrice) || basePrice);

  // 1. Check if explicit sizeOptions exist on the document
  if (doc.sizeOptions) {
    try {
      const parsed = typeof doc.sizeOptions === 'string'
        ? JSON.parse(doc.sizeOptions)
        : doc.sizeOptions;

      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((opt: any) => {
          const optSize = String(opt.size || opt.label || '100ml').trim();
          const optPrice = Number(opt.price);
          const optOrigPrice = Number(opt.originalPrice || optPrice);

          return {
            size: optSize,
            price: !isNaN(optPrice) && optPrice > 0 ? optPrice : basePrice,
            originalPrice: !isNaN(optOrigPrice) && optOrigPrice > 0 ? optOrigPrice : baseOriginalPrice,
            isSoldOut: Boolean(opt.isSoldOut)
          };
        });
      }
    } catch (e) {
      console.warn('Failed to parse product sizeOptions:', e);
    }
  }

  // 2. Fallback to standard luxury tiered sizes
  return [
    {
      size: '15ml',
      price: Math.round(basePrice * 0.25),
      originalPrice: Math.round(baseOriginalPrice * 0.25),
      isSoldOut: false
    },
    {
      size: '50ml',
      price: Math.round(basePrice * 0.65),
      originalPrice: Math.round(baseOriginalPrice * 0.65),
      isSoldOut: false
    },
    {
      size: '100ml',
      price: basePrice,
      originalPrice: baseOriginalPrice,
      isSoldOut: false
    }
  ];
}

/**
 * Resolves the exact unit price for a specific product and size.
 * Guaranteed to match across frontend views, checkout modals, and backend APIs.
 */
export function resolveProductUnitPrice(
  productDoc: any,
  selectedSize?: string | null
): number {
  if (!productDoc) return 0;

  const basePrice = Math.max(0, Number(productDoc.price) || 0);
  const sizeOptions = resolveProductSizeOptions(productDoc);
  const normalizedTarget = normalizeSizeKey(selectedSize || productDoc.volume || '100ml');

  // Exact or contains match on normalized size
  const matched = sizeOptions.find((opt) => {
    const optKey = normalizeSizeKey(opt.size);
    return optKey === normalizedTarget || optKey.includes(normalizedTarget) || normalizedTarget.includes(optKey);
  });

  if (matched && typeof matched.price === 'number' && matched.price > 0) {
    return matched.price;
  }

  // Ratio fallbacks for known standard sizes
  if (normalizedTarget.includes('15ml') || normalizedTarget === '15') {
    return Math.round(basePrice * 0.25);
  }
  if (normalizedTarget.includes('50ml') || normalizedTarget === '50') {
    return Math.round(basePrice * 0.65);
  }

  return basePrice;
}

/**
 * Checks if a product or a specific size variant is sold out.
 */
export function isProductSoldOut(
  productDoc: any,
  selectedSize?: string | null
): boolean {
  if (!productDoc) return false;

  // 1. Overall product stock check (if stock is explicitly 0 or negative)
  if (
    productDoc.stock !== undefined &&
    productDoc.stock !== null &&
    productDoc.stock !== '' &&
    !isNaN(Number(productDoc.stock)) &&
    Number(productDoc.stock) <= 0
  ) {
    return true;
  }

  // 2. Size variant specific check
  const sizeOptions = resolveProductSizeOptions(productDoc);
  if (sizeOptions.length > 0) {
    const normalizedTarget = normalizeSizeKey(selectedSize || productDoc.volume || '100ml');
    const matched = sizeOptions.find((opt) => {
      const optKey = normalizeSizeKey(opt.size);
      return optKey === normalizedTarget || optKey.includes(normalizedTarget) || normalizedTarget.includes(optKey);
    });

    if (matched) {
      return Boolean(matched.isSoldOut);
    }
  }

  return false;
}

/**
 * Validates and calculates order subtotal, item breakdowns, and discount
 */
export function calculateOrderBreakdown(
  items: Array<{
    productDoc?: any;
    setDoc?: any;
    pickDocs?: any[];
    selectedSize?: string;
    quantity?: number;
  }>,
  coupon?: {
    discountPercentage?: number;
    discountAmount?: number;
    minOrderAmount?: number;
  } | null
) {
  let subtotal = 0;
  const verifiedItems: NormalizedItem[] = [];

  for (const item of items) {
    const quantity = Math.max(1, Math.min(100, Math.floor(Number(item.quantity) || 1)));

    if (item.setDoc) {
      const set = normalizeDiscoverySetDoc(item.setDoc);
      if (!set) continue;

      const components = (item.pickDocs || []).map((doc: any) => ({
        productId: doc.$id || doc.id,
        name: doc.name || 'Fine Fragrance',
        size: set.sampleSize,
        image: doc.image || ''
      }));

      subtotal += set.price * quantity;
      verifiedItems.push({
        productId: set.id,
        name: set.name || 'Discovery Set',
        size: `${components.length} x ${set.sampleSize}`,
        price: set.price,
        quantity,
        image: set.image || '',
        kind: 'discovery-set',
        components
      });
      continue;
    }

    if (!item.productDoc) continue;

    const doc = item.productDoc;
    const size = item.selectedSize || doc.volume || '100ml';
    const unitPrice = resolveProductUnitPrice(doc, size);
    const itemTotal = unitPrice * quantity;

    subtotal += itemTotal;
    verifiedItems.push({
      productId: doc.$id || doc.id,
      name: doc.name || 'Fine Fragrance',
      size,
      price: unitPrice,
      quantity,
      image: doc.image || ''
    });
  }

  let discountAmount = 0;
  if (coupon) {
    const minOrder = Number(coupon.minOrderAmount || 0);
    if (subtotal >= minOrder) {
      if (Number(coupon.discountPercentage) > 0) {
        discountAmount = Math.round(subtotal * (Number(coupon.discountPercentage) / 100));
      } else if (Number(coupon.discountAmount) > 0) {
        discountAmount = Number(coupon.discountAmount);
      }
    }
  }

  const finalTotal = Math.max(0, subtotal - discountAmount);

  return {
    subtotal,
    discountAmount,
    finalTotal,
    amountInPaise: Math.round(finalTotal * 100),
    items: verifiedItems
  };
}
