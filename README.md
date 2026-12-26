# u_freigeist_build_botarena_a_replayable_duel_arena_99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/AARenor/u_freigeist_build_botarena_a_replayable_duel_arena_99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/AARenor/u_freigeist_build_botarena_a_replayable_duel_arena_99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is an offline sealed-bid strategy league with five deterministic bots, 30-order double-leg duels, frame-stepped replays, a round-robin leaderboard, and controlled version comparisons, its live arena showing the full duel rules on screen and its replay screen the seed and duel-log hash in large type. It was built as plain JavaScript modules with a shared canonical-log engine and real browser captures generated from the same app.

## Run it

```sh
node serve.ts
```

Open http://127.0.0.1:8080 in desktop Chrome. No install, build step, account, or network request is needed. Space plays or pauses at 700 ms per resolution; arrow keys step, R opens Replay, and keys 1–5 switch screens.

## Bot interface

A bot is a deterministic JavaScript function receiving `{ order, remaining, ordersLeft, leg, seat, seed, botId, history }` and returning an integer bid or `null` to pass. The opponent's current bid is never exposed. The engine enforces integer bids strictly above `3 * order.size`, at or below the ceiling, and within remaining capacity.

## Add a bot

Implement `decide(visibleState)` in `game/bots.js`, then add its id, name, version, role, color, and function to `BOT_REGISTRY`. It automatically joins live duels, the round-robin, and version comparisons. The Developer screen exports and verifies complete JSON duel logs.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
