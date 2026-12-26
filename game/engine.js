// Deterministic sealed-bid duel engine, replay log codec and league analytics.
import { BOT_REGISTRY, getBot } from './bots.js';
import { hashString, seededRandom } from './rng.js';

export const ORDER_COUNT = 30;
export const START_CAPACITY = 24;
export const UNIT_COST = 3;
export const TIE_RULE = 'Seat 0 wins equal valid bids; seats swap for leg 2.';

export function generateOrders(seed) {
  const random = seededRandom('orders:' + seed);
  return Array.from({ length: ORDER_COUNT }, (_, index) => {
    const size = 1 + Math.floor(random() * 5);
    const ceiling = 8 + Math.floor(random() * 21);
    return { id: index + 1, size, ceiling, cost: size * UNIT_COST };
  });
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().filter((key) => key !== 'hash')
      .map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function duelHash(log) {
  return hashString(canonical(log));
}

function invalidReason(raw, bid, state) {
  if (raw === null) return 'pass';
  if (!Number.isInteger(raw)) return 'non-integer bid';
  if (state.remaining < state.order.size) return 'not enough capacity';
  if (bid <= state.order.cost) return 'bid does not beat cost ' + state.order.cost;
  if (bid > state.order.ceiling) return 'bid above ceiling ' + state.order.ceiling;
  return '';
}

export function playDuel(botAId, botBId, seed) {
  const seedText = String(seed);
  const bots = [getBot(botAId), getBot(botBId)];
  const orders = generateOrders(seedText);
  const events = [];
  const totals = [0, 0];
  const orderWins = [0, 0];
  const history = [[], []];

  for (let leg = 0; leg < 2; leg++) {
    const lineups = leg === 0 ? [0, 1] : [1, 0];
    const remaining = [START_CAPACITY, START_CAPACITY];
    for (const order of orders) {
      const bids = [null, null];
      const valid = [false, false];
      const invalid = ['', ''];
      for (let seat = 0; seat < 2; seat++) {
        const botIndex = lineups[seat];
        const state = {
          order: { ...order }, remaining: remaining[seat],
          ordersLeft: ORDER_COUNT - order.id + 1, leg: leg + 1, seat,
          seed: seedText, botId: bots[botIndex].id, history: history[botIndex].slice(-8),
        };
        const raw = bots[botIndex].decide(state);
        const bid = Number.isInteger(raw) ? raw : null;
        bids[seat] = bid;
        invalid[seat] = invalidReason(raw, bid, state);
        valid[seat] = invalid[seat] === '';
      }

      let winnerSeat = -1;
      if (valid[0] || valid[1]) {
        if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? 0 : 1;
        else winnerSeat = valid[0] ? 0 : 1;
      }
      const winnerBot = winnerSeat < 0 ? null : lineups[winnerSeat];
      const profit = winnerSeat < 0 ? 0 : bids[winnerSeat] - order.cost;
      if (winnerSeat >= 0) {
        remaining[winnerSeat] -= order.size;
        totals[winnerBot] += profit;
        orderWins[winnerBot]++;
      }
      const winnerName = winnerBot === null ? 'No award' : bots[winnerBot].name;
      const reason = winnerSeat < 0
        ? 'No award: ' + invalid.map((text, seat) => bots[lineups[seat]].name + ' — ' + text).join('; ') + '.'
        : winnerName + ' wins at ' + bids[winnerSeat] + '; cost ' + order.cost + '; margin +' + profit +
          (valid[0] && valid[1] && bids[0] === bids[1] ? '; equal bids resolved by seat 0 priority.' : '.');
      const event = {
        leg: leg + 1, order: order.id, size: order.size, ceiling: order.ceiling, cost: order.cost,
        lineups, bids, valid, invalid, winnerSeat, winnerBot, profit,
        remaining: [...remaining], totals: [...totals], reason,
      };
      events.push(event);
      for (let seat = 0; seat < 2; seat++) {
        const botIndex = lineups[seat];
        history[botIndex].push({ leg: leg + 1, order: order.id, bid: bids[seat], valid: valid[seat], won: winnerBot === botIndex });
      }
    }
  }

  const log = {
    format: 'botarena-duel-v1', seed: seedText, bots: [botAId, botBId], orders, events,
    totals, orderWins, winner: totals[0] === totals[1] ? null : (totals[0] > totals[1] ? 0 : 1),
    draw: totals[0] === totals[1], tieRule: TIE_RULE,
  };
  return { ...log, hash: duelHash(log) };
}

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLog(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel-v1' || !Array.isArray(log.orders) || log.orders.length !== ORDER_COUNT ||
      !Array.isArray(log.events) || log.events.length !== ORDER_COUNT * 2 || !Array.isArray(log.bots) || log.bots.length !== 2) {
    throw new Error('Expected a BotArena v1 log with 30 orders and 60 events.');
  }
  getBot(log.bots[0]);
  getBot(log.bots[1]);
  const hash = duelHash(log);
  if (log.hash && log.hash !== hash) throw new Error('Log hash mismatch: import was not accepted.');
  return { ...log, hash };
}

function emptyStanding(id) {
  return { id, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, duels: 0, average: 0 };
}

function addResult(standing, log, side) {
  standing.duels++;
  standing.scoreSum += log.totals[side];
  if (log.draw) { standing.draws++; standing.points++; }
  else if (log.winner === side) { standing.wins++; standing.points += 3; }
  else standing.losses++;
  standing.average = standing.scoreSum / standing.duels;
}

export function runLeaderboard(seed) {
  const standings = new Map(BOT_REGISTRY.map((bot) => [bot.id, emptyStanding(bot.id)]));
  const duels = [];
  for (let a = 0; a < BOT_REGISTRY.length; a++) {
    for (let b = 0; b < BOT_REGISTRY.length; b++) {
      if (a === b) continue;
      const log = playDuel(BOT_REGISTRY[a].id, BOT_REGISTRY[b].id, seed);
      duels.push(log);
      addResult(standings.get(log.bots[0]), log, 0);
      addResult(standings.get(log.bots[1]), log, 1);
    }
  }
  const rows = [...standings.values()].sort((a, b) => b.points - a.points || b.average - a.average || a.id.localeCompare(b.id));
  return { rows, duels };
}

function comparisonSeed(seed, offset) {
  const text = String(seed);
  return /^-?[0-9]+$/.test(text) ? String(Number(text) + offset) : text + '-' + ['A', 'B', 'C'][offset];
}

export function compareVersions(xId, yId, seed) {
  getBot(xId); getBot(yId);
  if (xId === yId) throw new Error('Choose two different versions.');
  const opponents = BOT_REGISTRY.filter((bot) => bot.id !== xId && bot.id !== yId).map((bot) => bot.id);
  const seeds = [0, 1, 2].map((offset) => comparisonSeed(seed, offset));
  const x = emptyStanding(xId);
  const y = emptyStanding(yId);
  const changes = [];
  const perOpponent = opponents.map((opponent) => ({ opponent, xPoints: 0, yPoints: 0, xScore: 0, yScore: 0, xWins: 0, yWins: 0 }));

  opponents.forEach((opponent, opponentIndex) => {
    seeds.forEach((duelSeed) => {
      const xLog = playDuel(xId, opponent, duelSeed);
      const yLog = playDuel(yId, opponent, duelSeed);
      addResult(x, xLog, 0); addResult(y, yLog, 0);
      const row = perOpponent[opponentIndex];
      row.xPoints += logPoints(xLog, 0); row.yPoints += logPoints(yLog, 0);
      row.xScore += xLog.totals[0]; row.yScore += yLog.totals[0];
      row.xWins += !xLog.draw && xLog.winner === 0 ? 1 : 0;
      row.yWins += !yLog.draw && yLog.winner === 0 ? 1 : 0;
      xLog.events.forEach((xe, index) => {
        const ye = yLog.events[index];
        const xProfit = xe.winnerBot === 0 ? xe.profit : 0;
        const yProfit = ye.winnerBot === 0 ? ye.profit : 0;
        if (xe.winnerBot !== ye.winnerBot || xProfit !== yProfit) {
          changes.push({
            seed: duelSeed, opponent, leg: xe.leg, order: xe.order,
            x: outcome(xe, xId, opponent), y: outcome(ye, yId, opponent), xProfit, yProfit,
          });
        }
      });
    });
  });
  perOpponent.forEach((row) => { row.xAverage = row.xScore / seeds.length; row.yAverage = row.yScore / seeds.length; });
  return { xId, yId, seed: String(seed), opponents, seeds, x, y, perOpponent, changes };
}

function logPoints(log, side) {
  return log.draw ? 1 : (log.winner === side ? 3 : 0);
}

function outcome(event, versionId, opponentId) {
  if (event.winnerBot === null) return 'No award';
  return event.winnerBot === 0 ? versionId + ' +' + event.profit : opponentId + ' wins';
}
