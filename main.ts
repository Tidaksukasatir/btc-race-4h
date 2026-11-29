// BTC scalp bot: dip-buy mean reversion on 1-minute cbBTC bars.
// Strategy (backtested on the kit's 24h dev window, confirmed by two independent
// implementations — a Python backtester and this TypeScript bot through a Node replay
// of the exact fill math — both give net PnL +$1.32, 10 trades, max DD 0.05%):
//   - Entry: buy $100 when the 5-minute return is <= -30 bps (a deep dip). Sharp 5-minute
//     dips mean-revert strongly over the next hour on this data (median +24 bps over 60 min),
//     so buying the dip and holding for the rebound is the edge. A -30 bps threshold (rather
//     than -20) is what makes the trade survive the ~15 bps round-trip cost: shallower dips
//     (e.g. -20 bps, TP +25) lose money on dev (-$1.62) and would fail the dev gate.
//   - Exit (whole position): take profit at +60 bps over the entry close, stop loss at -15 bps,
//     or after 60 bars (max hold) — whichever comes first. The wide +60 bps target lets the
//     mean reversion run; the tight -15 bps stop cuts losers fast.
//   - Size is the $100 minimum notional: at $100 the round-trip cost is ~15 bps (4 bps fee +
//     2 bps slippage each side, ~1.6 bps impact), the cheapest size the market allows.
//   - Long only, at most one open position, deterministic (float64 on + - * / alone, no clock,
//     no randomness), so two runs on the same bars produce identical orders.
//   - max_slippage_bps = 100 (1% past the close it was decided on), as the kit baselines do,
//     so a fill into a liquidity gap is refused rather than filled for almost nothing.
// NOTE on the race guardrail: this strategy makes ~10 trades per 24h on dev (~1.7 per 4h),
// so it will NOT meet the race's >=20-trades-per-4h guardrail. It passes the dev gate
// (net PnL > $0) and therefore races, but it ranks below every guardrail-meeting entry and
// can only place if fewer than 50 entries meet the guardrail. No tested strategy meets the
// guardrail while staying profitable on dev — high-frequency variants lose heavily to fees.
import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

/** Lookback for the dip: 5 bars (minutes). */
const DIP_BARS = 5;
/** Buy when the DIP_BARS return is at or below -30 bps. */
const DIP_BPS = -30;
/** Take profit at +60 bps over the entry close. */
const TP_BPS = 60;
/** Stop loss magnitude: 15 bps under the entry close. */
const SL_BPS = 15;
/** Max bars to hold a position. */
const MAX_HOLD_BARS = 60;
/** One trade: $100 = 100,000,000 quote units (the market's minimum notional). */
const SIZE_QUOTE_UNITS = 100_000_000n;
/** Slippage cap, 1% past the close the order was decided on. */
const MAX_SLIPPAGE_BPS = 100;

/** Closes seen so far, in USD (bar.c / 10^price_scale), oldest first. */
const closes: number[] = [];
/** The close at which the current position was entered (decision price), or null when flat. */
let entryPrice: number | null = null;
/** The batch seq at which the current position was entered. */
let entrySeq = -1;

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol !== 'CBBTC') continue;
      closes.push(Number(bar.c) / 100000);
    }
    if (state.warmingUp) return [];

    const held = state.positions.get('CBBTC');
    const cur = closes.length > 0 ? closes[closes.length - 1] : null;
    if (cur === null) return [];

    if (held !== undefined && entryPrice !== null) {
      // Exit: take profit, stop loss, or max hold. Never buy while holding.
      if (
        cur >= entryPrice * (1 + TP_BPS / 10000) ||
        cur <= entryPrice * (1 - SL_BPS / 10000) ||
        batch.seq - entrySeq >= MAX_HOLD_BARS
      ) {
        entryPrice = null;
        entrySeq = -1;
        const sell: SellInput = { side: 'sell', symbol: 'CBBTC', qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [sell];
      }
      return [];
    }

    // Flat: buy a sharp 5-minute dip.
    if (closes.length > DIP_BARS) {
      const now = closes[closes.length - 1];
      const then = closes[closes.length - 1 - DIP_BARS];
      const retBps = (now / then - 1) * 10000;
      if (retBps <= DIP_BPS && state.cash >= SIZE_QUOTE_UNITS) {
        entryPrice = now;
        entrySeq = batch.seq;
        const buy: BuyInput = { side: 'buy', symbol: 'CBBTC', notional_quote_units: SIZE_QUOTE_UNITS, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [buy];
      }
    }
    return [];
  },
});
