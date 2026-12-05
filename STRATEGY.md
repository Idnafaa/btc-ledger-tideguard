# Tideguard Rotation — strategy note

## Objective

BTC is home. The bot starts with 1 BTC and may rotate part of it into
ETH, SOL or RAY, but the aim is simply to finish the window holding the
most BTC possible. The score makes drawdown just as important as the
final balance: score = final BTC × (1 − worst drawdown), measured on
the step-close equity curve. A strategy that gains a little while
giving back a lot therefore loses to one that gains a little and
protects it, so this bot trades rarely, small, and only when the odds
look clearly favourable. Pure holding would score 1.0 but makes no
trade of its own, which the rules rank below every trading entry, so
at least one genuine filled trade is required — the rest is defence.

## Regime filter

An alt is only ever a candidate when it is in a confirmed uptrend
against BTC. Concretely, its latest close must sit above its 96-candle
(24-hour) moving average, and that average itself must be rising
compared with a few candles earlier. If either test fails, the asset
is ignored for entries no matter how tempting a dip looks: buying a
falling asset against BTC was the single biggest source of losses in
tuning, because a cheap price in a downtrend usually keeps getting
cheaper while fees are paid on the way in and out.

## Entry triggers

Within a confirmed uptrend, a buy needs one of two triggers:

- **Pullback resumption** — the price has pulled back at least 3% from
  its highest close of the last 48 candles, and the latest candle
  closes up again, suggesting the dip is ending rather than starting.
- **Momentum burst** — a strong upward move over the recent candles
  that carries the price decisively through its short-term range,
  signalling the uptrend is accelerating rather than stalling.

Both triggers exist to avoid the middle ground: no chasing the first
green candle, and no catching a falling knife.

## Sizing

Each entry risks a fixed slice: 33% of total holdings, expressed as
the whole-number percent the protocol requires. At most two alt
positions may be open at once, so a single bad asset can never drag
the whole portfolio, and at least a third of the equity always stays
in BTC. Buys that would exceed the available BTC balance after
pending orders are skipped rather than shrunk.

## Exits and risk brakes

Every position carries several independent ways out, checked on each
candle in this spirit — capital protection first:

- **Hard stop:** exit in full if the position falls 3% below its
  average entry price.
- **Trailing give-back:** once in profit, exit if the price falls 3%
  back from the best close seen since entry, locking in the move.
- **Take-profit:** exit in full at a 15% gain, banking an outsized
  run instead of hoping it extends.
- **Portfolio drawdown brake:** if total equity falls 1% below its
  running peak, all positions are closed and new entries pause for
  48 steps (12 hours). This brake was the tuning change that cut the
  dev-window drawdown from 1.67% to 1.19% without giving up much
  upside in simulated rising windows.
- **End of window:** in the last 6 steps everything is closed out, so
  the final balance is realised in BTC rather than left exposed to a
  last-candle swing in an alt.

## Self-ledger

The bot keeps an exact integer self-ledger that mirrors the replay's
own accounting, so its picture of equity, positions and pending orders
never drifts from what the grader will compute. Balances and prices
are tracked in integer pBTC throughout — no floating point is allowed
to decide a trade. For each decision the ledger reproduces the fill
rules precisely: orders fill at the next candle's open of that asset,
in the order the decisions were issued; a buy spends
floor(holdings × pct / 100) and is rejected if that spend exceeds the
BTC balance minus spends already pending; the 0.3% fee (30 bps) is
deducted on every fill, buys and sells alike; and a sell of the full
position closes it completely. Equity is marked at each step close
from these ledger balances, which is also how the bot tracks its
running peak for the drawdown brake. Because the ledger is exact and
the logic deterministic, two runs over the same candles produce
identical decisions.

## Local dev result

Verified with the kit's local grader on the frozen dev window
(288 steps, 1–4 Dec 2026): score 0.98175 BTC (981,754,407,236 pBTC),
final BTC 0.99361, worst drawdown 1.19% (11,928 ppm), 4 filled trades
(SOL and RAY, two each), no rejected decisions, both grading runs
identical — the at-least-one-trade bar is met.
