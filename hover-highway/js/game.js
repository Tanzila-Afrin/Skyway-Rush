// Game rules: movement, collisions, boost and score. Nothing here draws.

const STEP = 1 / 120;         // fixed time step, so speed never depends on frame rate
const NIGHTFALL = 120;        // seconds from sunset to full night
const HOVER = 0.95;
const BEST_KEY = 'hover-highway-best';

class Game {
  constructor() {
    this.best = Game.loadBest();
    this.reset();
    this.state = 'ready';     // ready -> playing -> falling or crashed -> over
  }

  static loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  }

  reset(seed = Math.floor(Math.random() * 1e9)) {
    this.road = new Road(seed);
    this.input = { left: false, right: false, boost: false };
    this.clock = 0;           // always runs, for idle animation
    this.time = 0;            // seconds in this run
    this.dayOverride = null;
    this.s = 0;
    this.x = laneCenter(1);
    this.sideSpeed = 0;
    this.speed = 0;
    this.boost = 0.5;
    this.boosting = false;
    this.lean = 0;
    this.drop = 0;            // how far the craft has fallen
    this.dropSpeed = 0;
    this.endTimer = 0;
    this.shake = 0;
    this.newBest = false;
    this.trail = [];
    this.sparks = [];
    this.events = [];         // things that just happened, for the sound code
  }

  start(seed) {
    this.reset(seed);
    this.state = 'playing';
  }

  get daylight() { return this.dayOverride ?? clamp(this.time / NIGHTFALL, 0, 1); }
  get distance() { return Math.floor(this.s); }
  get height() { return HOVER + Math.sin(this.clock * 2.6) * 0.09 - this.drop; }

  cruiseSpeed() { return 26 + 36 * (1 - Math.exp(-this.time / 70)); }

  step(dt = STEP) {
    this.clock += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.updateSparks(dt);
    if (this.state === 'playing') this.drive(dt);
    else if (this.state === 'falling') this.fall(dt);
    else if (this.state === 'crashed') this.endTimer += dt;
    if ((this.state === 'falling' || this.state === 'crashed') && this.endTimer > 1.1) {
      this.state = 'over';
    }
  }

  drive(dt) {
    this.time += dt;
    this.boosting = this.input.boost && this.boost > 0;
    if (this.boosting) this.boost = Math.max(0, this.boost - dt * 0.4);
    const target = this.cruiseSpeed() * (this.boosting ? 1.35 : 1);
    this.speed += (target - this.speed) * Math.min(1, dt * 2.2);
    this.s += this.speed * dt;
    this.road.update(this.s);

    this.steer(dt);
    this.recordTrail(dt);
    this.collectOrbs();
    this.checkTraffic();
    if (this.state === 'playing') this.checkGround();
  }

  steer(dt) {
    const direction = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    this.sideSpeed += (direction * 16 - this.sideSpeed) * Math.min(1, dt * 7);
    // Bends push the craft outward, harder the faster it goes.
    const outward = -this.road.sample(this.s).bend * this.speed * this.speed * 0.25;
    this.x += (this.sideSpeed + outward) * dt;
    this.lean += ((-this.sideSpeed / 16) * 0.5 - this.lean) * Math.min(1, dt * 9);
  }

  collectOrbs() {
    for (const orb of this.road.orbs) {
      if (orb.taken || Math.abs(orb.s - this.s) > 2.2 || Math.abs(orb.x - this.x) > 1.8) continue;
      orb.taken = true;
      this.events.push('orb');
      this.boost = Math.min(1, this.boost + 0.12);
      this.burst(this.road.point(orb.s, orb.x, 1.1), [1, 0.8, 0.3], 10, 5);
    }
  }

  checkTraffic() {
    for (const car of this.road.traffic) {
      const carS = this.road.trafficS(car, this.s);
      if (Math.abs(carS - this.s) > 4) continue;
      if (Math.abs(this.road.trafficX(car, carS) - this.x) > 2) continue;
      const place = this.road.point(this.s, this.x, 1);
      this.burst(place, [1, 0.55, 0.2], 70, 16);
      this.burst(place, [0.5, 0.9, 1], 30, 10);
      this.shake = 1;
      this.finish('crashed');
      return;
    }
  }

  checkGround() {
    const gap = this.road.gapAt(this.s);
    const overGap = gap && this.x > gap.x0 + 0.3 && this.x < gap.x1 - 0.3;
    if (overGap || Math.abs(this.x) > HALF_WIDTH + 0.2) this.finish('falling');
  }

  fall(dt) {
    this.endTimer += dt;
    this.dropSpeed += 26 * dt;
    this.drop += this.dropSpeed * dt;
    this.s += this.speed * 0.6 * dt;
    this.x += this.sideSpeed * dt;
    this.lean += (this.sideSpeed >= 0 ? -1.8 : 1.8) * dt;
    this.road.update(this.s);
    this.recordTrail(dt);
  }

  finish(state) {
    this.state = state;
    this.events.push(state === 'crashed' ? 'crash' : 'fall');
    this.finalDistance = this.distance;
    this.boosting = false;
    if (this.finalDistance > this.best) {
      this.best = this.finalDistance;
      this.newBest = true;
      try { localStorage.setItem(BEST_KEY, String(this.best)); } catch { /* storage blocked */ }
    }
  }

  recordTrail(dt) {
    for (const point of this.trail) point.age += dt;
    while (this.trail.length && this.trail[0].age > 0.5) this.trail.shift();
    this.trail.push({ s: this.s, x: this.x, height: this.height, lean: this.lean, boost: this.boosting, age: 0 });
  }

  burst(position, color, count, power) {
    for (let i = 0; i < count; i++) {
      const velocity = V3.scale(V3.normalize([Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5]),
        power * (0.3 + Math.random()));
      const life = 0.4 + Math.random() * 0.7;
      this.sparks.push({ position: [...position], velocity, color, life, total: life });
    }
  }

  updateSparks(dt) {
    for (const spark of this.sparks) {
      spark.life -= dt;
      spark.velocity[1] -= 9 * dt;
      spark.position = V3.add(spark.position, V3.scale(spark.velocity, dt));
    }
    this.sparks = this.sparks.filter((spark) => spark.life > 0);
  }
}
