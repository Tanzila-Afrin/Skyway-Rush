// All GLSL code. Each program is a vertex shader plus a fragment shader.

// Shared by the sky and by the fog, so the far end of the road always fades
// into exactly the colour of the sky behind it.
const SKY_FUNCTION = `
uniform vec3 uZenith, uHorizon, uSunGlow, uSunDir;
vec3 skyGradient(vec3 d) {
  float height = max(d.y, 0.0);
  vec3 color = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.65, height), 0.6));
  vec2 flatView = normalize(d.xz + 1e-4);
  float towardSun = max(dot(flatView, normalize(uSunDir.xz)), 0.0);
  return color + uSunGlow * pow(towardSun, 6.0) * exp(-height * 5.0);
}`;

const SHADERS = {
  // ---------------------------------------------------------------- objects
  object: {
    vertex: `#version 300 es
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in vec3 aColor;
    layout(location=3) in float aEmissive;
    uniform mat4 uModel, uView, uProjection;
    out vec3 vWorld, vNormal, vColor, vBary;
    out float vEmissive;
    void main() {
      // Local space -> world space -> camera space -> clip space.
      vec4 world = uModel * vec4(aPosition, 1.0);
      vWorld = world.xyz;
      // Models only use rotation and uniform scale, so the upper 3x3 is
      // enough for normals (no inverse transpose needed).
      vNormal = mat3(uModel) * aNormal;
      vColor = aColor;
      vEmissive = aEmissive;
      // Barycentric corner of each triangle, used to draw wireframe lines.
      int corner = gl_VertexID % 3;
      vBary = vec3(corner == 0, corner == 1, corner == 2);
      gl_Position = uProjection * uView * world;
    }`,
    fragment: `#version 300 es
    precision highp float;
    in vec3 vWorld, vNormal, vColor, vBary;
    in float vEmissive;
    uniform vec3 uEye, uTint;
    uniform vec3 uSunLight, uMoonDir, uMoonLight, uAmbientSky, uAmbientGround;
    uniform vec3 uSpotPos[2];
    uniform vec3 uSpotDir;
    uniform float uSpotPower, uGlow, uShininess;
    uniform vec2 uFogRange;
    uniform bool uWireframe, uFlat;
    out vec4 outColor;
    ${SKY_FUNCTION}

    // Blinn-Phong for one light: diffuse (N.L) plus a specular highlight (N.H).
    vec3 blinnPhong(vec3 N, vec3 L, vec3 V, vec3 light, vec3 base) {
      float diffuse = max(dot(N, L), 0.0);
      float highlight = diffuse > 0.0 ? pow(max(dot(N, normalize(L + V)), 0.0), uShininess) : 0.0;
      return light * (base * diffuse + 0.35 * highlight);
    }

    void main() {
      if (uWireframe) {
        // Keep only pixels within about one pixel of a triangle edge.
        vec3 edge = vBary / fwidth(vBary);
        if (min(edge.x, min(edge.y, edge.z)) > 1.1) discard;
      }

      vec3 toEye = uEye - vWorld;
      float distanceToEye = length(toEye);
      vec3 V = toEye / distanceToEye;

      // Flat: one normal per triangle, from screen-space derivatives.
      // Smooth: vertex normals interpolated across the triangle.
      vec3 faceNormal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      if (dot(faceNormal, V) < 0.0) faceNormal = -faceNormal;
      vec3 N = uFlat ? faceNormal : normalize(vNormal);

      vec3 base = vColor * uTint;

      // Ambient: blend between ground and sky colour by which way we face.
      vec3 color = base * mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);

      // Two directional lights: the setting sun and the rising moon.
      color += blinnPhong(N, uSunDir, V, uSunLight, base);
      color += blinnPhong(N, uMoonDir, V, uMoonLight, base);

      // Headlights: two spotlights with a soft cone and distance falloff.
      for (int i = 0; i < 2; i++) {
        vec3 toLight = uSpotPos[i] - vWorld;
        float d = length(toLight);
        vec3 L = toLight / d;
        float cone = smoothstep(0.88, 0.985, dot(-L, uSpotDir));
        float falloff = 1.0 / (1.0 + 0.02 * d + 0.0012 * d * d);
        // Wrapped a little so the road, hit at a grazing angle, still lights up.
        float facing = clamp(dot(N, L) * 0.7 + 0.3, 0.0, 1.0);
        color += base * vec3(1.0, 0.93, 0.78) * uSpotPower * cone * falloff * facing;
      }

      // Self-lit parts such as road edges, lamps and engines.
      color = mix(color, base * uGlow, vEmissive);

      float fog = smoothstep(uFogRange.x, uFogRange.y, distanceToEye);
      vec3 fogColor = skyGradient(-V);
      outColor = vec4(mix(color, fogColor, fog), 1.0);
    }`,
  },

  // -------------------------------------------------------------------- sky
  sky: {
    vertex: `#version 300 es
    // One big triangle that covers the screen; no vertex buffer needed.
    out vec2 vScreen;
    void main() {
      vScreen = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
      gl_Position = vec4(vScreen, 0.0, 1.0);
    }`,
    fragment: `#version 300 es
    precision highp float;
    in vec2 vScreen;
    uniform vec3 uRight, uUp, uForward, uSunDisc, uCloudLight, uCloudDark;
    uniform vec2 uLens, uCloudOffset;
    uniform float uStars, uCloudDepth, uTime;
    out vec4 outColor;
    ${SKY_FUNCTION}

    float hash(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(vec3(i, 0)), hash(vec3(i + vec2(1, 0), 0)), f.x),
                 mix(hash(vec3(i + vec2(0, 1), 0)), hash(vec3(i + vec2(1, 1), 0)), f.x), f.y);
    }
    float layeredNoise(vec2 p) {
      return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 19.0) * 0.17;
    }

    void main() {
      // Direction of the view ray through this pixel.
      vec3 d = normalize(uForward + uRight * vScreen.x * uLens.x + uUp * vScreen.y * uLens.y);
      vec3 color = skyGradient(d);

      if (d.y > 0.0) {
        vec3 p = d * 130.0;
        vec3 cell = floor(p);
        float pick = hash(cell);
        float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + pick * 900.0);
        float star = step(0.992, pick) * smoothstep(0.45, 0.0, length(fract(p) - 0.5));
        color += star * twinkle * uStars * smoothstep(0.0, 0.2, d.y);
      }

      float sun = dot(d, uSunDir);
      color += uSunDisc * 0.35 * pow(max(sun, 0.0), 90.0);
      color = mix(color, uSunDisc, smoothstep(0.9975, 0.9980, sun) * step(0.001, uSunDisc.r));

      if (d.y < 0.0) {
        // A flat sea of clouds below the road: intersect the ray with a plane.
        float t = uCloudDepth / -d.y;
        vec2 p = (d.xz * t + uCloudOffset) * 0.011;
        float n = smoothstep(0.28, 0.75, layeredNoise(p + uTime * 0.01));
        vec3 clouds = mix(uCloudDark, uCloudLight, n);
        color = mix(skyGradient(d), clouds, exp(-t * 0.0032));
      }
      outColor = vec4(color, 1.0);
    }`,
  },

  // --------------------------------------------------- glows, trails, sparks
  glow: {
    vertex: `#version 300 es
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec2 aOffset;
    layout(location=2) in vec4 aColor;
    uniform mat4 uView, uProjection;
    out vec2 vOffset;
    out vec4 vColor;
    void main() {
      vOffset = aOffset;
      vColor = aColor;
      gl_Position = uProjection * uView * vec4(aPosition, 1.0);
    }`,
    fragment: `#version 300 es
    precision highp float;
    in vec2 vOffset;
    in vec4 vColor;
    out vec4 outColor;
    void main() {
      float soft = max(1.0 - length(vOffset), 0.0);
      // Drawn with additive blending, so this light is added to the scene.
      outColor = vec4(vColor.rgb * vColor.a * soft * soft, 1.0);
    }`,
  },
};
