// Builds every 3D model from code. No model files are loaded.
// Vertex layout: position(3) normal(3) color(3) emissive(1) = 10 floats.

const FLOATS_PER_VERTEX = 10;

class MeshBuilder {
  constructor() { this.data = []; }

  vertex(p, n, color, emissive) {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], color[0], color[1], color[2], emissive);
  }

  // Four corners in order around the edge, one shared normal.
  quad(a, b, c, d, normal, color, emissive = 0) {
    for (const p of [a, b, c, a, c, d]) this.vertex(p, normal, color, emissive);
  }

  // Box; topScale < 1 narrows the top, for cabins and wedges.
  box(center, size, color, emissive = 0, topScale = 1) {
    const [hx, hy, hz] = V3.scale(size, 0.5);
    const at = (x, y, z) => {
      const k = y > 0 ? topScale : 1;
      return V3.add(center, [x * hx * k, y * hy, z * hz * k]);
    };
    const face = (a, b, c, d) => {
      let n = V3.normalize(V3.cross(V3.sub(b, a), V3.sub(c, a)));
      const middle = V3.scale(V3.add(a, c), 0.5);
      if (V3.dot(n, V3.sub(middle, center)) < 0) n = V3.scale(n, -1);
      this.quad(a, b, c, d, n, color, emissive);
    };
    face(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1));
    face(at(-1, -1, 1), at(1, -1, 1), at(1, -1, -1), at(-1, -1, -1));
    face(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1));
    face(at(-1, -1, -1), at(1, -1, -1), at(1, 1, -1), at(-1, 1, -1));
    face(at(-1, -1, 1), at(-1, -1, -1), at(-1, 1, -1), at(-1, 1, 1));
    face(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1));
    return this;
  }

  // Adds triangles of a rounded shape. Each vertex normal is the average of
  // the faces that meet there, which is what makes smooth shading smooth.
  rounded(triangles, center, color, emissive = 0) {
    const key = (p) => p.map((v) => v.toFixed(4)).join();
    const sums = new Map();
    for (const [a, b, c] of triangles) {
      let n = V3.cross(V3.sub(b, a), V3.sub(c, a));
      if (V3.dot(n, V3.sub(a, center)) < 0) n = V3.scale(n, -1);
      for (const p of [a, b, c]) sums.set(key(p), V3.add(sums.get(key(p)) || [0, 0, 0], n));
    }
    for (const triangle of triangles) {
      for (const p of triangle) this.vertex(p, V3.normalize(sums.get(key(p))), color, emissive);
    }
    return this;
  }

  ellipsoid(center, radii, color, emissive = 0, detail = 10) {
    const point = (i, j) => {
      const theta = (i / detail) * Math.PI;
      const phi = ((j % (detail * 2)) / (detail * 2)) * Math.PI * 2;
      return V3.add(center, [
        radii[0] * Math.sin(theta) * Math.cos(phi),
        radii[1] * Math.sin(theta) * Math.sin(phi),
        radii[2] * Math.cos(theta),
      ]);
    };
    return this.rounded(gridTriangles(detail, detail * 2, point), center, color, emissive);
  }

  // Hull made by joining elliptical slices along z.
  loft(slices, color, sides = 14) {
    const point = (i, j) => {
      const { z, width, height, y } = slices[i];
      const angle = ((j % sides) / sides) * Math.PI * 2;
      return [Math.cos(angle) * width, y + Math.sin(angle) * height, z];
    };
    return this.rounded(gridTriangles(slices.length - 1, sides, point), [0, 0, 0], color);
  }

  build() { return new Float32Array(this.data); }
}

function gridTriangles(rows, columns, point) {
  const triangles = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      triangles.push([a, b, c], [a, c, d]);
    }
  }
  return triangles;
}

const COLORS = {
  hull: [0.93, 0.9, 0.86],
  accent: [0.95, 0.33, 0.22],
  glass: [0.07, 0.08, 0.14],
  metal: [0.3, 0.31, 0.38],
  engine: [0.45, 0.92, 1.0],
  tail: [1.0, 0.16, 0.14],
  head: [1.0, 0.94, 0.8],
  edge: [0.3, 0.92, 0.95],
  warning: [1.0, 0.14, 0.5],
};

const MODELS = {
  craft() {
    const mesh = new MeshBuilder();
    mesh.loft([
      { z: -2.5, width: 0.02, height: 0.02, y: -0.04 },
      { z: -2.2, width: 0.2, height: 0.1, y: -0.03 },
      { z: -1.2, width: 0.5, height: 0.24, y: 0 },
      { z: 0, width: 0.72, height: 0.36, y: 0.04 },
      { z: 1.1, width: 0.62, height: 0.34, y: 0.06 },
      { z: 1.7, width: 0.36, height: 0.22, y: 0.08 },
      { z: 1.75, width: 0.01, height: 0.01, y: 0.08 },
    ], COLORS.hull);
    mesh.ellipsoid([0, 0.3, -0.25], [0.34, 0.26, 0.85], COLORS.glass);
    mesh.box([0, 0.62, 1.15], [0.07, 0.6, 0.6], COLORS.accent, 0, 0.6);
    for (const side of [-1, 1]) {
      mesh.box([side * 0.95, 0, 0.6], [0.9, 0.09, 1.0], COLORS.accent);
      mesh.ellipsoid([side * 1.4, 0, 0.6], [0.26, 0.26, 1.15], COLORS.hull);
      mesh.ellipsoid([side * 1.4, 0, 1.62], [0.17, 0.17, 0.2], COLORS.engine, 1, 6);
      mesh.ellipsoid([side * 1.4, 0, -0.5], [0.1, 0.1, 0.12], COLORS.head, 1, 6);
    }
    return mesh.build();
  },

  // Traffic bodies are white so each vehicle can be tinted on its own.
  car() {
    const mesh = new MeshBuilder();
    mesh.ellipsoid([0, 0, 0], [1.05, 0.48, 2.2], [1, 1, 1]);
    mesh.ellipsoid([0, 0.38, 0.1], [0.72, 0.4, 1.1], COLORS.glass);
    mesh.box([0, -0.3, 0], [1.5, 0.2, 2.8], COLORS.metal);
    for (const side of [-1, 1]) mesh.box([side * 0.6, 0.06, 1.84], [0.4, 0.12, 0.2], COLORS.tail, 1);
    return mesh.build();
  },

  truck() {
    const mesh = new MeshBuilder();
    mesh.box([0, 0.45, 0.5], [2.1, 1.7, 3.2], [1, 1, 1]);
    mesh.box([0, 0.15, -1.6], [1.9, 1.1, 1.1], COLORS.metal, 0, 0.8);
    mesh.box([0, -0.5, 0], [1.7, 0.2, 3.9], COLORS.metal);
    for (const side of [-1, 1]) mesh.box([side * 0.75, -0.18, 2.12], [0.36, 0.16, 0.06], COLORS.tail, 1);
    mesh.box([0, 1.14, 2.12], [1.5, 0.07, 0.06], COLORS.tail, 1);
    return mesh.build();
  },

  orb() {
    return new MeshBuilder().ellipsoid([0, 0, 0], [0.45, 0.45, 0.45], [1.0, 0.82, 0.3], 0.75, 7).build();
  },

  lamp() {
    return new MeshBuilder()
      .box([0, 0.9, 0], [0.14, 2.6, 0.14], COLORS.metal)
      .box([0, 2.3, 0], [0.24, 0.3, 0.24], COLORS.edge, 1)
      .build();
  },

  gate() {
    const mesh = new MeshBuilder();
    for (const side of [-1, 1]) {
      mesh.box([side * 8.2, 3.4, 0], [0.7, 8.4, 0.9], COLORS.metal);
      mesh.box([side * 7.8, 3.4, 0], [0.12, 7.4, 0.3], COLORS.accent, 1);
    }
    mesh.box([0, 7.8, 0], [17.1, 0.7, 0.9], COLORS.metal);
    mesh.box([0, 7.4, 0], [15.4, 0.12, 0.3], COLORS.accent, 1);
    return mesh.build();
  },

  // A lumpy floating rock: a sphere with its points pushed in and out.
  rock() {
    const rows = 6, columns = 10;
    const point = (i, j) => {
      const wrapped = i === 0 || i === rows ? 0 : j % columns;
      const theta = (i / rows) * Math.PI, phi = (wrapped / columns) * Math.PI * 2;
      const bump = 0.82 + 0.3 * Math.abs(Math.sin(i * 12.9 + wrapped * 78.2));
      const depth = i > rows / 2 ? 1.5 : 0.55;
      return [
        Math.sin(theta) * Math.cos(phi) * bump,
        Math.cos(theta) * bump * depth,
        Math.sin(theta) * Math.sin(phi) * bump,
      ];
    };
    return new MeshBuilder()
      .rounded(gridTriangles(rows, columns, point), [0, 0, 0], [0.46, 0.38, 0.47])
      .build();
  },
};
