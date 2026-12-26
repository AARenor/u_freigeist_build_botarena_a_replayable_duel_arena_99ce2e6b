import { BOT_REGISTRY, getBot } from './bots.js';
import {
  ORDER_COUNT, START_CAPACITY, TIE_RULE, playDuel, exportDuelLog, importDuelLog,
  runLeaderboard, compareVersions,
} from './engine.js';

const view = document.querySelector('#view');
const footerStatus = document.querySelector('#footer-status');
const params = new URLSearchParams(location.search);
const state = {
  tab: 'arena', seed: params.get('seed') || '42', botA: 'sprint', botB: 'taktik',
  duel: null, replayLog: null, cursor: 0, playing: false, timer: null,
  versionX: 'taktik', versionY: 'taktik-next', board: null, boardKey: '',
  comparison: null, comparisonKey: '', ioText: '', ioStatus: '',
};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const pad = (value) => String(value).padStart(2, '0');
const fixed = (value) => Number(value).toFixed(1);
const signed = (value) => (value >= 0 ? '+' : '') + fixed(value);
const botOptions = (selected) => BOT_REGISTRY.map((bot) => '<option value="' + bot.id + '"' + (bot.id === selected ? ' selected' : '') + '>' + esc(bot.name + ' v' + bot.version) + '</option>').join('');
const seedField = () => '<div class="field"><label for="seed-input">Duel seed</label><input id="seed-input" value="' + esc(state.seed) + '" maxlength="40" spellcheck="false"></div>';
const head = (eyebrow, title, subtitle, meta = '') => '<section class="view-head"><div><div class="eyebrow">' + esc(eyebrow) + '</div><h1>' + esc(title) + '</h1><p class="subtitle">' + esc(subtitle) + '</p></div><div class="head-meta">' + meta + '</div></section>';

function stopPlay() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.playing = false;
}

function newDuel() {
  stopPlay();
  state.duel = playDuel(state.botA, state.botB, state.seed);
  state.replayLog = null;
  state.cursor = 0;
}

function runningWins(log, cursor) {
  const wins = [0, 0];
  log.events.slice(0, cursor).forEach((event) => { if (event.winnerBot !== null) wins[event.winnerBot]++; });
  return wins;
}

function scoreCard(log, botIndex, latest, wins) {
  const bot = getBot(log.bots[botIndex]);
  const seat = latest ? latest.lineups.indexOf(botIndex) : botIndex;
  const capacity = latest ? latest.remaining[seat] : START_CAPACITY;
  const score = latest ? latest.totals[botIndex] : 0;
  const won = latest && latest.winnerBot === botIndex;
  return '<article class="bot-card' + (won ? ' winner' : '') + '" style="--bot:' + bot.color + '">' +
    '<div class="bot-top"><span class="bot-dot"></span><span class="bot-name">' + esc(bot.name) + '</span><span class="bot-role">' + esc(bot.role) + '</span><span class="bot-version">v' + esc(bot.version) + ' · ' + wins[botIndex] + ' ORDERS</span></div>' +
    '<div class="bot-numbers"><div class="score"><small>Running score</small>' + score + ' PTS</div>' +
    '<div class="capacity-number"><small>Capacity left</small>' + capacity + ' / ' + START_CAPACITY + '</div>' +
    '<div class="capacity-track"><div class="capacity-fill" style="width:' + (capacity / START_CAPACITY * 100) + '%"></div></div></div></article>';
}

function bidCard(log, botIndex, event, resolved) {
  const bot = getBot(log.bots[botIndex]);
  const seat = event.lineups.indexOf(botIndex);
  const bid = event.bids[seat];
  const valid = event.valid[seat];
  const winner = event.winnerBot === botIndex;
  const value = resolved ? (bid === null ? 'PASS' : bid) : '•••';
  const note = !resolved ? 'Hidden until both bots commit'
    : valid ? (winner ? 'WINNER · margin +' + event.profit : 'Valid bid · lowest bid takes order') : esc(event.invalid[seat]);
  return '<div class="bid-card' + (winner ? ' winner' : '') + (resolved && !valid ? ' invalid' : '') + '" style="--bot:' + bot.color + '">' +
    '<div class="bid-label"><span>' + esc(bot.name) + ' · seat ' + seat + '</span><span>' + (resolved ? (valid ? 'VALID' : 'INVALID') : 'SEALED') + '</span></div>' +
    '<div class="bid-value">' + esc(value) + ' <small>' + (resolved && bid !== null ? 'PTS' : '') + '</small></div><div class="bid-note">' + note + '</div></div>';
}

function timeline(log) {
  const ticks = log.events.map((event, index) => {
    const classes = ['tick', index < state.cursor ? 'resolved' : '', index === state.cursor - 1 ? 'current' : '', event.winnerBot === null ? 'no-award' : ''].filter(Boolean).join(' ');
    return '<button class="' + classes + '" data-cursor="' + (index + 1) + '" title="Leg ' + event.leg + ', order ' + event.order + ': ' + esc(event.reason) + '" aria-label="Step to leg ' + event.leg + ' order ' + event.order + '"></button>';
  }).join('');
  const labels = log.events.map((event) => '<span>' + event.leg + '.' + pad(event.order) + '</span>').join('');
  return '<section class="panel timeline"><div class="timeline-head"><span>DECISION TIMELINE · LEG 1 + LEG 2</span><span>' + state.cursor + ' / 60 RESOLUTIONS</span></div><div class="timeline-grid">' + ticks + '</div><div class="timeline-labels">' + labels + '</div>' +
    '<div class="keyboard"><kbd>Space</kbd> play / pause · <kbd>←</kbd> <kbd>→</kbd> step · <kbd>R</kbd> replay · <kbd>1–5</kbd> screens · click any tick to inspect</div></section>';
}

function renderArena() {
  const log = state.duel;
  const latest = state.cursor > 0 ? log.events[state.cursor - 1] : null;
  const display = latest || log.events[0];
  const resolved = Boolean(latest);
  const wins = runningWins(log, state.cursor);
  const final = state.cursor === log.events.length;
  const meta = '<span class="pill arena-provenance">SEED <strong>' + esc(log.seed) + '</strong></span><span class="pill arena-provenance">LOG HASH <strong>' + esc(log.hash) + '</strong></span>';
  let html = head('Live duel // autonomous strategies', 'Every bid leaves a receipt.', 'Watch 30 delivery orders played twice with seats swapped. Lowest valid bid wins; seat 0 breaks ties; margin is bid minus cost.', meta);
  html += '<section class="provenance-banner"><div class="prov-cell"><span class="prov-label">Duel seed — reproduces every bid</span><strong class="prov-value">' + esc(log.seed) + '</strong></div><div class="prov-cell"><span class="prov-label">Duel-log hash — FNV-1a of the full log</span><strong class="prov-value prov-hash">' + esc(log.hash) + '</strong></div><div class="prov-cell prov-rule"><span class="prov-label">Determinism</span><strong class="prov-small">same seed + same bots = same log, every run</strong></div></section>';
  html += '<div class="rules-strip"><div class="rule-item"><span class="rule-num">30</span><span class="rule-txt">delivery orders<small>1–5 units each · ceiling 8–28 pts</small></span></div><div class="rule-item"><span class="rule-num">24</span><span class="rule-txt">capacity units<small>per bot, per leg · cost 3 pts/unit</small></span></div><div class="rule-item"><span class="rule-num">2×</span><span class="rule-txt">legs, seats swapped<small>same orders both legs · higher total wins</small></span></div><div class="rule-item"><span class="rule-num">↓</span><span class="rule-txt">lowest valid bid wins<small>bid &gt; cost · bid ≤ ceiling · seat 0 breaks ties</small></span></div><div class="rule-item"><span class="rule-num">=</span><span class="rule-txt">margin = bid − cost<small>winner spends capacity · earns the margin</small></span></div></div>';
  html += '<div class="toolbar"><div class="field"><label for="bot-a">Bot A</label><select id="bot-a">' + botOptions(state.botA) + '</select></div>' +
    '<div class="field"><label for="bot-b">Bot B</label><select id="bot-b">' + botOptions(state.botB) + '</select></div>' + seedField() +
    '<button class="btn" data-action="new-duel">New duel</button><span class="toolbar-spacer"></span>' +
    '<button class="btn" data-action="step-back"' + (state.cursor === 0 ? ' disabled' : '') + '>← Back</button>' +
    '<button class="btn primary" data-action="toggle-play">' + (state.playing ? 'Pause' : (final ? 'Run again' : 'Play · 700 ms')) + '</button>' +
    '<button class="btn" data-action="step-forward"' + (final ? ' disabled' : '') + '>Step →</button>' +
    '<button class="btn cyan" data-action="open-replay">Replay</button></div>';
  html += arenaStatus(log, latest, final);
  html += '<div class="score-grid">' + scoreCard(log, 0, latest, wins) + '<div class="versus">VS</div>' + scoreCard(log, 1, latest, wins) + '</div>';
  html += '<div class="arena-grid"><section class="panel order-panel"><div class="panel-head"><h3>' + (final ? 'Duel complete' : 'Order resolution') + '</h3><span>LEG ' + display.leg + ' / 2 · ' + (resolved ? 'RESOLVED' : 'BIDS SEALED') + '</span></div><div class="order-body">' +
    '<div class="order-title"><span class="order-num">#' + pad(display.order) + '</span><div class="order-facts"><span class="fact">SIZE <strong>' + display.size + '</strong></span><span class="fact">CEILING <strong>' + display.ceiling + '</strong></span><span class="fact">COST <strong>' + display.cost + '</strong></span><span class="fact">ORDERS LEFT <strong>' + (ORDER_COUNT - display.order + 1) + '</strong></span></div>' +
    '<span class="popup">' + (resolved ? (display.winnerBot === null ? 'NO AWARD' : '+' + display.profit + ' PTS') : 'SEALED') + '</span></div>' +
    '<div class="bid-grid">' + bidCard(log, 0, display, resolved) + bidCard(log, 1, display, resolved) + '</div>' +
    '<div class="reason">' + esc(resolved ? display.reason : 'Both bots see size, ceiling and their own remaining capacity. Current bids stay hidden until both commit.') + (final ? ' Final: ' + finalText(log) : '') + '</div></div></section>' +
    '<section class="panel tape-panel"><div class="panel-head"><h3>Decision tape</h3><span>NEWEST FIRST</span></div><div class="tape-list">' + tapeRows(log) + '</div></section></div>';
  html += timeline(log);
  return html;
}

function arenaStatus(log, latest, final) {
  const leg = latest ? latest.leg : 1;
  const legTotals = [0, 0];
  log.events.slice(0, state.cursor).filter((event) => event.leg === leg).forEach((event) => {
    if (event.winnerBot !== null) legTotals[event.winnerBot] += event.profit;
  });
  const impact = latest ? (latest.winnerBot === null ? 'NO AWARD' : '+' + latest.profit + ' PTS') : 'BIDS SEALED';
  const headline = final ? finalText(log) : (latest ? latest.reason : 'Both bots are choosing from the same public order.');
  return '<section class="impact-banner' + (final ? ' final' : '') + '">' +
    '<div class="impact-copy"><span class="impact-kicker">' + (final ? 'WIN STATE · DUEL COMPLETE' : 'LIVE BID IMPACT · LEG ' + leg) + '</span><strong>' + esc(headline) + '</strong></div>' +
    '<div class="impact-number">' + esc(impact) + '</div>' +
    '<div class="impact-meta"><span>LEG ' + leg + ' SCORE</span><strong>' + legTotals[0] + ' – ' + legTotals[1] + ' PTS</strong><small>' + (final ? 'Open the replay to audit all 60 resolutions.' : 'Next resolution in 700 ms · margin = bid − cost') + '</small></div>' +
    (final ? '<button class="btn primary" data-action="open-replay">Inspect replay →</button>' : '') + '</section>';
}

function developerStrip() {
  return '<div class="developer-strip"><strong>DEVELOPER API</strong><span><code>decide(visibleState)</code> → integer bid or <code>null</code></span><span><code>exportDuelLog(log)</code> / <code>importDuelLog(json)</code></span><span>deterministic · offline · hash-verified</span></div>';
}

function finalText(log) {
  return log.draw ? 'Draw at ' + log.totals[0] + '–' + log.totals[1] + '.' : getBot(log.bots[log.winner]).name + ' wins ' + log.totals[0] + '–' + log.totals[1] + '.';
}

function tapeRows(log) {
  if (state.cursor === 0) return '<div class="tape-empty">No resolutions yet.<br>Press Play or Step to reveal the first sealed bids.</div>';
  return log.events.slice(Math.max(0, state.cursor - 7), state.cursor).reverse().map((event) => {
    const winner = event.winnerBot === null ? 'NO AWARD' : getBot(log.bots[event.winnerBot]).name + ' +' + event.profit;
    return '<div class="tape-row"><span class="order-id">L' + event.leg + ' #' + pad(event.order) + '</span><span class="tape-bids">' + (event.bids[0] ?? 'PASS') + ' : ' + (event.bids[1] ?? 'PASS') + '</span><span class="tape-result">' + esc(winner) + '</span></div>';
  }).join('');
}

function renderReplay() {
  const log = state.replayLog || state.duel;
  const event = state.cursor > 0 ? log.events[state.cursor - 1] : null;
  const display = event || log.events[0];
  const meta = '<span class="pill lime">FINISHED DUEL · ' + esc(log.bots.map((id) => getBot(id).name).join(' vs ')) + '</span>';
  let html = head('Replay // decision inspector', 'Rewind the loss. Audit every bid.', 'The full log is deterministic; step through all 60 resolutions and see exactly why each order was awarded.', meta);
  html += '<div class="hash-grid"><div class="hash-card"><label>REPRODUCE WITH SEED</label><div class="hash-value">' + esc(log.seed) + '</div></div><div class="hash-card"><label>DUEL-LOG HASH · FNV-1A</label><div class="hash-value">' + esc(log.hash) + '</div></div></div>';
  html += developerStrip();
  html += '<div class="toolbar"><button class="btn" data-action="step-back"' + (state.cursor === 0 ? ' disabled' : '') + '>← Previous</button><button class="btn primary" data-action="step-forward"' + (state.cursor >= 60 ? ' disabled' : '') + '>Next →</button>' +
    '<button class="btn" data-action="replay-start">Start</button><button class="btn" data-action="replay-end">Final order</button><span class="toolbar-spacer"></span><span class="pill">STEP <strong>' + state.cursor + ' / 60</strong></span><button class="btn cyan" data-action="load-replay-arena">Open in arena</button><button class="btn" data-action="export-log">Export JSON</button></div>';
  html += '<input class="range" id="replay-range" type="range" min="0" max="60" value="' + state.cursor + '" aria-label="Replay step">';
  html += '<div class="replay-grid" style="margin-top:12px"><section class="panel"><div class="panel-head"><h3>Why this order was won</h3><span>LEG ' + display.leg + ' · ORDER ' + pad(display.order) + '</span></div><div class="replay-detail">' +
    '<div class="big-order"><strong>#' + pad(display.order) + '</strong><span>' + display.size + ' units · ceiling ' + display.ceiling + ' · cost ' + display.cost + '</span></div>' +
    '<div class="bid-grid">' + bidCard(log, 0, display, Boolean(event)) + bidCard(log, 1, display, Boolean(event)) + '</div>' +
    '<div class="reason">' + esc(event ? event.reason : 'This resolution has not been played yet. Step forward to reveal both sealed bids.') + '</div>' +
    '<ul class="explain-list"><li><span>Seat line-up</span><strong>' + esc(getBot(log.bots[display.lineups[0]]).name + ' (seat 0) vs ' + getBot(log.bots[display.lineups[1]]).name + ' (seat 1)') + '</strong></li>' +
    '<li><span>Award rule</span><strong>Lowest valid bid · ' + esc(TIE_RULE) + '</strong></li>' +
    '<li><span>Capacity after</span><strong>' + (event ? event.remaining.join(' / ') : START_CAPACITY + ' / ' + START_CAPACITY) + '</strong></li>' +
    '<li><span>Running score</span><strong>' + (event ? event.totals.join(' – ') : '0 – 0') + ' PTS</strong></li></ul></div></section>' +
    '<section class="panel"><div class="panel-head"><h3>Decision ledger</h3><span>CLICK A ROW TO STEP</span></div><div class="table-wrap changes"><table><thead><tr><th>Leg</th><th>Order</th><th class="num">Seat 0</th><th class="num">Seat 1</th><th>Result</th></tr></thead><tbody>' + replayRows(log) + '</tbody></table></div></section></div>';
  return html;
}

function replayRows(log) {
  return log.events.map((event, index) => {
    const result = event.winnerBot === null ? 'No award' : getBot(log.bots[event.winnerBot]).name + ' +' + event.profit;
    return '<tr class="' + (index === state.cursor - 1 ? 'highlight' : '') + '"><td><button class="table-button" data-cursor="' + (index + 1) + '">L' + event.leg + '</button></td><td>#' + pad(event.order) + '</td><td class="num">' + (event.bids[0] ?? 'PASS') + '</td><td class="num">' + (event.bids[1] ?? 'PASS') + '</td><td>' + esc(result) + '</td></tr>';
  }).join('');
}

function getBoard() {
  const key = state.seed;
  if (state.boardKey !== key) { state.board = runLeaderboard(key); state.boardKey = key; }
  return state.board;
}

function renderLeaderboard() {
  const board = getBoard();
  const meta = '<span class="pill">SEED <strong>' + esc(state.seed) + '</strong></span><span class="pill">' + board.duels.length + ' DUELS · ' + board.duels.length * 60 + ' RESOLUTIONS</span>';
  let html = head('League // round robin', 'Five bots. No hidden fixtures.', 'Every ordered pairing plays the same 30 orders twice with seats swapped, so each pair meets in both seat orders. Ranking: league points, then average score.', meta);
  html += '<div class="toolbar">' + seedField() + '<button class="btn primary" data-action="reseed">Run league</button><span class="toolbar-spacer"></span><span class="pill">3 PTS WIN · 1 PT DRAW</span></div>';
  html += '<div class="podium">' + board.rows.slice(0, 3).map((row, index) => {
    const bot = getBot(row.id);
    return '<article class="podium-card" style="--bot:' + bot.color + '"><span class="podium-rank">0' + (index + 1) + '</span><h3>' + esc(bot.name) + ' <span class="muted">v' + esc(bot.version) + '</span></h3><div class="podium-stats"><span><strong>' + row.points + '</strong><small>League pts</small></span><span><strong>' + row.wins + '–' + row.draws + '–' + row.losses + '</strong><small>W–D–L</small></span><span><strong>' + fixed(row.average) + '</strong><small>Avg score</small></span></div></article>';
  }).join('') + '</div>';
  html += '<div class="league-layout"><div class="table-wrap"><table><thead><tr><th>Rank</th><th>Bot</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th><th class="num">Total pts</th></tr></thead><tbody>' + board.rows.map((row, index) => {
    const bot = getBot(row.id);
    return '<tr><td class="num">0' + (index + 1) + '</td><td><span class="bot-dot" style="--bot:' + bot.color + ';display:inline-block;margin-right:7px"></span><strong>' + esc(bot.name) + '</strong> <span class="muted">v' + esc(bot.version) + '</span></td><td class="num">' + row.wins + '</td><td class="num">' + row.draws + '</td><td class="num">' + row.losses + '</td><td class="num positive"><strong>' + row.points + '</strong></td><td class="num">' + fixed(row.average) + '</td><td class="num">' + row.scoreSum + '</td></tr>';
  }).join('') + '</tbody></table></div><aside class="panel rule-card"><h3>League protocol</h3><p><strong>' + board.duels.length + ' duels · every pair in both seat orders.</strong> Each duel resets both bots to 24 capacity for each leg; scores accumulate across both legs.</p><p>A valid bid is an integer above 3 × order size, at or below the ceiling, with enough capacity. Equal valid bids go to seat 0.</p><p>If neither bid is valid, the order goes to nobody. No capacity is spent and no points are scored.</p><div class="formula">league points = 3 × wins + draws<br>average score = total duel points / ' + (board.rows[0] ? board.rows[0].duels : 0) + ' duels<br>tie priority = ' + esc(TIE_RULE) + '</div></aside></div>';
  return html;
}

function getComparison() {
  const key = [state.versionX, state.versionY, state.seed].join('|');
  if (state.comparisonKey !== key) { state.comparison = compareVersions(state.versionX, state.versionY, state.seed); state.comparisonKey = key; }
  return state.comparison;
}

function summaryCard(id, standing) {
  const bot = getBot(id);
  return '<article class="summary-card" style="--bot:' + bot.color + '"><h3>' + esc(bot.name) + ' <span class="muted">v' + esc(bot.version) + '</span></h3><div class="summary-numbers"><span><strong>' + standing.points + '</strong><small>League pts</small></span><span><strong>' + fixed(standing.average) + '</strong><small>Avg score</small></span><span><strong>' + standing.wins + '–' + standing.draws + '–' + standing.losses + '</strong><small>W–D–L</small></span></div></article>';
}

function renderVersions() {
  const meta = '<span class="pill">3 OPPONENTS · 3 SEEDS · 18 DUELS</span>';
  let html = head('Version lab // controlled experiment', 'Same orders. Same seats. Different bot.', 'Compare two versions against the same three opponents on three related seeds; inspect every changed award or margin.', meta);
  html += '<div class="toolbar"><div class="field"><label for="version-x">Version X</label><select id="version-x">' + botOptions(state.versionX) + '</select></div><div class="field"><label for="version-y">Version Y</label><select id="version-y">' + botOptions(state.versionY) + '</select></div>' + seedField() + '<button class="btn primary" data-action="compare">Compare versions</button></div>';
  if (state.versionX === state.versionY) return html + '<div class="panel empty">Choose two different versions to run the controlled comparison.</div>';
  const result = getComparison();
  const delta = result.y.points - result.x.points;
  html += '<div class="summary-grid">' + summaryCard(result.xId, result.x) + '<div class="delta-card"><div><strong class="' + (delta >= 0 ? 'positive' : 'negative') + '">' + (delta >= 0 ? '+' : '') + delta + '</strong><span>Y − X league points</span><small class="muted"> avg ' + signed(result.y.average - result.x.average) + '</small></div></div>' + summaryCard(result.yId, result.y) + '</div>';
  html += '<div class="compare-grid"><section><div class="panel-head"><h3>Opponent breakdown</h3><span>SEEDS ' + esc(result.seeds.join(', ')) + '</span></div><div class="table-wrap"><table><thead><tr><th>Opponent</th><th class="num">X pts</th><th class="num">Y pts</th><th class="num">Δ</th><th class="num">X avg</th><th class="num">Y avg</th></tr></thead><tbody>' + result.perOpponent.map((row) => '<tr><td>' + esc(getBot(row.opponent).name) + '</td><td class="num">' + row.xPoints + '</td><td class="num">' + row.yPoints + '</td><td class="num ' + (row.yPoints - row.xPoints >= 0 ? 'positive' : 'negative') + '">' + (row.yPoints - row.xPoints >= 0 ? '+' : '') + (row.yPoints - row.xPoints) + '</td><td class="num">' + fixed(row.xAverage) + '</td><td class="num">' + fixed(row.yAverage) + '</td></tr>').join('') + '</tbody></table></div><div class="panel rule-card" style="margin-top:12px"><h3>Changed-result protocol</h3><p>A changed result means the award recipient changed, or the compared version earned a different margin on that order. Both runs use identical orders and seat swaps.</p><div class="formula">opponents = ' + esc(result.opponents.map((id) => getBot(id).name).join(', ')) + '<br>seeds = ' + esc(result.seeds.join(', ')) + '</div></div></section>' +
    '<section class="panel"><div class="panel-head"><h3>Orders where the result changed</h3><span>' + result.changes.length + ' FOUND · FIRST 40</span></div><div class="table-wrap changes"><table><thead><tr><th>Seed</th><th>Opponent</th><th>Order</th><th>Version X</th><th>Version Y</th></tr></thead><tbody>' + result.changes.slice(0, 40).map((change) => '<tr><td>' + esc(change.seed) + '</td><td>' + esc(getBot(change.opponent).name) + '</td><td>L' + change.leg + ' #' + pad(change.order) + '</td><td>' + esc(change.x) + '</td><td>' + esc(change.y) + '</td></tr>').join('') + '</tbody></table></div></section></div>';
  return html;
}

function renderDeveloper() {
  const log = state.replayLog || state.duel;
  const interfaceCode = [
    '// BotInterface — deterministic and side-effect free',
    'function decide(visibleState) {',
    '  const { order, remaining, ordersLeft, leg, seat, seed } = visibleState;',
    '  const cost = order.size * 3;',
    '  if (remaining < order.size || order.ceiling <= cost) return null;',
    '  return cost + 1; // integer bid, or null to pass',
    '}',
    '',
    "// visibleState.history contains only this bot's prior public results.",
    "// The opponent's current bid is never exposed.",
  ].join(String.fromCharCode(10));
  let html = head('Developer // extend the league', 'A small interface. A reproducible experiment.', 'Add a deterministic strategy, then export or import the complete duel log without any network service.', '<span class="pill">FORMAT <strong>botarena-duel-v1</strong></span>');
  html += '<div class="developer-grid"><section class="panel developer-card"><h3>Bot interface</h3><p>A bot is a JavaScript function receiving visible state and returning an integer bid or <strong>null</strong> to pass. The engine validates cost, ceiling, integer type and capacity.</p><pre class="code">' + esc(interfaceCode) + '</pre><p><strong>To add a bot:</strong> implement <strong>decide</strong> in <strong>game/bots.js</strong>, add its id, name, version, role, color and function to <strong>BOT_REGISTRY</strong>, then reload. It automatically joins duels, the round-robin and version comparison.</p><div class="formula">import { exportDuelLog, importDuelLog } from &quot;./engine.js&quot;;<br>hash = duelHash(log) · canonical JSON · FNV-1a</div></section>' +
    '<section class="panel developer-card"><h3>Full duel log export / import</h3><p>Export includes both bots, seed, all 30 orders, all 60 events, running totals and the canonical hash. Import verifies structure, bot ids and hash before opening Replay.</p><textarea class="log-io" id="log-io" spellcheck="false" placeholder="Export the current duel or paste a BotArena JSON log here.">' + esc(state.ioText) + '</textarea>' +
    '<div class="io-actions"><button class="btn primary" data-action="export-log">Export current log</button><button class="btn" data-action="download-log">Download JSON</button><button class="btn cyan" data-action="import-log">Import & replay</button></div>' +
    '<div class="io-actions"><input class="file-input" id="log-file" type="file" accept=".json,application/json" aria-label="Import duel log file"></div><div class="status-line">' + esc(state.ioStatus || ('Current log: seed ' + log.seed + ' · hash ' + log.hash + ' · ' + log.events.length + ' events')) + '</div></section></div>';
  return html;
}

function render() {
  document.querySelectorAll('.nav-button').forEach((button) => button.classList.toggle('active', button.dataset.tab === state.tab));
  if (state.tab === 'arena') view.innerHTML = renderArena();
  else if (state.tab === 'replay') view.innerHTML = renderReplay();
  else if (state.tab === 'leaderboard') view.innerHTML = renderLeaderboard();
  else if (state.tab === 'versions') view.innerHTML = renderVersions();
  else view.innerHTML = renderDeveloper();
  footerStatus.textContent = state.tab.toUpperCase() + ' · SEED ' + state.seed + ' · STEP ' + state.cursor + '/60';
  window.__shotReady = true;
  document.body.dataset.view = state.tab;
}

function switchTab(tab) {
  stopPlay();
  state.tab = tab;
  if (tab === 'replay' && !state.replayLog) state.replayLog = state.duel;
  render();
}

function step(delta) {
  stopPlay();
  state.cursor = Math.max(0, Math.min(60, state.cursor + delta));
  render();
}

function togglePlay() {
  if (state.tab !== 'arena') { state.tab = 'arena'; state.cursor = 0; }
  if (state.playing) { stopPlay(); render(); return; }
  if (state.cursor >= 60) state.cursor = 0;
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.cursor >= 60) { stopPlay(); render(); return; }
    state.cursor++;
    render();
  }, 700);
  render();
}

function reseed() {
  const input = document.querySelector('#seed-input');
  const value = input ? input.value.trim() : state.seed;
  if (!value) { state.ioStatus = 'Seed cannot be empty.'; footerStatus.textContent = 'SEED REQUIRED'; return; }
  state.seed = value;
  newDuel();
  render();
}

function downloadLog() {
  const log = state.replayLog || state.duel;
  const blob = new Blob([exportDuelLog(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'botarena-' + log.seed + '-' + log.hash + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function acceptImportedLog(text) {
  try {
    const log = importDuelLog(text);
    state.replayLog = log;
    state.duel = log;
    state.seed = log.seed;
    state.botA = log.bots[0]; state.botB = log.bots[1];
    state.cursor = log.events.length;
    state.ioText = text; state.ioStatus = 'Import verified · hash ' + log.hash;
    state.tab = 'replay';
    render();
  } catch (error) {
    state.ioStatus = 'Import failed: ' + error.message;
    if (state.tab === 'developer') render();
    else footerStatus.textContent = 'IMPORT FAILED';
  }
}

document.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-tab]');
  if (tab) { switchTab(tab.dataset.tab); return; }
  const cursor = event.target.closest('[data-cursor]');
  if (cursor) { stopPlay(); state.cursor = Number(cursor.dataset.cursor); render(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'new-duel') { newDuel(); render(); }
  else if (action === 'toggle-play') togglePlay();
  else if (action === 'step-back') step(-1);
  else if (action === 'step-forward') step(1);
  else if (action === 'open-replay') switchTab('replay');
  else if (action === 'reseed') reseed();
  else if (action === 'compare') { state.versionX = document.querySelector('#version-x').value; state.versionY = document.querySelector('#version-y').value; reseed(); }
  else if (action === 'replay-start') { stopPlay(); state.cursor = 0; render(); }
  else if (action === 'replay-end') { stopPlay(); state.cursor = 60; render(); }
  else if (action === 'load-replay-arena') { const log = state.replayLog || state.duel; state.duel = log; state.seed = log.seed; state.botA = log.bots[0]; state.botB = log.bots[1]; switchTab('arena'); }
  else if (action === 'export-log') { const log = state.replayLog || state.duel; state.ioText = exportDuelLog(log); state.ioStatus = 'Exported seed ' + log.seed + ' · hash ' + log.hash; if (state.tab === 'developer') render(); else { state.tab = 'developer'; render(); } }
  else if (action === 'download-log') downloadLog();
  else if (action === 'import-log') acceptImportedLog(document.querySelector('#log-io').value);
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'bot-a' || event.target.id === 'bot-b') {
    state.botA = document.querySelector('#bot-a').value; state.botB = document.querySelector('#bot-b').value; newDuel(); render();
  } else if (event.target.id === 'seed-input') reseed();
  else if (event.target.id === 'version-x' || event.target.id === 'version-y') {
    state.versionX = document.querySelector('#version-x').value; state.versionY = document.querySelector('#version-y').value; render();
  } else if (event.target.id === 'log-file' && event.target.files[0]) {
    event.target.files[0].text().then(acceptImportedLog).catch((error) => { state.ioStatus = error.message; render(); });
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'replay-range') { stopPlay(); state.cursor = Number(event.target.value); render(); }
});

document.addEventListener('keydown', (event) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
  if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); togglePlay(); }
  else if (event.key.toLowerCase() === 'e') { event.preventDefault(); const log = state.replayLog || state.duel; state.ioText = exportDuelLog(log); state.ioStatus = 'Exported seed ' + log.seed + ' · hash ' + log.hash; state.tab = 'developer'; render(); }
  else if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
  else if (event.key.toLowerCase() === 'r') switchTab('replay');
  else if (['1', '2', '3', '4', '5'].includes(event.key)) switchTab(['arena', 'replay', 'leaderboard', 'versions', 'developer'][Number(event.key) - 1]);
});

function init() {
  newDuel();
  const shot = params.get('shot');
  window.__shotReady = false;
  if (shot === 'leaderboard') state.tab = 'leaderboard';
  else if (shot === 'comparison' || shot === 'versions') state.tab = 'versions';
  else if (shot === 'developer') state.tab = 'developer';
  else if (shot === 'end' || shot === 'replay') { state.tab = 'replay'; state.replayLog = state.duel; state.cursor = shot === 'end' ? 60 : 56; }
  else { state.tab = 'arena'; state.cursor = shot === 'play' ? 26 : (shot === 'start' ? 12 : 0); }
  render();
}

// A small read-only handle makes the deterministic engine easy to exercise from DevTools.
window.__botarena = Object.freeze({ playDuel, exportDuelLog, importDuelLog, runLeaderboard, compareVersions });
init();
