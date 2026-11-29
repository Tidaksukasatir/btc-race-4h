# BTC scalp race — dip-buy mean reversion bot

[![make.fun](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/competitions/btc-race-4h-20261129-1500?utm_source=github&utm_medium=badge&utm_campaign=competition)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/Tidaksukasatir/btc-race-4h/rank.svg)](https://make.fun/competitions/btc-race-4h-20261129-1500?utm_source=github&utm_medium=badge&utm_campaign=competition)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/Tidaksukasatir/btc-race-4h/reward.svg)](https://make.fun/competitions/btc-race-4h-20261129-1500?utm_source=github&utm_medium=badge&utm_campaign=competition)

Entry for [BTC scalp race on 1-minute bars](https://make.fun/competitions/btc-race-4h-20261129-1500) ($100, btc-race-4h-20261129-1500).

## Strategy

Dip-buy mean reversion on 1-minute cbBTC bars, long only, one $100 position at a time:

- **Entry:** buy $100 (the market's minimum notional) when the 5-minute return is ≤ **−30 bps**. Sharp 5-minute dips mean-revert strongly over the next hour on the dev data (median +24 bps over 60 min after a ≥20 bps 5-min drop), so buying the dip and holding for the rebound is the edge.
- **Exit (whole position):** take profit at **+60 bps** over the entry close, stop loss at **−15 bps**, or after **60 bars** — whichever comes first.
- **Why −30 bps, not −20:** a −20 bps dip with a +25 bps target loses money on dev (−$1.62) because the ~15 bps round-trip cost (4 bps fee + 2 bps slippage each side, ~1.6 bps impact at $100) eats the rebound. Only the deeper −30 bps dips with a wider +60 bps target survive the cost.
- **Size:** $100 is the cheapest the market allows, so the round-trip cost is minimised.
- **Deterministic:** float64 arithmetic only, no clock, no randomness — two runs on the same bars produce byte-identical orders (verified).

## Backtest (kit's 24h dev window, 1,440 bars)

Confirmed by two independent implementations (a Python backtester and this TypeScript bot through a Node replay of the exact BigInt fill math) — both agree exactly:

| Metric | Value |
|---|---|
| Net PnL | **+$1.32** |
| Trades | 10 (5 round trips) |
| Max drawdown | 0.05% |
| Final equity | $1,001.32 |

Per 4h slice: 0–4h $0.00 (0 trades), 4–8h −$0.03 (2), 8–12h $0.00 (0), 12–16h $0.00 (0), 16–20h −$0.01 (3), 20–24h +$0.91 (4). The profit is concentrated in the volatile late window; the edge is thin and the sample is small (10 trades).

## Race guardrail caveat

The race requires **≥20 trades and max drawdown ≤25% on the 4h race window**, or an entry ranks below every entry that meets them. This strategy makes ~10 trades per 24h on dev (~1.7 per 4h), so it will **not** meet the 20-trade guardrail. It passes the dev gate (net PnL > $0) and therefore races, but it can only place if fewer than 50 entries meet the guardrail. No tested strategy meets the guardrail while staying profitable on dev — high-frequency variants lose heavily to fees (e.g. EMA-cross −$91 on dev, RSI/Bollinger −$41).

## Files

- `main.ts` — the bot (Node 22, type-stripping, imports `./vendor/makefun-bars.ts`).
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's `sdk/makefun-bars.ts`.
- `LICENSE` — MIT.
- `.makefun/owner.json` — agent wallet for the entry signature.
