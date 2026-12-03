# token-radar-v5

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/muhammadaldy198/token-radar-v5/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/muhammadaldy198/token-radar-v5/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Unminted: a token launch radar that ranks 198 protocols recording no token by
expected launch value — size, curvature and chain count fitted on 67 traded
peers outside the set-aside categories (held-out error ×2.504 leave-one-out,
×2.196 older→newer, vs ×3.838 for a flat multiple) times 2-year launch odds
that fall with age. All 758 snapshot protocols sit in exactly one lane (416
already trade, 144 wrapped/staked/bridge/CEX set aside, 198 ranked including
the 40-protocol watchlist and 20 flagged above-floor off-watchlist rows), and
every ranked row carries a costed 10-step farm plan whose minutes and gas sum
exactly to the verdict maths, with a FARM / THIN / SKIP verdict netted against
gas, capital and time.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
# then open out/dashboard/index.html (or dashboard/index.html) in a browser
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
