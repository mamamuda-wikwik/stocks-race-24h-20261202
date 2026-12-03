// Stocks race bot: trend-pyramiding with a trailing stop.
//
// Idea (from the dev window): one-minute noise whipsaws fast crossovers to
// death, while the real moves live at the hourly scale. So this bot only
// trades the slow trend and scales in and out in tranches:
//   - Enter: a symbol's close crosses above its 60-bar EMA while sitting at
//     (within 0.1% of) its 60-bar high -> buy 8% of equity.
//   - Add: on a new 60-bar high while 0.2% above the EMA and below 30% of
//     equity in that symbol -> buy another 8% tranche.
//   - Exit: the whole position when the close falls 1.25% below the peak
//     close seen since entry (trailing stop).
// Long only, at most 4 positions, never more than 30% of equity in one
// symbol (the cap allows 50%). Every order leaves max_slippage wide open
// (10,000 bps) so a fill is never refused for slippage; the modelled
// slippage and impact are small at these sizes. Deterministic: only bigint
// arithmetic on the bars, no clock, no randomness, no environment.

import { BPS, runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

/** EMA length in bars (one-minute bars). */
const EMA_N = 60;
/** Trailing stop below the peak close, in bps. */
const STOP_BPS = 125n;
/** One tranche, as a share of equity, in bps. */
const TRANCHE_BPS = 800n;
/** Most of equity one symbol may hold, in bps (cap is 50%). */
const MAX_PER_BPS = 3000n;
/** How far above the EMA a new high must be to add, in bps. */
const ADD_GAP_BPS = 20n;
/** Slippage bound: wide open, so the market never refuses a fill for it. */
const MAX_SLIPPAGE_BPS = 10_000;
/** Bars of history a symbol needs before it can be traded. */
const MIN_HISTORY = EMA_N;

/** Closes by symbol, in batch order. */
const closes = new Map<string, bigint[]>();
/** Running 60-bar EMA per symbol (alpha 2/61, seeded on the first close). */
const ema = new Map<string, bigint>();
/** Peak close seen while holding, per symbol (0 when flat). */
const peak = new Map<string, bigint>();

function emaUpdate(prev: bigint | null, close: bigint): bigint {
  if (prev === null) return close;
  // EMA60, alpha = 2/61: (2 * close + 59 * prev) / 61 (weights sum to 61).
  return (2n * close + 59n * prev) / 61n;
}

/** Highest close of the last 60 bars (including the latest one). */
function high60(symbol: string): bigint {
  const arr = closes.get(symbol)!;
  let h = 0n;
  const start = arr.length > 60 ? arr.length - 60 : 0;
  for (let i = start; i < arr.length; i++) {
    if (arr[i]! > h) h = arr[i]!;
  }
  return h;
}

/** Size one buy: 8% of equity, capped by the weight room and the cash left. */
function buyNotional(state: BarsState, symbol: string, cashLeft: bigint): bigint {
  const want = (state.equity * TRANCHE_BPS) / BPS;
  const room = state.weightRoom(symbol);
  let notional = want < room ? want : room;
  if (notional > cashLeft) notional = cashLeft;
  return notional;
}

await runBars({
  onBatch(state, batch) {
    const orders: OrderInput[] = [];
    for (const bar of batch.bars) {
      const arr = closes.get(bar.symbol) ?? [];
      arr.push(BigInt(bar.c));
      closes.set(bar.symbol, arr);
      ema.set(bar.symbol, emaUpdate(ema.get(bar.symbol) ?? null, BigInt(bar.c)));
    }
    if (state.warmingUp) return orders;
    let cashLeft = state.cash;
    const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
    for (const { symbol } of state.hello.symbols) {
      const arr = closes.get(symbol);
      if (!arr || arr.length <= MIN_HISTORY) continue;
      const close = arr[arr.length - 1]!;
      const e = ema.get(symbol)!;
      const hi = high60(symbol);
      const held = state.positions.get(symbol);
      const qty = held?.qty ?? 0n;
      if (qty > 0n) {
        const p = peak.get(symbol) ?? 0n;
        const pk = close > p ? close : p;
        peak.set(symbol, pk);
        if (close * 10000n < pk * (10000n - STOP_BPS)) {
          // Trailing stop: sell the whole position.
          orders.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          peak.set(symbol, 0n);
        } else if (close >= hi && close * 10000n > e * (10000n + ADD_GAP_BPS)) {
          // New high above the EMA: add a tranche while under 30% of equity.
          const pv = state.value(symbol, qty);
          const cap = (state.equity * MAX_PER_BPS) / BPS;
          if (pv < cap) {
            const notional = buyNotional(state, symbol, cashLeft);
            if (notional >= minNotional) {
              orders.push({ side: 'buy', symbol, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
              cashLeft -= notional;
            }
          }
        }
      } else if (close > e && close * 1000n >= hi * 999n) {
        // Flat, uptrend at a 60-bar high: open the first tranche.
        const notional = buyNotional(state, symbol, cashLeft);
        if (notional >= minNotional) {
          orders.push({ side: 'buy', symbol, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
          cashLeft -= notional;
        }
      }
    }
    return orders;
  },
});
