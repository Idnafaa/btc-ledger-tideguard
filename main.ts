// Tideguard Rotation — a BTC-ledger bot for ETH, SOL and RAY quoted in BTC.
//
// Idea: BTC is the home currency and the score is final BTC times one minus the worst
// drawdown, so an alt position has to earn its place. The bot only risks BTC when an
// asset is in a confirmed uptrend against BTC (its close sits above a rising 96-candle
// moving average). Inside such a regime it enters on either a pullback that turns back
// up or a fresh burst of momentum, sized at a third of total holdings, at most two
// assets at once. Exits are defensive: a hard stop, a wide trailing give-back from the
// best close since entry, a far take-profit that banks a big run, and a portfolio brake
// that flattens everything and pauses entries when total holdings slip 1% under
// their peak. Near the end of the 288-step window it closes out so the exit price is
// one it chose, not the forced final liquidation.
//
// The bot keeps an exact integer ledger of its own account (pBTC and 1e-12 asset
// units, BigInt throughout) mirroring the replay's arithmetic: orders decided on a
// line fill at the next candle's open, buys reserve their spend against the BTC
// balance until they fill, and total holdings mark every position at its latest
// close. Signal maths (averages, ratios) uses plain numbers on the same closes.
//
// Protocol: one JSON candle per stdin line, one JSON decision per line out:
//   {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
// with N a whole number from 20 to 100. Anything unreadable is answered with a hold.

const STEP_MS = 15 * 60_000;
const TOTAL_STEPS = 288;
const FEE_NUM = 9970n; // 1 - 0.3% fee, over 10000
const FEE_DEN = 10000n;
const UNIT = 1_000_000_000_000n; // 1e12: pBTC per BTC and sub-units per asset unit

// Strategy constants, tuned on the practice window plus synthetic bull/chop/bear
// regimes for robustness rather than fitted to the practice window alone.
const REGIME_MA = 96; // candles in the trend average (24 h)
const REGIME_RISE_LB = 8; // the average must be higher than this many candles ago
const DIP_LB = 48; // pullback lookback (12 h)
const DIP_DEPTH = 0.03; // pullback depth from the lookback high that arms an entry
const MOM_MA = 32; // short average the momentum entry must sit above
const MOM_LB = 8; // momentum lookback (2 h)
const MOM_THR = 0.004; // minimum rise over the lookback for a momentum entry
const BUY_PCT = 33; // percent of total holdings per entry
const MAX_POS = 2; // most assets held at once
const TRAIL = 0.03; // sell when the close gives back this much from its peak since entry
const STOP = 0.03; // hard stop under the average entry price
const TAKE_PROFIT = 0.15; // bank the position once it is up this much
const BRAKE_DD = 0.01; // portfolio brake: drawdown from peak holdings that flattens all
const BRAKE_PAUSE = 48; // steps entries stay off after the brake trips
const EXIT_TAIL = 6; // steps before the end from which everything is closed

const HOLD = { action: 'hold' } as const;

interface AssetState {
  closes: number[]; // every close seen, as a plain number (pBTC)
  qty: bigint; // position size in 1e-12 units
  entryPx: number; // volume-weighted average fill price (pBTC) of the open position
  peakPx: number; // highest close since the position was opened
  pending: { side: 'buy' | 'sell'; t: number; spend: bigint; sellQty: bigint } | null;
}

const assets = new Map<string, AssetState>();
let btc: bigint = UNIT; // the starting 1 BTC, in pBTC
let latestClose = new Map<string, bigint>();
let eqPeak: bigint = UNIT;
let brakeUntilStep = -1;
let stepNow = -1;
let lastT = -1;

function stateOf(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], qty: 0n, entryPx: 0, peakPx: 0, pending: null };
    assets.set(asset, s);
  }
  return s;
}

/** Total holdings E: BTC balance plus every position at its latest close, no fee. */
function totalHoldings(): bigint {
  let e = btc;
  for (const [name, s] of assets) {
    if (s.qty > 0n) {
      const p = latestClose.get(name);
      if (p !== undefined) e += (s.qty * p) / UNIT;
    }
  }
  return e;
}

/** Spend reserved by buys that have been decided but have not filled yet. */
function reservedSpends(): bigint {
  let r = 0n;
  for (const s of assets.values()) if (s.pending !== null && s.pending.side === 'buy') r += s.pending.spend;
  return r;
}

function heldCount(): number {
  let n = 0;
  for (const s of assets.values()) {
    if (s.qty > 0n) n += 1;
    else if (s.pending !== null && s.pending.side === 'buy') n += 1;
  }
  return n;
}

/** Settle the pending order of one asset against the candle that just arrived. */
function settle(s: AssetState, t: number, open: bigint) {
  const p = s.pending;
  s.pending = null;
  if (p === null || t !== p.t + STEP_MS) return; // no candle at the next step: rejected
  if (p.side === 'buy') {
    if (p.spend > btc) return; // insufficient BTC at the fill: rejected
    const qty = ((p.spend * FEE_NUM) / FEE_DEN) * UNIT / open;
    if (qty <= 0n) return;
    const oldVal = s.entryPx * Number(s.qty);
    s.qty += qty;
    s.entryPx = s.qty > 0n ? (oldVal + Number(open) * Number(qty)) / Number(s.qty) : Number(open);
    if (s.peakPx === 0) s.peakPx = Number(open);
    btc -= p.spend;
  } else {
    const q = p.sellQty < s.qty ? p.sellQty : s.qty;
    if (q <= 0n) return;
    btc += ((q * open) / UNIT) * FEE_NUM / FEE_DEN;
    s.qty -= q;
    if (s.qty === 0n) {
      s.entryPx = 0;
      s.peakPx = 0;
    }
  }
}

function mean(xs: number[]): number {
  let a = 0;
  for (const x of xs) a += x;
  return a / xs.length;
}

/** The decision for one candle line. */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  const tt = t as number;
  if (tt !== lastT) {
    lastT = tt;
    stepNow += 1;
  }
  const s = stateOf(asset);
  const openB = BigInt(open);
  const closeB = BigInt(close);
  settle(s, tt, openB);
  latestClose.set(asset, closeB);
  const px = Number(closeB);
  const prevPx = s.closes.length > 0 ? s.closes[s.closes.length - 1] : px;
  s.closes.push(px);

  const E = totalHoldings();
  if (E > eqPeak) eqPeak = E;
  const braked = E * 1000n < eqPeak * BigInt(Math.round((1 - BRAKE_DD) * 1000));
  if (braked && brakeUntilStep < stepNow) brakeUntilStep = stepNow + BRAKE_PAUSE;

  const held = s.qty > 0n;

  // Tail of the window: close everything so the exit is ours.
  if (stepNow >= TOTAL_STEPS - EXIT_TAIL) {
    if (held) {
      const sellQty = s.qty;
      s.pending = { side: 'sell', t: tt, spend: 0n, sellQty };
      return { action: 'sell', pct: 100 };
    }
    return HOLD;
  }

  if (held) {
    if (px > s.peakPx) s.peakPx = px;
    const stopHit = px <= s.entryPx * (1 - STOP);
    const trailHit = s.peakPx > 0 && px <= s.peakPx * (1 - TRAIL);
    const bankHit = px >= s.entryPx * (1 + TAKE_PROFIT);
    if (braked || stopHit || trailHit || bankHit) {
      s.pending = { side: 'sell', t: tt, spend: 0n, sellQty: s.qty };
      return { action: 'sell', pct: 100 };
    }
    return HOLD;
  }

  // Entries: only inside a confirmed uptrend against BTC, only with the brake off.
  if (stepNow <= brakeUntilStep || braked) return HOLD;
  if (heldCount() >= MAX_POS) return HOLD;
  const h = s.closes;
  if (h.length < REGIME_MA + REGIME_RISE_LB) return HOLD;
  const maNow = mean(h.slice(h.length - REGIME_MA));
  const maPrev = mean(h.slice(h.length - REGIME_MA - REGIME_RISE_LB, h.length - REGIME_RISE_LB));
  if (!(px > maNow && maNow > maPrev)) return HOLD;

  let buy = false;
  if (h.length >= DIP_LB) {
    let hi = 0;
    for (let i = h.length - DIP_LB; i < h.length; i++) if (h[i] > hi) hi = h[i];
    if (px <= hi * (1 - DIP_DEPTH) && px > prevPx) buy = true; // pullback turning back up
  }
  if (!buy && h.length > MOM_LB) {
    const shortMa = mean(h.slice(h.length - MOM_MA));
    if (px > shortMa && px / h[h.length - 1 - MOM_LB] - 1 > MOM_THR) buy = true; // momentum burst
  }
  if (!buy) return HOLD;

  const spend = (E * BigInt(BUY_PCT)) / 100n;
  if (spend <= 0n || spend > btc - reservedSpends()) return HOLD;
  s.pending = { side: 'buy', t: tt, spend, sellQty: 0n };
  return { action: 'buy', pct: BUY_PCT };
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
