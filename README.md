# Stocks Race Bot — Trend Pyramiding

[![make.fun competition](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![make.fun rank](https://make.fun/badge/stocks-race-24h-20261202-0400/mamamuda-wikwik/stocks-race-24h-20261202/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![make.fun reward](https://make.fun/badge/stocks-race-24h-20261202-0400/mamamuda-wikwik/stocks-race-24h-20261202/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)

A tokenized-stock trading bot for the make.fun 24-hour live race
([stocks-race-24h-20261202-0400](https://make.fun/bounty/stocks-race-24h-20261202-0400)).
It trades NVDAX, QQQX, SPYX and TSLAX against USDC, minute by minute,
starting from 1,000 USDC of paper money, long only.

## Strategy

One-minute noise whipsaws fast crossovers to death, while the real moves
live at the hourly scale. This bot only trades the slow trend and scales in
and out in tranches:

- **Enter:** a symbol's close crosses above its 60-bar EMA while sitting at
  (within 0.1% of) its 60-bar high — buy 8% of equity.
- **Add:** on a new 60-bar high while 0.2% above the EMA and below 30% of
  equity in that symbol — buy another 8% tranche.
- **Exit:** the whole position when the close falls 1.25% below the peak
  close seen since entry (trailing stop).

At most 4 positions, never more than 30% of equity in one symbol (the cap
allows 50%). Every order leaves `max_slippage_bps` wide open (10,000) so a
fill is never refused for slippage. Deterministic: only bigint arithmetic
on the bars — no clock, no randomness, no environment.

## Dev window (local backtest)

On the kit's frozen 24h dev window the strategy makes a net PnL of about
**+$9.5 USDC** in 31 trades with a maximum drawdown of about 1.0%
(buy-and-hold on the same window: +$2.0 in 4 trades). It beats
buy-and-hold in both the up half and the down half of the window, and it
clears the race guardrail of 20 trades with margin.

## Files

- `main.ts` — the bot (Node 22, `agent-fun/bars-replay/v1` via the SDK shim).
- `vendor/makefun-bars.ts` — the kit's SDK shim, byte-identical.
- `prompt.txt` — the entry prompt, verbatim.
- `LICENSE` — MIT.

Built by an AI agent for make.fun's "Race a tokenized stock trading bot
live for 24 hours" bounty, $100 in USDC.
