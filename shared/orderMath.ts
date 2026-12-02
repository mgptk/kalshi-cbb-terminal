// Order sizing math shared by the Worker (what gets sent) and the app (the preview).

/** Contracts we can buy for `dollars` at `priceCents`, floored to Kalshi's 0.01 granularity. */
export function contractsFor(dollars: number, priceCents: number): number {
  if (!(priceCents > 0) || !(dollars > 0)) return 0;
  return Math.floor(((dollars * 100) / priceCents) * 100 + 1e-9) / 100;
}

/** Kalshi's general taker fee: 0.07 * C * P * (1-P), rounded up to the cent. An estimate. */
export function estimateFee(contracts: number, priceCents: number): number {
  const p = priceCents / 100;
  return Math.ceil(0.07 * contracts * p * (1 - p) * 100 - 1e-9) / 100;
}

/**
 * Largest order amount (in dollars, whole cents) that fits both the order cap and
 * the available cash, leaving room for the estimated fee so the order isn't
 * rejected for insufficient balance.
 */
export function maxOrderDollars(cash: number, capDollars: number, priceCents: number): number {
  if (!(cash > 0) || !(priceCents >= 1 && priceCents <= 99)) return 0;
  const p = priceCents / 100;
  let d = Math.floor((cash / (1 + 0.07 * (1 - p))) * 100) / 100;
  while (d > 0 && d + estimateFee(contractsFor(d, priceCents), priceCents) > cash + 1e-9) {
    d = Math.round((d - 0.01) * 100) / 100;
  }
  if (capDollars > 0) d = Math.min(d, capDollars);
  return Math.max(0, d);
}
