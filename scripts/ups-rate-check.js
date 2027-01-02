// Checks the UPS keys in .env by asking for rates for one box. It only reads
// prices: no shipment, label or pickup is created. Keys are never printed.
//
//   node scripts/ups-rate-check.js --from=Edison,NJ,08817 --to="Los Angeles,CA,90001" --weight=30
//   Optional: --box=12x10x8 (inches)  --residential
require("dotenv").config({ quiet: true });

const BASE_URL = "https://onlinetools.ups.com";
const SERVICES = {
  "01": "UPS Next Day Air",
  "02": "UPS 2nd Day Air",
  "03": "UPS Ground",
  "12": "UPS 3 Day Select",
  "13": "UPS Next Day Air Saver",
  "14": "UPS Next Day Air Early",
  "59": "UPS 2nd Day Air A.M.",
};

const option = (name, fallback) => {
  const arg = process.argv.find((value) => value.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
};

const env = (name) => {
  const value = (process.env[name] || "").trim();
  if (!value) throw new Error(`${name} is missing in .env`);
  return value;
};

const parseAddress = (name, value) => {
  const [city, state, zip] = value.split(",").map((part) => part.trim());
  if (!city || !/^[A-Z]{2}$/.test(state || "") || !/^\d{5}$/.test(zip || ""))
    throw new Error(`--${name} must look like "City,NJ,08817"`);
  return { City: city, StateProvinceCode: state, PostalCode: zip, CountryCode: "US" };
};

const send = async (step, path, options) => {
  const response = await fetch(BASE_URL + path, {
    ...options,
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errors = (body.response?.errors || [])
      .map(({ code, message }) => `${code}: ${message}`)
      .join("; ");
    throw new Error(`${step} failed (HTTP ${response.status}) ${errors || "no details from UPS"}`);
  }
  return body;
};

const main = async () => {
  const clientId = env("UPS_OAuth_Client_ID");
  const clientSecret = env("UPS_OAuth_Client_Secret");
  const account = env("UPS_ACCOUNT_NUMBER");
  const from = parseAddress("from", option("from", "Edison,NJ,08817"));
  const to = parseAddress("to", option("to", "Los Angeles,CA,90001"));
  const weight = Number(option("weight", "30"));
  if (!(weight > 0 && weight <= 150)) throw new Error("--weight must be from 1 to 150 lb");
  const box = option("box");
  if (box && !/^\d+x\d+x\d+$/.test(box)) throw new Error("--box must look like 12x10x8");

  const login = await send("Login", "/security/v1/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "x-merchant-id": account,
    },
    body: "grant_type=client_credentials",
  });
  console.log("Login: OK");

  const pkg = {
    PackagingType: { Code: "02" },
    PackageWeight: { UnitOfMeasurement: { Code: "LBS" }, Weight: String(weight) },
  };
  if (box) {
    const [Length, Width, Height] = box.split("x");
    pkg.Dimensions = { UnitOfMeasurement: { Code: "IN" }, Length, Width, Height };
  }
  const destination = process.argv.includes("--residential")
    ? { ...to, ResidentialAddressIndicator: "Y" }
    : to;
  const result = await send("Rates", "/api/rating/v2409/Shop", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${login.access_token}`,
      "Content-Type": "application/json",
      transId: String(Date.now()),
      transactionSrc: "rate-check",
    },
    body: JSON.stringify({
      RateRequest: {
        Request: { TransactionReference: { CustomerContext: "rate check" } },
        Shipment: {
          Shipper: { Name: "Shipper", ShipperNumber: account, Address: from },
          ShipFrom: { Name: "Shipper", Address: from },
          ShipTo: { Name: "Customer", Address: destination },
          ShipmentRatingOptions: { NegotiatedRatesIndicator: "Y" },
          Package: pkg,
        },
      },
    }),
  });

  console.log(
    `Rates: OK - ${weight} lb${box ? `, ${box} in` : ""}, ${from.City} ${from.PostalCode} to ${to.City} ${to.PostalCode}`,
  );
  console.table(
    [].concat(result.RateResponse.RatedShipment)
      .map((rate) => ({
        code: rate.Service.Code,
        service: SERVICES[rate.Service.Code] || "Other",
        standard: Number(rate.TotalCharges.MonetaryValue),
        negotiated: rate.NegotiatedRateCharges
          ? Number(rate.NegotiatedRateCharges.TotalCharge.MonetaryValue)
          : "not returned",
        currency: rate.TotalCharges.CurrencyCode,
      }))
      .sort((a, b) => a.standard - b.standard),
  );
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
