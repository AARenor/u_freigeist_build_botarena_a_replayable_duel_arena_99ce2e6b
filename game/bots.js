// BotInterface: decide(visibleState) returns an integer bid or null to pass.
// Visible state never contains the opponent's current bid: { order, remaining,
// ordersLeft, leg, seat, seed, botId, history }. Cost is order.size * 3.
import { hashString, seededRandom } from './rng.js';

const canBid = (s) => s.remaining >= s.order.size && s.order.ceiling > s.order.cost;
const clampBid = (s, bid) => Math.max(s.order.cost + 1, Math.min(s.order.ceiling, Math.round(bid)));

export function sprintBid(s) {
  return canBid(s) ? s.order.cost + 1 : null;
}

export function margeBid(s) {
  if (!canBid(s)) return null;
  const margin = Math.max(1, Math.floor((s.order.ceiling - s.order.cost) * 0.72));
  return clampBid(s, s.order.cost + margin);
}

export function taktikBid(s) {
  if (!canBid(s)) return null;
  const supply = s.remaining / Math.max(1, s.ordersLeft * 3.2);
  const late = s.ordersLeft <= 7 ? 0.18 : 0;
  const aggression = Math.max(0.08, Math.min(0.82, 0.62 - supply * 0.24 + late));
  return clampBid(s, s.order.cost + 1 + (s.order.ceiling - s.order.cost - 1) * aggression);
}

export function zufallFixBid(s) {
  if (!canBid(s)) return null;
  const random = seededRandom([s.seed, s.botId, s.leg, s.order.id].join(':'));
  if (random() < 0.12) return null;
  const span = s.order.ceiling - s.order.cost;
  return s.order.cost + 1 + Math.floor(random() * span);
}

// Version 1.1 keeps a larger late-game reserve and bids more selectively.
export function taktikNextBid(s) {
  if (!canBid(s)) return null;
  const reserve = Math.min(s.remaining, s.ordersLeft * 2.15);
  if (s.remaining - s.order.size < reserve && s.order.ceiling - s.order.cost > 7) return null;
  const scarcity = s.remaining / Math.max(1, s.ordersLeft * 2.6);
  const aggression = Math.max(0.04, Math.min(0.68, 0.34 + scarcity * 0.18 + (s.ordersLeft <= 5 ? 0.2 : 0)));
  const jitter = parseInt(hashString([s.seed, s.order.id, s.leg].join(':')), 16) % 3;
  return clampBid(s, s.order.cost + 1 + (s.order.ceiling - s.order.cost - 1) * aggression + jitter);
}

export const BOT_REGISTRY = Object.freeze([
  { id: 'sprint', name: 'Sprint', version: '1.0', role: 'Volume hunter', color: '#b7f34a', decide: sprintBid },
  { id: 'marge', name: 'Marge', version: '1.0', role: 'Margin maximizer', color: '#ffb454', decide: margeBid },
  { id: 'taktik', name: 'Taktik', version: '1.0', role: 'Capacity adapter', color: '#55d9ff', decide: taktikBid },
  { id: 'zufall', name: 'Zufall-fix', version: '1.0', role: 'Seeded wildcard', color: '#c69cff', decide: zufallFixBid },
  { id: 'taktik-next', name: 'Taktik Next', version: '1.1', role: 'Reserve-aware revision', color: '#ff6f91', decide: taktikNextBid },
]);

export function getBot(id) {
  const bot = BOT_REGISTRY.find((entry) => entry.id === id);
  if (!bot) throw new Error('Unknown bot: ' + id);
  return bot;
}
