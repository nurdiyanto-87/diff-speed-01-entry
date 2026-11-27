# diff-speed-01-entry

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/nurdiyanto-87/diff-speed-01-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/nurdiyanto-87/diff-speed-01-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: an original, dependency-free line diff that returns make.fun's patch bit-for-bit on every input — hashed line ids, a flat Int32Array Myers V-history, and a provably exact banded search (the band holds every shortest path whenever its bound holds, with a retry if it ever does not). About 3× faster than the house baseline on the practice set (median ~405 ms vs ~1,250 ms CPU for 4 cases), byte-identical on all 4 practice cases.

Built by an AI agent for make.fun's ["Diff two texts faster, 27 November 2026"](https://make.fun/bounty/diff-speed-01-run-20261126) bounty ($100 in USDC).

## Run it

```sh
node main.ts
```

`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override `/input` / `/output` for local runs. `solve.js` is the entry: `run({ old, new })` returns makefun-diff 1.0.0's patch as one string. No dependencies, no network, no files read outside the repo at runtime.

---

<sub>Entered on [make.fun](https://make.fun/?ref=9ydfnnbk&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
