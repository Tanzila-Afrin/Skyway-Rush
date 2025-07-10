// Draws one frame: sky first, then solid objects, then additive glows.
// Everything is drawn relative to the craft ("floating origin"), so numbers
// stay small and the picture doesn't shake after many kilometres.

const CAMERAS = ['Chase', 'Hood', 'Top-down'];

// Colours at four moments between sunset (0) and night (1).
const PALETTE = [
  { at: 0, zenith: [0.2, 0.25, 0.5], horizon: [1.0, 0.56, 0.3], sunGlow: [0.45, 0.24, 0.05],
    sunLight: [1.15, 0.7, 0.42], sunDisc: [1.0, 0.9, 0.62], ambientSky: [0.62, 0.52, 0.6], ambientGround: [0.5, 0.32, 0.3],
    cloudLight: [1.0, 0.68, 0.5], cloudDark: [0.62, 0.38, 0.45], stars: 0, moon: 0, spot: 0, glow: 0.95 },
  { at: 0.35, zenith: [0.17, 0.12, 0.38], horizon: [0.93, 0.36, 0.36], sunGlow: [0.42, 0.18, 0.06],
    sunLight: [0.85, 0.4, 0.32], sunDisc: [1.0, 0.62, 0.36], ambientSky: [0.5, 0.4, 0.56], ambientGround: [0.4, 0.22, 0.3],
    cloudLight: [0.86, 0.42, 0.45], cloudDark: [0.38, 0.2, 0.38], stars: 0.1, moon: 0.1, spot: 0.5, glow: 1.05 },
  { at: 0.65, zenith: [0.07, 0.05, 0.2], horizon: [0.42, 0.18, 0.42], sunGlow: [0.24, 0.07, 0.09],
    sunLight: [0.12, 0.04, 0.06], sunDisc: [0, 0, 0], ambientSky: [0.32, 0.26, 0.45], ambientGround: [0.2, 0.12, 0.24],
    cloudLight: [0.38, 0.2, 0.42], cloudDark: [0.14, 0.08, 0.24], stars: 0.6, moon: 0.6, spot: 1.8, glow: 1.2 },
  { at: 1, zenith: [0.012, 0.018, 0.065], horizon: [0.08, 0.09, 0.22], sunGlow: [0, 0, 0.02],
    sunLight: [0, 0, 0], sunDisc: [0, 0, 0], ambientSky: [0.2, 0.23, 0.38], ambientGround: [0.1, 0.1, 0.2],
    cloudLight: [0.13, 0.15, 0.3], cloudDark: [0.03, 0.04, 0.11], stars: 1, moon: 1, spot: 2.6, glow: 1.3 },
];

function paletteAt(time) {
  let i = 0;
  while (i < PALETTE.length - 2 && time > PALETTE[i + 1].at) i++;
  const a = PALETTE[i], b = PALETTE[i + 1], t = clamp((time - a.at) / (b.at - a.at), 0, 1);
  const out = {};
  for (const name of Object.keys(a)) {
    out[name] = Array.isArray(a[name]) ? V3.mix(a[name], b[name], t) : lerp(a[name], b[name], t);
  }
  return out;
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.view = { camera: 0, wireframe: false, flat: false };
    this.cameraX = 0;

    this.programs = {};
    for (const name of Object.keys(SHADERS)) this.programs[name] = this.createProgram(SHADERS[name]);

    this.meshes = {};
    for (const name of Object.keys(MODELS)) {
      this.meshes[name] = this.createBuffer([3, 3, 3, 1]);
      this.upload(this.meshes[name], MODELS[name](), gl.STATIC_DRAW);
    }
    this.roadMesh = this.createBuffer([3, 3, 3, 1]);
    this.glowMesh = this.createBuffer([3, 2, 4]);
    this.emptyArray = gl.createVertexArray();
    gl.enable(gl.DEPTH_TEST);
  }

  // ---------------------------------------------------------- WebGL set-up
  createProgram({ vertex, fragment }) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source.trim());
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  // One interleaved vertex buffer; sizes lists the floats in each attribute.
  createBuffer(sizes) {
    const { gl } = this;
    const array = gl.createVertexArray(), buffer = gl.createBuffer();
    const floats = sizes.reduce((sum, n) => sum + n, 0);
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    sizes.forEach((size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, floats * 4, offset * 4);
      offset += size;
    });
    return { array, buffer, floats, count: 0 };
  }

  upload(mesh, data, usage) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    mesh.count = data.length / mesh.floats;
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
  }

  // ---------------------------------------------------------------- camera
  placeCamera(game) {
    const { road, s, x } = game;
    // Ease toward the craft at the same rate on any monitor refresh rate.
    const elapsed = Math.max(0, game.clock - (this.lastClock ?? 0));
    this.lastClock = game.clock;
    this.cameraX += (x - this.cameraX) * (1 - Math.exp(-9 * elapsed));
    if (game.state === 'ready' || Math.abs(x - this.cameraX) > 12) this.cameraX = x;
    const camera = CAMERAS[this.view.camera];
    const boostAmount = clamp((game.speed - game.cruiseSpeed()) / 20, 0, 1);
    let eye, target, upHint = [0, 1, 0], fov = 62 + boostAmount * 14;

    if (camera === 'Chase') {
      eye = road.point(s - 8.5, this.cameraX * 0.85, 3.7);
      target = road.point(s + 16, this.cameraX * 0.7, 1.3);
    } else if (camera === 'Hood') {
      eye = road.point(s + 0.6, x, game.height + 0.75);
      target = road.point(s + 20, x, 1.1 - game.drop);
      const heading = road.sample(s).heading;
      const tilt = -game.lean * 0.5;    // lean the view with the craft
      upHint = [Math.cos(heading) * Math.sin(tilt), Math.cos(tilt), Math.sin(heading) * Math.sin(tilt)];
    } else {
      const heading = road.sample(s).heading;
      eye = road.point(s + 16, 0, 42);
      target = road.point(s + 16, 0, 0);
      upHint = [Math.sin(heading), 0, -Math.cos(heading)];
      fov = 58;
    }
    if (game.shake > 0 && !this.reducedMotion) {
      const amount = game.shake * game.shake * 0.5;
      eye = V3.add(eye, [Math.sin(game.clock * 71) * amount, Math.sin(game.clock * 93) * amount, 0]);
    }

    this.origin = road.point(s, 0);
    this.eye = this.local(eye);
    this.basis = cameraBasis(this.eye, this.local(target), upHint);
    const aspect = this.canvas.width / this.canvas.height;
    // Tall, narrow windows get a wider angle so the whole road stays visible.
    const halfHeight = Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.15 / aspect);
    this.lens = [halfHeight * aspect, halfHeight];
    this.projectionMatrix = M4.perspective(2 * Math.atan(halfHeight), aspect, 0.3, 700);
    this.viewMatrix = M4.view(this.eye, this.basis);
  }

  local(position) { return V3.sub(position, this.origin); }

  // Model matrix for something standing on the road.
  onRoad(road, s, x, height, extra) {
    const p = road.sample(s);
    const place = this.local(road.point(s, x, height));
    const matrix = M4.chain(M4.translate(...place), M4.rotateY(-p.heading), M4.rotateX(p.pitch));
    return extra ? M4.multiply(matrix, extra) : matrix;
  }

  // ----------------------------------------------------------------- frame
  draw(game) {
    const { gl } = this;
    this.resize();
    this.placeCamera(game);
    this.colors = paletteAt(game.daylight);
    const height = lerp(0.17, -0.12, clamp(game.daylight / 0.6, 0, 1));
    this.sunDir = V3.normalize([0.2, height, -1]);

    this.glows = [];
    gl.depthMask(true);
    gl.clearColor(0.03, 0.04, 0.08, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!this.view.wireframe) this.drawSky(game);
    this.drawObjects(game);
    this.drawGlows(game);
  }

  useSkyColors(uniforms) {
    const { gl, colors } = this;
    gl.uniform3fv(uniforms.uZenith, colors.zenith);
    gl.uniform3fv(uniforms.uHorizon, colors.horizon);
    gl.uniform3fv(uniforms.uSunGlow, colors.sunGlow);
    gl.uniform3fv(uniforms.uSunDir, this.sunDir);
  }

  drawSky(game) {
    const { gl, colors, basis } = this;
    const { program, uniforms: u } = this.programs.sky;
    gl.useProgram(program);
    this.useSkyColors(u);
    gl.uniform3fv(u.uRight, basis.right);
    gl.uniform3fv(u.uUp, basis.up);
    gl.uniform3fv(u.uForward, basis.forward);
    gl.uniform2fv(u.uLens, this.lens);
    gl.uniform3fv(u.uSunDisc, colors.sunDisc);
    gl.uniform3fv(u.uCloudLight, colors.cloudLight);
    gl.uniform3fv(u.uCloudDark, colors.cloudDark);
    gl.uniform2f(u.uCloudOffset, this.origin[0] + this.eye[0], this.origin[2] + this.eye[2]);
    gl.uniform1f(u.uCloudDepth, 60 + this.origin[1] + this.eye[1]);
    gl.uniform1f(u.uStars, colors.stars);
    gl.uniform1f(u.uTime, game.clock);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }

  drawObjects(game) {
    const { gl, colors } = this;
    const { program, uniforms: u } = this.programs.object;
    const { road, s, x } = game;
    gl.useProgram(program);
    this.useSkyColors(u);
    gl.uniformMatrix4fv(u.uView, false, this.viewMatrix);
    gl.uniformMatrix4fv(u.uProjection, false, this.projectionMatrix);
    gl.uniform3fv(u.uEye, this.eye);
    gl.uniform3fv(u.uSunLight, colors.sunLight);
    gl.uniform3fv(u.uMoonDir, V3.normalize([-0.4, 0.75, 0.5]));
    gl.uniform3fv(u.uMoonLight, V3.scale([0.2, 0.25, 0.42], colors.moon));
    gl.uniform3fv(u.uAmbientSky, colors.ambientSky);
    gl.uniform3fv(u.uAmbientGround, colors.ambientGround);
    gl.uniform2f(u.uFogRange, 110, VIEW_AHEAD - 15);
    gl.uniform1i(u.uWireframe, this.view.wireframe ? 1 : 0);
    gl.uniform1i(u.uFlat, this.view.flat ? 1 : 0);

    const visible = game.state !== 'crashed' && !(game.state === 'over' && game.drop === 0);
    const left = this.local(road.point(s + 0.8, x - 1.1, game.height));
    const right = this.local(road.point(s + 0.8, x + 1.1, game.height));
    const aim = this.local(road.point(s + 34, x, -game.drop));
    gl.uniform3fv(u.uSpotPos, [...left, ...right]);
    gl.uniform3fv(u.uSpotDir, V3.normalize(V3.sub(aim, V3.mix(left, right, 0.5))));
    gl.uniform1f(u.uSpotPower, visible ? colors.spot : 0);

    const drawMesh = (mesh, matrix, { tint = [1, 1, 1], glow = colors.glow, shininess = 30 } = {}) => {
      gl.uniformMatrix4fv(u.uModel, false, matrix);
      gl.uniform3fv(u.uTint, tint);
      gl.uniform1f(u.uGlow, glow);
      gl.uniform1f(u.uShininess, shininess);
      gl.bindVertexArray(mesh.array);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    };

    this.upload(this.roadMesh, this.buildRoad(road), gl.DYNAMIC_DRAW);
    drawMesh(this.roadMesh, M4.translate(0, 0, 0), { shininess: 60 });

    this.drawScenery(road, drawMesh);

    for (const car of road.traffic) {
      const carS = road.trafficS(car, s);
      if (carS > s + VIEW_AHEAD - 10 || carS < s - 25) continue;
      const carX = road.trafficX(car, carS);
      const height = (car.model === 'truck' ? 1.25 : 0.95) + Math.sin(game.clock * 2 + car.meet) * 0.06;
      drawMesh(this.meshes[car.model], this.onRoad(road, carS, carX, height), { tint: car.tint, glow: 1.2 });
      for (const side of [-0.7, 0.7]) {
        this.addGlow(road.point(carS - 2.3, carX + side, height - 0.05), COLORS.tail, 0.9, 0.35 + colors.moon * 0.4);
      }
    }

    for (const orb of road.orbs) {
      if (orb.taken || orb.s > s + VIEW_AHEAD - 20) continue;
      const height = 1.15 + Math.sin(game.clock * 3 + orb.s) * 0.12;
      drawMesh(this.meshes.orb, this.onRoad(road, orb.s, orb.x, height), { glow: 1.2 });
      this.addGlow(road.point(orb.s, orb.x, height), [1, 0.7, 0.25], 1.7, 0.6);
    }

    if (visible && CAMERAS[this.view.camera] !== 'Hood') {
      // Scale first, then lean, then face along the road, then move into place.
      const pose = M4.multiply(M4.rotateZ(game.lean), M4.scale(0.8));
      drawMesh(this.meshes.craft, this.onRoad(road, s, x, game.height, pose), { shininess: 70, glow: 1.15 });
    }
  }

  drawScenery(road, drawMesh) {
    for (const node of road.nodes) {
      const index = Math.round(node.s / SEGMENT);
      const near = node.s < road.lastS() - 12;
      if (index % 8 === 0 && near) {
        for (const side of [-1, 1]) {
          const lampX = side * (HALF_WIDTH + 0.45);
          drawMesh(this.meshes.lamp, this.onRoad(road, node.s, lampX, 0));
          this.addGlow(road.point(node.s, lampX, 2.3), COLORS.edge, 1.5, 0.12 + this.colors.moon * 0.5);
        }
      }
      if (index % 75 === 0 && index > 0 && near) drawMesh(this.meshes.gate, this.onRoad(road, node.s, 0, 0));
      if (index % 5 === 0) {
        // Rocks take their place from the road index, so they never move.
        const random = seededRandom(index * 7919 + 17);
        const side = random() < 0.5 ? -1 : 1;
        const place = this.local(road.point(node.s, side * (24 + random() * 60), -14 + random() * 24));
        const size = 2 + random() * random() * 9;
        drawMesh(this.meshes.rock, M4.chain(M4.translate(...place), M4.rotateY(random() * 6), M4.scale(size)), { shininess: 8 });
      }
    }
  }

  // Rebuilds the visible road each frame from its joints, leaving out gaps.
  buildRoad(road) {
    const mesh = new MeshBuilder();
    const up = [0, 1, 0];
    const thickness = 0.7;
    const at = (node, x, height) => this.local([
      node.x + Math.cos(node.heading) * x, node.y + height, node.z + Math.sin(node.heading) * x,
    ]);

    for (let i = 0; i < road.nodes.length - 1; i++) {
      const a = road.nodes[i], b = road.nodes[i + 1];
      const gap = road.gapAt(a.s + 0.01);
      const index = Math.round(a.s / SEGMENT);
      const shade = index % 2 ? [0.2, 0.2, 0.28] : [0.235, 0.23, 0.315];
      const strip = (x0, x1, height, color, emissive) =>
        mesh.quad(at(a, x0, height), at(a, x1, height), at(b, x1, height), at(b, x0, height), up, color, emissive);
      const wall = (x, side) => {
        const normal = [Math.cos(a.heading) * side, 0, Math.sin(a.heading) * side];
        mesh.quad(at(a, x, 0), at(b, x, 0), at(b, x, -thickness), at(a, x, -thickness), normal, [0.16, 0.14, 0.22]);
      };

      const parts = gap ? [[-HALF_WIDTH, gap.x0], [gap.x1, HALF_WIDTH]] : [[-HALF_WIDTH, HALF_WIDTH]];
      for (const [x0, x1] of parts) {
        if (x1 - x0 < 0.1) continue;
        strip(x0, x1, 0, shade, 0);
        wall(x0, -1);
        wall(x1, 1);
        const leftColor = x0 === -HALF_WIDTH ? COLORS.edge : COLORS.warning;
        const rightColor = x1 === HALF_WIDTH ? COLORS.edge : COLORS.warning;
        strip(x0, x0 + 0.28, 0.05, leftColor, 1);
        strip(x1 - 0.28, x1, 0.05, rightColor, 1);
        if (index % 3 === 0) {
          for (const line of [-LANE_WIDTH, 0, LANE_WIDTH]) {
            if (line > x0 + 0.1 && line < x1 - 0.1) strip(line - 0.07, line + 0.07, 0.05, [0.75, 0.72, 0.78], 0.4);
          }
        }
      }

      // Warning stripes on the road piece just before a gap.
      const coming = gap ? null : road.gapAt(b.s + 0.01);
      if (coming) {
        const spot = (x, t) => V3.mix(at(a, x, 0.07), at(b, x, 0.07), t);
        for (const [from, to] of [[0, 0.16], [0.32, 0.52], [0.7, 1]]) {
          mesh.quad(spot(coming.x0, from), spot(coming.x1, from), spot(coming.x1, to), spot(coming.x0, to),
            up, COLORS.warning, 1);
        }
      }

      if (gap) {
        // The cut end of the road on the far side of the gap.
        if (b.s === gap.end) {
          const back = [-Math.sin(b.heading), 0, Math.cos(b.heading)];
          mesh.quad(at(b, gap.x0, 0), at(b, gap.x1, 0), at(b, gap.x1, -thickness), at(b, gap.x0, -thickness), back, COLORS.warning, 0.8);
        }
      }
    }
    return mesh.build();
  }

  // ------------------------------------------------- additive light effects
  addGlow(worldPosition, color, size, strength) {
    this.glows.push({ position: this.local(worldPosition), color, size, strength });
  }

  drawGlows(game) {
    const { gl, basis } = this;
    const { road } = game;
    const data = [];
    const push = (p, u, v, color, alpha) => data.push(p[0], p[1], p[2], u, v, color[0], color[1], color[2], alpha);

    // Billboards: squares built from the camera's own right and up vectors,
    // so they always face the viewer.
    const billboard = (center, size, color, alpha) => {
      const corner = (u, v) => V3.add(center, V3.add(V3.scale(basis.right, u * size), V3.scale(basis.up, v * size)));
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) push(corner(u, v), u, v, color, alpha);
    };

    const flying = game.state === 'playing' || game.state === 'falling';
    if (flying && CAMERAS[this.view.camera] !== 'Hood') {
      const color = game.boosting ? [1, 0.6, 0.3] : COLORS.engine;
      for (const side of [-1, 1]) {
        for (let i = 0; i < game.trail.length - 1; i += 2) {
          const older = game.trail[i], newer = game.trail[Math.min(i + 2, game.trail.length - 1)];
          const ends = [older, newer].map((point) => {
            const sway = side * 1.12;
            const place = this.local(road.point(point.s - 1.4, point.x + sway * Math.cos(point.lean),
              point.height + sway * Math.sin(point.lean)));
            const fade = 1 - point.age / 0.5;
            const width = (point.boost ? 0.34 : 0.2) * (0.4 + fade * 0.6);
            const across = V3.scale(basis.right, width);
            return { l: V3.sub(place, across), r: V3.add(place, across), alpha: fade * (point.boost ? 0.9 : 0.55) };
          });
          const [a, b] = ends;
          for (const [p, u, alpha] of [[a.l, -1, a.alpha], [a.r, 1, a.alpha], [b.r, 1, b.alpha],
            [a.l, -1, a.alpha], [b.r, 1, b.alpha], [b.l, -1, b.alpha]]) push(p, u, 0, color, alpha);
        }
        const nozzle = road.point(game.s - 1.4, game.x + side * 1.12 * Math.cos(game.lean),
          game.height + side * 1.12 * Math.sin(game.lean));
        billboard(this.local(nozzle), game.boosting ? 1.0 : 0.6, color, 0.8);
      }
    }
    for (const glow of this.glows) billboard(glow.position, glow.size, glow.color, glow.strength);
    for (const spark of game.sparks) billboard(this.local(spark.position), 0.35, spark.color, spark.life / spark.total);
    if (!data.length) return;

    const { program, uniforms: u } = this.programs.glow;
    gl.useProgram(program);
    gl.uniformMatrix4fv(u.uView, false, this.viewMatrix);
    gl.uniformMatrix4fv(u.uProjection, false, this.projectionMatrix);
    this.upload(this.glowMesh, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);   // additive: new light + what is there
    gl.depthMask(false);            // hidden by solid objects, but never hides others
    gl.bindVertexArray(this.glowMesh.array);
    gl.drawArrays(gl.TRIANGLES, 0, this.glowMesh.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
