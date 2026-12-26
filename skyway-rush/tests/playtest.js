// Run with: node tests/playtest.js
// A robot driver checks that the road is always passable and the rules work.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

const files = ['math', 'road', 'game'].map((f) => fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'));
const store = {};
const context = vm.createContext({ localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
vm.runInContext(files.join('\n') + '\nglobalThis.api = { Game, laneCenter, HALF_WIDTH };', context);
const { Game, laneCenter, HALF_WIDTH } = context.api;

function robot(game) {
  const next = game.road.rows.find((row) => row.s + 21 > game.s);
  const error = laneCenter(next.safeLane) - game.x - game.sideSpeed * 0.1;
  game.input.left = error < -0.25;
  game.input.right = error > 0.25;
}

for (const boost of [false, true]) {
  for (let seed = 1; seed <= 40; seed++) {
    const game = new Game();
    game.start(seed);
    while (game.state === 'playing' && game.s < 12000) {
      robot(game);
      game.input.boost = boost;
      game.step();
      for (const row of game.road.rows) assert(!row.blocked.includes(row.safeLane), 'safe lane blocked');
    }
    assert.equal(game.state, 'playing', `seed ${seed} boost ${boost}: ${game.state} at ${game.distance} m`);
  }
}
console.log('80 robot runs of 12 km finished without a crash');

const run = (setup) => {
  const game = new Game();
  game.start(5);
  setup(game);
  for (let i = 0; i < 120 * 20 && game.state !== 'over'; i++) {
    const before = game.state;
    game.step();
    if (before === 'playing' && game.state !== 'playing') game.cause = game.state;
  }
  return game;
};
assert.equal(run((g) => { g.input.left = true; }).cause, 'falling');
assert.equal(run((g) => { g.input.right = true; }).cause, 'falling');
console.log('sliding off either edge ends the run');

const hazard = (fill) => run((g) => { g.road.traffic = []; g.road.gaps = []; g.road.orbs = []; fill(g); });
assert.equal(hazard((g) => g.road.traffic.push({ meet: 60, x: g.x })).cause, 'crashed');
assert.equal(hazard((g) => g.road.gaps.push({ start: 60, end: 72, x0: -7, x1: 0, safeX: 5 })).cause, 'falling');
console.log('traffic and gaps end the run');

const game = new Game();
game.start(5);
game.input.boost = true;
for (let i = 0; i < 60; i++) game.step();
assert(game.boost < 0.5 && game.boosting);
const low = game.boost;
game.input.boost = false;
game.road.orbs.push({ s: game.s + 5, x: game.x, taken: false });
for (let i = 0; i < 60; i++) game.step();
assert(game.boost > low);
console.log('boost drains and orbs refill it');

assert(Number(store['hover-highway-best']) > 0);
assert.equal(new Game().best, Number(store['hover-highway-best']));
game.start(5);
assert(game.s === 0 && game.boost === 0.5 && game.drop === 0 && game.sparks.length === 0 && Math.abs(game.x) < HALF_WIDTH);
console.log('best distance is saved and restart resets the run');
