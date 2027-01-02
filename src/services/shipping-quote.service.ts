import { ApiError } from "../utils/api-error";
import { UpsShippingCode } from "../shipping.constants";
import { roundMoney } from "./product-pricing.service";
import { fetchUpsRates } from "./ups.service";

export type ShippingQuote = {
  shippingCode: UpsShippingCode;
  name: string;
  price: number;
};

type ShippingAddress = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  country: string;
  zipCode: string;
};

const UPS_METHODS: ReadonlyArray<Omit<ShippingQuote, "price">> = [
  { shippingCode: "ups.03", name: "UPS Ground" },
  { shippingCode: "ups.12", name: "UPS 3 Day Select" },
  { shippingCode: "ups.02", name: "UPS 2nd Day Air" },
  { shippingCode: "ups.01", name: "UPS Next Day Air" },
];

// Keeps the price the customer saw until they pay, and avoids repeat UPS calls.
const CACHE_MS = 15 * 60 * 1000;
const cache = new Map<string, { quotes: ShippingQuote[]; expiresAt: number }>();

export const validateUsShippingAddress = (address: ShippingAddress) => {
  const required = [
    address.firstName,
    address.lastName,
    address.email,
    address.phone,
    address.address,
    address.city,
    address.state,
    address.country,
    address.zipCode,
  ];
  if (required.some((value) => !String(value || "").trim()))
    throw new ApiError(400, "Shipping address is incomplete");
  if (!["US", "USA", "UNITED STATES"].includes(address.country.trim().toUpperCase()))
    throw new ApiError(400, "UPS shipping is available only in the United States");
  if (!/^\d{5}(?:-\d{4})?$/.test(address.zipCode.trim()))
    throw new ApiError(400, "Invalid United States ZIP code");
};

export const getShippingQuotes = async (
  weightPounds: number,
  address: Pick<ShippingAddress, "city" | "zipCode">,
): Promise<ShippingQuote[]> => {
  if (!Number.isFinite(weightPounds) || weightPounds < 0)
    throw new ApiError(400, "Invalid shipping weight");
  if (weightPounds === 0) return [];
  const city = address.city.trim();
  const zipCode = address.zipCode.trim().slice(0, 5);
  const key = `${weightPounds}|${zipCode}|${city.toLowerCase()}`;
  const now = Date.now();
  for (const [cachedKey, { expiresAt }] of cache)
    if (expiresAt <= now) cache.delete(cachedKey);
  const cached = cache.get(key);
  if (cached) return cached.quotes;

  const rates = await fetchUpsRates(weightPounds, { city, zipCode });
  const quotes = UPS_METHODS.flatMap((method) => {
    const rate = rates.find(({ serviceCode }) => `ups.${serviceCode}` === method.shippingCode);
    return rate ? [{ ...method, price: roundMoney(rate.price) }] : [];
  });
  if (!quotes.length)
    throw new ApiError(400, "No UPS shipping method is available for this address");
  cache.set(key, { quotes, expiresAt: now + CACHE_MS });
  return quotes;
};

export const shippingMethodName = (shippingCode: string): string | null =>
  UPS_METHODS.find((method) => method.shippingCode === shippingCode)?.name ?? null;

export const selectShippingQuote = (
  quotes: ShippingQuote[],
  shippingCode: string,
): ShippingQuote => {
  const quote = quotes.find((method) => method.shippingCode === shippingCode);
  if (!quote) throw new ApiError(400, "Invalid or unavailable shipping method");
  return quote;
};
