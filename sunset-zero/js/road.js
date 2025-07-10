// The endless road. Everything on it is placed by two numbers:
//   s = distance along the road in metres, x = metres right of the centre line.
// Both the renderer and the collision checks read the same data from here.

const SEGMENT = 4;            // length of one road piece
const LANES = 4;
const LANE_WIDTH = 3.5;
const HALF_WIDTH = (LANES * LANE_WIDTH) / 2;
const VIEW_AHEAD = 340;
const KEEP_BEHIND = 40;
const TRAFFIC_PACE = 0.35;    // traffic covers 35% of the distance you cover

const laneCenter = (lane) => -HALF_WIDTH + LANE_WIDTH * (lane + 0.5);

// Small seeded random generator, so a run can be repeated exactly in tests.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Road {
  constructor(seed) {
    this.random = seededRandom(seed);
    this.nodes = [];          // joints between road pieces
    this.firstIndex = -10;    // road index of nodes[0]
    this.rows = [];           // each row is one challenge: traffic or a gap
    this.gaps = [];
    this.traffic = [];
    this.orbs = [];
    this.nextRow = 170;       // clear road before the first challenge
    this.safeLane = 1;
    this.x = 0;
    this.z = -this.firstIndex * SEGMENT;
    this.update(0);
  }

  // The direction swings either side of straight ahead and never adds up, so
  // the road can't cross itself and the sunset stays in view.
  static heading(s) {
    const ease = smoothstep(0, 260, s);
    return ease * (0.3 * Math.sin(s / 170) + 0.18 * Math.sin(s / 71));
  }
  static height(s) {
    return smoothstep(0, 260, s) * (5 * Math.sin(s / 140) + 2.5 * Math.sin(s / 57));
  }

  // Create road ahead, recycle road behind.
  update(playerS) {
    while (this.nextRow < playerS + VIEW_AHEAD / (1 - TRAFFIC_PACE) + 80) this.addRow();
    while (this.lastS() < playerS + VIEW_AHEAD + SEGMENT * 2) this.addNode();
    while (this.firstIndex * SEGMENT < playerS - KEEP_BEHIND) {
      this.nodes.shift();
      this.firstIndex++;
    }
    const behind = playerS - KEEP_BEHIND;
    this.rows = this.rows.filter((row) => row.s > behind);
    this.gaps = this.gaps.filter((gap) => gap.end > behind);
    this.orbs = this.orbs.filter((orb) => orb.s > behind && !orb.taken);
    this.traffic = this.traffic.filter((car) => this.trafficS(car, playerS) > behind);
  }

  lastS() { return (this.firstIndex + this.nodes.length - 1) * SEGMENT; }

  addNode() {
    const s = (this.firstIndex + this.nodes.length) * SEGMENT;
    const heading = Road.heading(s);
    this.nodes.push({ s, x: this.x, y: Road.height(s), z: this.z, heading });
    this.x += Math.sin(heading) * SEGMENT;
    this.z -= Math.cos(heading) * SEGMENT;
  }

  // One lane is always safe, and it moves by at most one lane per row, so
  // there is always a way through.
  addRow() {
    const { random } = this;
    const s = this.nextRow;
    const difficulty = clamp(s / 3500, 0, 1);
    const step = random() < 0.75 ? (random() < 0.5 ? -1 : 1) : 0;
    this.safeLane = clamp(this.safeLane + step, 0, LANES - 1);
    const safe = this.safeLane;
    const others = [0, 1, 2, 3].filter((lane) => lane !== safe);
    const row = { s, safeLane: safe, blocked: [], type: random() < 0.35 ? 'gap' : 'traffic' };

    if (row.type === 'gap') {
      const start = others[Math.floor(random() * others.length)];
      let end = start;
      if (random() < 0.3 + difficulty * 0.5 && others.includes(start + 1)) end = start + 1;
      for (let lane = start; lane <= end; lane++) row.blocked.push(lane);
      this.gaps.push({
        start: s,
        end: s + SEGMENT * (3 + Math.floor(random() * 2)),
        x0: laneCenter(start) - LANE_WIDTH / 2,
        x1: laneCenter(end) + LANE_WIDTH / 2,
        safeX: laneCenter(safe),
      });
    } else {
      const count = 1 + (random() < 0.25 + difficulty * 0.6 ? 1 : 0) + (random() < difficulty * 0.35 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const lane = others.splice(Math.floor(random() * others.length), 1)[0];
        row.blocked.push(lane);
        this.traffic.push({
          meet: s + i * 7,    // the exact spot where the player catches it
          x: laneCenter(lane),
          model: random() < 0.35 ? 'truck' : 'car',
          tint: TRAFFIC_TINTS[Math.floor(random() * TRAFFIC_TINTS.length)],
        });
      }
    }
    this.rows.push(row);

    // Three staggered vehicles take up about 20 m, so rows need real space.
    const spacing = 64;
    if (random() < 0.45) {
      for (let i = 0; i < 3; i++) {
        this.orbs.push({ s: s + spacing * 0.5 + i * 6, x: laneCenter(safe), taken: false });
      }
    }
    this.nextRow = s + spacing;
  }

  // Traffic position is tied to the player's own distance. That fixes where
  // each vehicle is overtaken, so traffic can never close the safe lane.
  trafficS(car, playerS) { return car.meet + (playerS - car.meet) * TRAFFIC_PACE; }

  // Traffic swerves around gaps on its way to the meeting point.
  trafficX(car, s) {
    for (const gap of this.gaps) {
      if (car.x < gap.x0 || car.x > gap.x1) continue;
      const away = Math.max(gap.start - s, s - gap.end, 0);
      if (away < 16) return lerp(gap.safeX, car.x, smoothstep(3, 16, away));
    }
    return car.x;
  }

  gapAt(s) { return this.gaps.find((gap) => s >= gap.start && s < gap.end) || null; }

  // Road position and direction at any distance, blended between two joints.
  sample(s) {
    const place = clamp(s / SEGMENT - this.firstIndex, 0, this.nodes.length - 1.001);
    const index = Math.floor(place), t = place - index;
    const a = this.nodes[index], b = this.nodes[index + 1];
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      heading: lerp(a.heading, b.heading, t),
      pitch: Math.atan2(b.y - a.y, SEGMENT),
      bend: (b.heading - a.heading) / SEGMENT,
    };
  }

  // World position of a point beside and above the centre line.
  point(s, x, height = 0) {
    const p = this.sample(s);
    return [p.x + Math.cos(p.heading) * x, p.y + height, p.z + Math.sin(p.heading) * x];
  }
}

const TRAFFIC_TINTS = [
  [0.86, 0.62, 0.28], [0.35, 0.5, 0.72], [0.74, 0.32, 0.4], [0.62, 0.62, 0.68], [0.36, 0.56, 0.48],
];
