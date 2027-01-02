import { ApiError } from "../utils/api-error";

const BASE_URL = "https://onlinetools.ups.com";
const TIMEOUT_MS = 10_000;
/** UPS does not accept heavier packages. */
const UPS_MAX_PACKAGE_POUNDS = 150;
/** UPS errors about the delivery address rather than our account or request. */
const ADDRESS_ERROR_CODES = ["111210", "111285", "111286"];

export type UpsDestination = { city: string; zipCode: string };
export type UpsRate = { serviceCode: string; price: number };

const unavailable = (reason: string) => {
  console.error(`UPS rates: ${reason}`);
  return new ApiError(503, "Shipping rates are unavailable right now. Please try again shortly");
};

const setting = (name: string) => {
  const value = (process.env[name] || "").trim();
  if (!value) throw unavailable(`${name} is missing in .env`);
  return value;
};

const post = async (path: string, headers: Record<string, string>, body: string) => {
  try {
    const response = await fetch(BASE_URL + path, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data: any = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (error: any) {
    throw unavailable(`no reply from UPS (${error?.name || "network error"})`);
  }
};

const errorText = (data: any) =>
  (data?.response?.errors || [])
    .map(({ code, message }: any) => `${code}: ${message}`)
    .join("; ") || "no details";

let token: { value: string; expiresAt: number } | null = null;

const accessToken = async () => {
  if (token && token.expiresAt > Date.now()) return token.value;
  const credentials = `${setting("UPS_OAuth_Client_ID")}:${setting("UPS_OAuth_Client_Secret")}`;
  const { ok, status, data } = await post(
    "/security/v1/oauth/token",
    {
      Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    "grant_type=client_credentials",
  );
  if (!ok || !data.access_token)
    throw unavailable(`login failed (HTTP ${status}) ${errorText(data)}`);
  // Renew a minute early so a token never expires during a request.
  token = {
    value: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in || 0) - 60) * 1000,
  };
  return token.value;
};

/** Splits the weight into equal boxes, rounded up to 0.1 lb. */
export const splitPackages = (weightPounds: number): string[] => {
  const configured = Number(process.env.UPS_MAX_BOX_WEIGHT);
  const limit = configured > 0
    ? Math.min(configured, UPS_MAX_PACKAGE_POUNDS)
    : UPS_MAX_PACKAGE_POUNDS;
  const count = Math.max(1, Math.ceil(weightPounds / limit));
  const each = Math.max(0.1, Math.ceil(Number((weightPounds / count * 10).toFixed(6))) / 10);
  return Array(count).fill(each.toFixed(1));
};

/** Negotiated rates for a home delivery in the United States. Reads prices only:
 * no shipment or label is created. */
export const fetchUpsRates = async (
  weightPounds: number,
  destination: UpsDestination,
): Promise<UpsRate[]> => {
  const account = setting("UPS_ACCOUNT_NUMBER");
  const origin = {
    City: setting("UPS_ORIGIN_CITY"),
    StateProvinceCode: setting("UPS_ORIGIN_STATE"),
    PostalCode: setting("UPS_ORIGIN_ZIP"),
    CountryCode: "US",
  };
  const { ok, status, data } = await post(
    "/api/rating/v2409/Shop",
    {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      transId: String(Date.now()),
      transactionSrc: "checkout",
    },
    JSON.stringify({
      RateRequest: {
        Request: {},
        Shipment: {
          Shipper: { Name: "Shipper", ShipperNumber: account, Address: origin },
          ShipFrom: { Name: "Shipper", Address: origin },
          // The state is left out because addresses may hold its name; UPS uses the ZIP.
          ShipTo: {
            Name: "Customer",
            Address: {
              City: destination.city,
              PostalCode: destination.zipCode,
              CountryCode: "US",
              ResidentialAddressIndicator: "Y",
            },
          },
          ShipmentRatingOptions: { NegotiatedRatesIndicator: "Y" },
          Package: splitPackages(weightPounds).map((Weight) => ({
            PackagingType: { Code: "02" },
            PackageWeight: { UnitOfMeasurement: { Code: "LBS" }, Weight },
          })),
        },
      },
    }),
  );
  if (!ok) {
    if (status === 401) token = null;
    const codes = (data?.response?.errors || []).map(({ code }: any) => String(code));
    if (codes.some((code: string) => ADDRESS_ERROR_CODES.includes(code)))
      throw new ApiError(400, "UPS does not deliver to this address. Please check the ZIP code");
    throw unavailable(`request failed (HTTP ${status}) ${errorText(data)}`);
  }
  const rates: UpsRate[] = [];
  for (const rate of [].concat(data.RateResponse?.RatedShipment ?? []) as any[]) {
    const charge = rate.NegotiatedRateCharges?.TotalCharge;
    const price = Number(charge?.MonetaryValue);
    // Never charge the standard rate in place of a missing negotiated one.
    if (price > 0 && charge.CurrencyCode === "USD")
      rates.push({ serviceCode: String(rate.Service?.Code), price });
  }
  if (!rates.length) throw unavailable("UPS returned no negotiated rates");
  return rates;
};
