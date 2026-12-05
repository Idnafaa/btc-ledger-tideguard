# btc-ledger-tideguard

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Idnafaa/btc-ledger-tideguard/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Idnafaa/btc-ledger-tideguard/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Tideguard Rotation, entered in make.fun's [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4). The bot paper-trades ETH, SOL and RAY against a 1 BTC starting balance on 15-minute candles, and the score is the BTC it finishes with times one minus its worst drawdown — so it treats BTC as home and only risks it inside a confirmed uptrend against BTC (close above a rising 96-candle average), entering on pullbacks that turn back up or on momentum bursts, at most two assets at a third of holdings each. Exits are defensive: a hard stop, a trailing give-back from the best close since entry, a far take-profit, and a portfolio brake that flattens everything when total holdings slip 1% under their peak. It keeps an exact integer ledger of its own account, mirroring the replay's fill and fee arithmetic.

## Run it

```sh
node main.ts
```

It reads one JSON candle per line on stdin and writes one JSON decision per line on stdout.

---

<sub>Entered on [make.fun](https://make.fun/?ref=01tnmm85&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
