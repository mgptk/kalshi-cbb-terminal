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

const cents = (d: number) => Math.round(d * 100);

export interface FeeOptimized {
  /** New order amount in dollars (never below the original). */
  dollars: number;
  contracts: number;
  /** Contracts gained with no change in the estimated fee. */
  added: number;
  /** True if the order cap or available cash stopped it short of the fee step. */
  limited: boolean;
}

/**
 * Kalshi's fee is rounded up to the next cent, so after each cent step there is
 * a run of contract counts that all cost the same fee. This raises the amount to
 * the last contract count before the fee ticks up (e.g. at 99¢, 10 contracts and
 * 14.43 contracts both pay 1¢), without passing the order cap or available cash.
 */
export function feeOptimizedDollars(
  dollars: number,
  priceCents: number,
  capDollars: number,
  cash: number | null,
): FeeOptimized | null {
  if (!(priceCents >= 1 && priceCents <= 99)) return null;
  const c0 = contractsFor(dollars, priceCents);
  if (c0 < 0.01) return null;
  const feeC = cents(estimateFee(c0, priceCents));
  const feeAt = (d: number) => cents(estimateFee(contractsFor(d, priceCents), priceCents));

  // Largest contract count whose fee still rounds to feeC, then the amount that buys it.
  const p = priceCents / 100;
  const cMax = Math.floor((feeC / (7 * p * (1 - p))) * 100 + 1e-6) / 100;
  let d = (Math.ceil(cMax * priceCents - 1e-6) + 1) / 100;
  while (d > dollars && feeAt(d) > feeC) d = Math.round((d - 0.01) * 100) / 100;

  // Stay within the cap and what the account can pay (amount + fee).
  let limit = capDollars > 0 ? capDollars : Infinity;
  if (cash !== null) limit = Math.min(limit, maxOrderDollars(cash, capDollars, priceCents));
  const limited = d > limit;
  if (limited) d = limit;
  if (d < dollars) d = dollars;

  const contracts = contractsFor(d, priceCents);
  return { dollars: d, contracts, added: Math.round((contracts - c0) * 100) / 100, limited };
}
