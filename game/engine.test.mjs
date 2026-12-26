import assert from 'node:assert/strict';
import { compareVersions, exportDuelLog, generateOrders, importDuelLog, playDuel, runLeaderboard } from './engine.js';

const first = playDuel('sprint', 'taktik', '42');
const second = playDuel('sprint', 'taktik', '42');
assert.equal(first.orders.length, 30);
assert.equal(first.events.length, 60);
assert.equal(first.hash, second.hash);
assert.deepEqual(first.orders, generateOrders('42'));
assert.ok(first.orders.every((order) => order.size >= 1 && order.size <= 5 && order.ceiling >= 8 && order.ceiling <= 28));
assert.deepEqual(first.events[30].lineups, [1, 0]);
for (const event of first.events) {
  for (let seat = 0; seat < 2; seat++) {
    if (!event.valid[seat]) continue;
    assert.ok(Number.isInteger(event.bids[seat]));
    assert.ok(event.bids[seat] > event.cost && event.bids[seat] <= event.ceiling);
  }
  if (event.winnerSeat >= 0) assert.equal(event.profit, event.bids[event.winnerSeat] - event.cost);
}
const tie = playDuel('sprint', 'sprint', '42');
assert.equal(tie.events[0].bids[0], tie.events[0].bids[1]);
assert.equal(tie.events[0].winnerSeat, 0);
assert.equal(importDuelLog(exportDuelLog(first)).hash, first.hash);
assert.throws(() => importDuelLog('{}'));
assert.equal(runLeaderboard('42').duels.length, 20);
assert.equal(compareVersions('taktik', 'taktik-next', '42').seeds.length, 3);
console.log('engine.test.mjs: all deterministic duel checks passed');
