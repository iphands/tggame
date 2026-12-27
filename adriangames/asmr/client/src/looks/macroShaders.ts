/**
 * The Macro look's surfaces, each lit pixel by pixel: a height at every point, a slope from the
 * heights, and a photographer's lamps reflected in it. All positions are CSS pixels, y downward.
 */
import type { SceneId } from '../../../shared/src/scenes';

const HEAD = /* glsl */ `#version 300 es
precision highp float;
out vec4 frag;
uniform vec2 uRes;      // the stage, in CSS pixels
uniform float uScale;   // drawing-buffer pixels to a CSS pixel
uniform float uT;
uniform sampler2D uField; // what the finger has pressed into the surface, -1..1
uniform vec2 uGrid;       // cells in that field
uniform sampler2D uPic;   // a picture the surface needs: the charms, or the view from the window

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n + 17.1)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.03 + 7.7) * 0.28 + noise(p * 4.1 + 3.1) * 0.17; }

// A cubic blend of sixteen cells in four reads: a glossy surface would show any straight line between them.
float field(vec2 p) {
  vec2 g = p / uRes * uGrid - 0.5, i = floor(g), f = g - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w3 = f * f * f / 6.0;
  vec2 w1 = 2.0 / 3.0 - f * f * (1.0 - f * 0.5), w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 lo = (i - 0.5 + w1 / a) / uGrid, hi = (i + 1.5 + w3 / b) / uGrid;
  return (texture(uField, lo).r * a.x + texture(uField, vec2(hi.x, lo.y)).r * b.x) * a.y
       + (texture(uField, vec2(lo.x, hi.y)).r * a.x + texture(uField, hi).r * b.x) * b.y;
}

float box(vec2 q, vec2 half_, float soft) {
  vec2 d = smoothstep(half_ + soft, half_ - soft, abs(q));
  return d.x * d.y;
}
// The studio: a pale room, a big soft window up on the left, a thin strip lamp on the right.
vec3 studio(vec3 r) {
  vec3 c = mix(vec3(0.42, 0.45, 0.52), vec3(0.93, 0.95, 1.0), smoothstep(0.7, -0.9, r.y));
  vec2 q = r.xy / max(0.15, r.z + 0.35);
  float win = box(q - vec2(-0.62, -0.72), vec2(0.36, 0.3), 0.05);
  win *= 1.0 - 0.75 * box(q - vec2(-0.62, -0.72), vec2(0.014, 0.5), 0.012);
  float strip = box(q - vec2(0.95, 0.15), vec2(0.07, 0.6), 0.05);
  return c + win * vec3(3.4, 3.3, 3.1) + strip * vec3(1.2, 1.25, 1.4);
}
float lamps(vec3 r) { return dot(studio(r) - vec3(0.7), vec3(0.3)); }
const vec3 SUN = vec3(-0.52, -0.62, 0.59);
vec3 finish(vec3 c, vec2 p) {
  c = c / (1.0 + max(vec3(0), c - 0.85) * 0.55);         // bright lamps roll off instead of clipping
  c += (hash(p * 1.37) - 0.5) * 0.014;                    // film grain: also hides banding
  vec2 v = p / uRes - 0.5;
  return c * (1.0 - 0.32 * smoothstep(0.35, 0.85, length(v)));
}
vec2 at() { return vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale; }
`;

const SLIME = /* glsl */ `
uniform vec3 uBlob;       // centre and radius
uniform vec4 uPull[3];    // where it is held now, and how far that has been pulled
uniform float uShell[10];
uniform float uBow[8];    // 0 on, up to 1 peeling, 2 gone
uniform float uBowOn;
uniform vec3 uLight, uMid, uDark;
uniform float uCharms;
uniform vec3 uCharmBox;   // the square the charm picture covers: corner and side
const float PI = 3.14159265;

// How far out in the blob a point is: 0 the middle, 1 the edge. Pulled points are read where they came from.
float reach(vec2 p, out vec2 q) {
  q = p;
  float s2 = uBlob.z * uBlob.z * 0.3;
  for (int k = 0; k < 3; k++) { vec2 d = p - uPull[k].xy; q -= uPull[k].zw * exp(-dot(d, d) / s2); }
  vec2 e = (q - uBlob.xy) / (uBlob.z * vec2(1.05, 0.92));
  float a = atan(e.y, e.x);
  return length(e) / (1.0 + 0.045 * (0.62 * sin(3.0 * a + uT * 1.35) + 0.38 * sin(5.0 * a - uT * 0.9 + 1.7)));
}
float ribbonLoop(vec2 p, float side, out float along) {
  vec2 c = uBlob.xy + vec2(side * uBlob.z * 0.40, -uBlob.z * 0.70);
  vec2 d = p - c;
  float a = side * -0.42;
  d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
  along = d.x * side / (uBlob.z * 0.40);
  float wide = uBlob.z * 0.25 * (0.62 + 0.38 * along);
  return 1.0 - length(vec2(along, d.y / wide));
}
// x: height, y: what it is (0 table, 1 slime, 2 chocolate, 3 satin, 4 ribbon), z: how far out
vec3 map(vec2 p) {
  vec2 q;
  float R = uBlob.z, s = reach(p, q);
  float top = pow(max(0.0, 1.0 - pow(s, 2.5)), 0.5) * R * 0.44;
  vec3 m = vec3(top, s < 1.0 ? 1.0 : 0.0, s);
  if (s < 1.0) m.x += field(p) * R * 0.2 * smoothstep(1.0, 0.7, s);
  vec2 e = (p - uBlob.xy) / (R * vec2(1.05, 0.92));
  float turn = (atan(e.y, e.x) + PI) / (2.0 * PI), d = length(p - uBlob.xy);
  float crack = turn * 10.0 + (noise(p / 11.0) - 0.5) * 0.16 * smoothstep(0.1, 0.6, s);
  int si = int(mod(floor(crack), 10.0));
  if (s < 1.02 && uShell[si] > 0.5) {
    float f = fract(crack), edge = min(f, 1.0 - f) * 0.628 * d;
    float side = min(edge, (1.02 - s) * R);
    m = vec3(top + 9.0 * smoothstep(0.0, 9.0, side) + (noise(p / 26.0) - 0.5) * 2.2, 2.0, s);
  }
  int bi = int(min(7.0, floor(turn * 8.0)));
  float peel = uBow[bi];
  if (s < 1.03 && peel < 1.5) {
    float open = peel * 0.85;                           // the cloth rolls back from the middle outward
    if (s > open) {
      float f = fract(turn * 8.0), hem = min(f, 1.0 - f) * 0.785 * d;
      float roll = peel > 0.01 ? exp(-pow((s - open) * 9.0, 2.0)) * 16.0 : 0.0;
      float folds = sin(turn * 2.0 * PI * 40.0 + noise(p / 40.0) * 2.5) * 2.4 * smoothstep(0.08, 0.7, s);
      m = vec3(top + 14.0 + folds + roll - 5.0 * exp(-hem * 0.5), 3.0, s);
      vec2 a = abs(p - uBlob.xy);
      float band = R * 0.085 - min(a.x, a.y);
      if (band > 0.0) m = vec3(top + 21.0 + 3.0 * smoothstep(0.0, 4.0, band) + sin(min(a.x, a.y) * 1.1) * 0.5, 4.0, s);
    }
  }
  if (uBowOn > 0.5) {
    vec2 k = p - uBlob.xy - vec2(0.0, -R * 0.62);
    for (float side = -1.0; side < 2.0; side += 2.0) {   // two tails, then two loops
      float y = k.y / (R * 0.95), x = side * R * (0.05 + 0.42 * y - 0.10 * sin(y * 5.0));
      float w = R * (0.05 + 0.075 * y) - abs(k.x - x);
      if (y > 0.0 && y < 1.0 - 0.10 * abs(k.x - x) / (R * 0.06) && w > 0.0)
        m = vec3(top + 26.0 + 3.5 * smoothstep(0.0, 5.0, w) + sin(y * 9.0 + side) * 6.0, 4.0, s);
    }
    for (float side = -1.0; side < 2.0; side += 2.0) {
      float along, l = ribbonLoop(p, side, along);
      if (l > 0.0) {
        float pleat = sin((p.y - uBlob.y + R * 0.70) / (0.35 + 0.65 * (along + 1.0)) * 0.42) * 3.2 * (1.0 - along * 0.6);
        m = vec3(top + 34.0 + R * 0.2 * sqrt(min(1.0, l * 1.6)) + pleat, 4.0, s);
      }
    }
    float knot = 1.0 - length(k / (R * vec2(0.115, 0.135)) );
    if (knot > 0.0) m = vec3(top + 46.0 + R * 0.12 * sqrt(knot) + sin(k.x * 0.7) * 1.4, 4.0, s);
  }
  return m;
}
vec3 satin(vec3 n, vec3 base, vec2 p) {
  float along = pow(max(0.0, 1.0 - abs(n.x * 0.75 + n.y * 0.55 + 0.12)), 5.0);   // cloth shines in streaks
  float lit = max(0.0, dot(n, SUN));
  return base * (0.60 + 0.52 * lit) + vec3(1.0, 0.9, 0.93) * along * 0.34 * lit + (hash(floor(p * 1.5)) - 0.5) * 0.02;
}
void main() {
  vec2 p = at();
  vec3 m = map(p);
  float e = 1.1;
  vec3 mx = map(p + vec2(e, 0)), my = map(p + vec2(0, e));
  vec3 n = normalize(vec3(-(mx.x - m.x) / e, -(my.x - m.x) / e, 1.0));
  if (mx.y != m.y || my.y != m.y) n = normalize(vec3(n.xy * 0.35, n.z));
  // whatever stands higher toward the lamp throws a soft shadow here
  float near = map(p + SUN.xy * 13.0).x - m.x, far = map(p + SUN.xy * 30.0).x - m.x;
  float shade = 1.0 - 0.3 * smoothstep(5.0, 18.0, near) - 0.2 * smoothstep(16.0, 40.0, far);
  vec3 col;
  // the table: brown cloth printed with pink polka dots, as in the Original,
  // with the blob's shadow and the light that came through it still doing their work
  vec2 q;
  float under = reach(p - uBlob.z * vec2(0.07, 0.10), q);
  vec3 cloth = mix(vec3(0.235, 0.125, 0.058), vec3(0.135, 0.068, 0.030), p.y / uRes.y);
  cloth *= 0.97 + (fbm(p / 3.0) - 0.5) * 0.08;                    // the weave of the cloth
  vec2 pg = p / 58.0; pg.x += 0.5 * mod(floor(pg.y), 2.0);        // staggered polka dots
  vec2 pid = floor(pg), pf = fract(pg) - 0.5;
  float prad = 0.20 + 0.05 * hash(pid + 3.0);
  float pdot = smoothstep(prad + 0.03, prad - 0.03, length(pf));
  vec3 pink = mix(vec3(0.93, 0.55, 0.68), vec3(0.98, 0.78, 0.85), hash(pid + 7.0));
  vec3 printed = pink * (0.94 + 0.12 * (0.5 - pf.y)) + smoothstep(0.10, 0.0, length(pf - vec2(-0.06, -0.07))) * 0.22;
  cloth = mix(cloth, printed, pdot * 0.96);
  vec3 sheet = cloth * (1.02 - 0.16 * p.y / uRes.y);
  float dark = 1.0 - smoothstep(0.80, 1.36, under);
  float bare = 1.0 - uBowOn * 0.7;
  vec3 table = sheet * (1.0 - 0.52 * dark) + uMid * dark * 0.34 * bare;
  if (m.y < 0.5) {
    col = table;
  } else if (m.y < 1.5) {
    float thick = clamp(m.x / (uBlob.z * 0.44), 0.0, 1.0);
    vec2 in_ = p - n.xy * m.x * 0.42;                      // seen through the goo: bent by its slope
    float swirl = fbm(in_ / (uBlob.z * 0.35) + vec2(fbm(in_ / 70.0 + uT * 0.03) * 1.8, uT * 0.02));
    col = mix(uLight, uMid, smoothstep(0.05, 0.75, thick));
    col = mix(col, uDark, 0.30 * smoothstep(0.55, 0.25, swirl) * thick);
    col = mix(col, uLight * 1.05, 0.5 * smoothstep(0.55, 0.8, swirl));
    // small air bubbles, at two depths
    for (float l = 0.0; l < 2.0; l++) {
      float cs = 30.0 - l * 13.0;
      vec2 g = p - n.xy * m.x * (0.25 + 0.3 * l), id = floor(g / cs);
      vec2 r = hash2(id + l * 31.0);
      float rad = cs * (0.05 + 0.13 * r.y) * step(0.55, r.x), d = length(fract(g / cs) * cs - cs * (0.3 + 0.4 * r));
      col += (smoothstep(rad + 0.8, rad - 0.4, d) * smoothstep(rad * 0.45, rad, d)) * 0.17 * thick;
    }
    if (uCharms > 0.5) {
      vec4 sh = texture(uPic, (in_ - vec2(5.0, 8.0) - uCharmBox.xy) / uCharmBox.z, 2.5);
      col *= 1.0 - 0.30 * sh.a;
      vec4 c = texture(uPic, (in_ - uCharmBox.xy) / uCharmBox.z);
      col = col * (1.0 - c.a) + mix(c.rgb, col * c.a, 0.14);
    }
    // light that went in at the window side glows out of the far side
    float through = pow(max(0.0, dot(n, normalize(vec3(0.5, 0.6, 0.45)))), 2.0);
    col *= 0.74 + 0.36 * max(0.0, dot(n, SUN));
    col += uLight * through * 0.30;
    vec2 gl = floor(p / 3.0);
    float fleck = step(0.988, hash(gl)) * pow(max(0.0, dot(n, normalize(vec3(hash2(gl + 3.0) * 1.2 - 0.6, 1.0)))), 40.0);
    col += fleck * 0.55;
    float fres = 0.045 + 0.55 * pow(1.0 - n.z, 3.0);
    col += studio(reflect(vec3(0, 0, -1), n)) * fres + max(0.0, lamps(reflect(vec3(0, 0, -1), n))) * 0.26;
    col = mix(table, col, smoothstep(1.0, 0.985, m.z));
  } else if (m.y < 2.5) {
    vec3 r = reflect(vec3(0, 0, -1), n);
    float bloom = fbm(p / 38.0);
    col = mix(vec3(0.27, 0.125, 0.06), vec3(0.40, 0.205, 0.105), bloom) * (0.45 + 0.85 * max(0.0, dot(n, SUN)));
    col += studio(r) * 0.055 + max(0.0, lamps(r)) * 0.20;
    vec2 g = p / 17.0, id = floor(g);                       // sugar pearls
    vec2 o = 0.3 + 0.4 * hash2(id);
    float d = length(fract(g) - o), pr = 0.13 + 0.06 * hash(id + 9.0);
    if (hash(id + 4.0) > 0.72 && d < pr) {
      vec3 pn = normalize(vec3((fract(g) - o) / pr, 0.8));
      col = mix(vec3(1.0, 0.72, 0.82), vec3(1.0, 0.97, 0.93), step(0.5, hash(id + 2.0))) * (0.45 + 0.6 * max(0.0, dot(pn, SUN))) + pow(max(0.0, dot(pn, SUN)), 20.0) * 0.5;
    }
  } else {
    vec3 cloth = m.y < 3.5 ? vec3(0.93, 0.56, 0.69) : vec3(0.80, 0.20, 0.38);
    col = satin(n, cloth, p);
    if (m.y < 3.5) {                                          // woven dots
      vec2 g = p / 22.0; g.x += 0.5 * mod(floor(g.y), 2.0);
      col = mix(col, col * 1.12 + 0.14, smoothstep(0.17, 0.13, length(fract(g) - 0.5)));
    }
  }
  if (m.y > 0.5) col *= m.y < 1.5 ? mix(1.0, shade, 0.75) : shade;
  frag = vec4(finish(col, p), 1.0);
}`;

const RAIN = /* glsl */ `
uniform vec3 uRun[16];  // drops on the move: where, and how big
// a drop here: how deep into it we are (0 outside), and which way its surface leans
float drops(vec2 p, float cs, float keep, float seed, out vec2 lean) {
  vec2 id = floor(p / cs);
  lean = vec2(0);
  float best = 0.0;
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) {
    vec2 c = id + vec2(i, j), r = hash2(c + seed);
    if (hash(c + seed + 5.0) > keep) continue;
    float life = fract(uT * 0.012 * (0.5 + r.x) + r.y);
    float rad = cs * (0.16 + 0.26 * r.x) * smoothstep(0.0, 0.25, life) * smoothstep(1.0, 0.94, life);
    vec2 d = p - (c + 0.25 + 0.5 * r) * cs;
    d.x *= 1.0 + 0.12 * sin(d.y * 0.4 + r.y * 9.0);
    float k = 1.0 - length(d) / max(0.01, rad);
    if (k > best) { best = k; lean = d / rad; }
  }
  return best;
}
void main() {
  vec2 p = at(), uv = p / uRes;
  float wiped = clamp(field(p), 0.0, 1.0);
  float fog = 1.0 - smoothstep(0.12, 0.6, wiped + (fbm(p / 9.0) - 0.5) * 0.14);
  vec3 sharp = textureLod(uPic, uv, 1.2).rgb * 1.45 + 0.015;
  vec3 blur = vec3(0);
  for (int i = 0; i < 6; i++) blur += textureLod(uPic, uv + vec2(cos(float(i) * 1.05), sin(float(i) * 1.05)) * 0.018, 5.2).rgb;
  blur /= 6.0;
  vec3 mist = blur * 0.72 + vec3(0.20, 0.245, 0.30) + (fbm(p / 60.0) - 0.5) * 0.05 + (noise(p * 0.9) - 0.5) * 0.035;
  vec3 col = mix(sharp, mist, fog);
  // rain falling beyond the glass, seen only where it is clear
  float line = hash(vec2(floor(p.x / 3.0 + p.y * 0.05), 3.0));
  float fall = fract(p.y / 340.0 - uT * (1.6 + line) + line * 9.0);
  col += (1.0 - fog) * smoothstep(0.90, 1.0, fall) * step(0.6, line) * 0.10;
  vec2 a, b, lean = vec2(0);
  float small = drops(p, 15.0, 0.55 * fog + 0.12, 1.0, a);
  float big = drops(p, 46.0, 0.42, 7.0, b);
  float d = big > 0.0 ? big : small;
  lean = big > 0.0 ? b : a;
  for (int i = 0; i < 16; i++) {
    vec2 v = p - uRun[i].xy;
    v.y *= v.y < 0.0 ? 0.62 : 1.0;                      // a running drop has a tail above it
    float k = 1.0 - length(v) / max(0.01, uRun[i].z);
    if (uRun[i].z > 0.5 && k > 0.0) { d = max(k, 0.02); lean = v / uRun[i].z; }
  }
  if (d > 0.0) {
    float edge = smoothstep(0.0, 0.16, d);
    vec3 in_ = textureLod(uPic, clamp(uv * vec2(1, 1) - lean * vec2(0.16, 0.26), 0.01, 0.99), 1.0).rgb;   // a drop shows the world upside down
    float r = length(lean);
    vec3 w = in_ * (1.7 - 0.9 * r * r) + mist * 0.30 + vec3(0.5, 0.62, 0.8) * 0.24 * smoothstep(0.2, 1.0, dot(lean, vec2(0.45, 0.75)));
    w += smoothstep(0.30, 0.12, length(lean - vec2(-0.38, -0.42))) * 0.75;
    col = mix(col, w, edge);
  }
  frag = vec4(finish(col, p), 1.0);
}`;

const BUBBLES = /* glsl */ `
uniform float uGap; // from one bubble to the next
vec2 cell(vec2 p) {
  float row = uGap * 0.866, best = 1e9;
  vec2 c = vec2(0);
  float r0 = floor(p.y / row);
  for (float j = -1.0; j < 2.0; j++) {
    float r = r0 + j, off = mod(r, 2.0) * 0.5;
    vec2 k = vec2((floor(p.x / uGap - off) + off + 0.5) * uGap, (r + 0.5) * row);
    float d = dot(p - k, p - k);
    if (d < best) { best = d; c = k; }
  }
  return c;
}
float height(vec2 p) {
  vec2 c = cell(p), d = (p - c) / (uGap * 0.45);
  float r = dot(d, d), flat_ = clamp(field(c), 0.0, 1.0);
  float full = pow(max(0.0, 1.0 - pow(r, 1.7)), 0.55) * uGap * 0.30;
  float a = atan(d.y, d.x), id = hash(c);
  float limp = max(0.0, 1.0 - r) * uGap * (0.05 + 0.07 * abs(sin(a * (2.0 + floor(id * 3.0)) + id * 9.0 + noise(d * 2.5 + id * 40.0) * 4.0)));
  return mix(full, limp, flat_) + (fbm(p / 46.0) - 0.5) * 3.0 + noise(p / 9.0) * 0.25;
}
void main() {
  vec2 p = at();
  float e = 0.9, h = height(p);
  vec3 n = normalize(vec3(-(height(p + vec2(e, 0)) - h) / e, -(height(p + vec2(0, e)) - h) / e, 1.0));
  vec2 c = cell(p), d = (p - c) / (uGap * 0.45);
  float r = length(d), flat_ = clamp(field(c), 0.0, 1.0);
  // what it is wrapped round: a sheet of card, two colours meeting in a wave
  vec2 s = p + n.xy * 16.0;
  float wave = smoothstep(-2.0, 2.0, s.y - uRes.y * 0.5 - sin(s.x / uRes.x * 5.0 + 0.6) * uRes.y * 0.17);
  vec3 col = mix(vec3(0.98, 0.70, 0.62), vec3(0.42, 0.60, 0.90), wave) * (1.03 - 0.12 * p.y / uRes.y);
  col *= 1.0 - 0.30 * smoothstep(0.72, 0.98, r) * smoothstep(1.16, 1.0, r) * (1.0 - 0.5 * flat_);        // the welded rim
  col *= 1.0 - 0.17 * smoothstep(1.3, 0.2, length(d - vec2(0.28, 0.36))) * step(1.0, r) ;
  col *= 0.86 + 0.24 * max(0.0, dot(n, SUN));
  vec3 rr = reflect(vec3(0, 0, -1), n);
  float fres = 0.05 + 0.6 * pow(1.0 - n.z, 2.5);
  col = mix(col, studio(rr), min(0.55, fres * 0.5)) + max(0.0, lamps(rr)) * (r < 1.0 ? 0.36 : 0.14);
  col += smoothstep(0.55, 0.95, dot(normalize(d + 1e-4), normalize(vec2(0.5, 0.65)))) * smoothstep(0.55, 0.85, r) * smoothstep(1.0, 0.9, r) * 0.20 * (1.0 - flat_);
  frag = vec4(finish(col, p), 1.0);
}`;

const PAPER = /* glsl */ `
// one size of crumple: every little facet leans its own way; w is how near its edge we are
vec3 facets(vec2 p, float size, float seed) {
  p = p / size + (vec2(noise(p / size * 0.7 + seed), noise(p / size * 0.7 + seed + 40.0)) - 0.5) * 0.9;
  vec2 i = floor(p);
  float a = 9.0, b = 9.0;
  vec2 who = vec2(0);
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 c = i + vec2(x, y);
    float d = length(p - c - hash2(c + seed));
    if (d < a) { b = a; a = d; who = c; } else if (d < b) b = d;
  }
  return vec3(hash2(who + seed + 3.0) - 0.5, smoothstep(0.10, 0.0, b - a));
}
void main() {
  vec2 p = at();
  float f = clamp(field(p), 0.0, 1.0), rough = 0.26 + 0.74 * f;
  vec3 a = facets(p, 118.0, 1.0), b = facets(p, 47.0, 12.0), c = facets(p, 19.0, 33.0);
  vec2 lean = a.xy * 0.75 * rough + b.xy * (0.13 + 0.85 * f) + c.xy * 0.55 * f * f;
  lean += (vec2(noise(p / 150.0), noise(p / 150.0 + 9.0)) - 0.5) * 0.34 + (vec2(noise(p / 1.7), noise(p / 1.7 + 5.0)) - 0.5) * 0.035;
  vec3 n = normalize(vec3(lean, 1.0));
  vec3 r = reflect(vec3(0, 0, -1), n);
  float crease = max(a.z * rough, max(b.z * f, c.z * f * 0.7));
  vec3 tint = mix(vec3(0.95, 0.66, 0.60), vec3(0.98, 0.79, 0.66), noise(p / 240.0 + n.xy));   // rose gold
  vec3 room = studio(r);
  float bands = 0.5 + 0.5 * sin(r.x * 9.0 + r.y * 7.0 + 1.0);                        // things in the room, smeared
  vec3 col = tint * (room * 0.62 + 0.20 + bands * bands * 0.42);
  col *= 0.74 + 0.50 * max(0.0, dot(n, SUN));
  col += tint * crease * 0.30 * (0.4 + max(0.0, dot(n, SUN)));
  frag = vec4(finish(col, p), 1.0);
}`;

const KEYS = /* glsl */ `
uniform float uPress[12]; // how strongly each bar is still ringing
vec2 span(float i) { return vec2(0.075 + 0.017 * i, 0.925 - 0.017 * i) * uRes.y; }
float bar(vec2 p, float i, out float inside) {
  float kw = uRes.x / 12.0, ring = uPress[int(i)];
  vec2 s = span(i);
  float gap = min(5.0, kw * 0.07);
  vec2 c = vec2((i + 0.5) * kw, (s.x + s.y) * 0.5), hs = vec2(kw * 0.5 - gap, (s.y - s.x) * 0.5);
  float rd = min(9.0, hs.x * 0.4);
  vec2 q = abs(p - c) - hs + rd;
  inside = rd - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
  float x = (p.x - c.x) / hs.x;
  return (9.0 + kw * 0.10) * sqrt(max(0.0, 1.0 - x * x * 0.72)) * smoothstep(0.0, 6.0, inside) - ring * 3.0 + sin(p.y / 23.0 - uT * 40.0) * ring * 0.7;
}
void main() {
  vec2 p = at();
  float kw = uRes.x / 12.0, i = clamp(floor(p.x / kw), 0.0, 11.0), in_, tmp;
  float h = bar(p, i, in_), e = 1.0;
  vec3 n = normalize(vec3(-(bar(p + vec2(e, 0), i, tmp) - h) / e, -(bar(p + vec2(0, e), i, tmp) - h) / e, 1.0));
  vec2 s = span(i);
  float cx = (i + 0.5) * kw, ring = uPress[int(i)];
  // the frame underneath: dark cloth, two rails, and the shadow of the bars
  vec3 col = vec3(0.10, 0.12, 0.16) + (noise(p / vec2(1.4, 1.1)) - 0.5) * 0.035;
  for (float k = 0.0; k < 2.0; k++) {
    vec2 a = span(0.0), b = span(11.0);
    float y = mix(mix(a.x, a.y, 0.2 + 0.6 * k), mix(b.x, b.y, 0.2 + 0.6 * k), p.x / uRes.x), d = abs(p.y - y) / 13.0;
    if (d < 1.0) col = vec3(0.62, 0.56, 0.47) * (0.35 + 0.65 * sqrt(1.0 - d * d));
  }
  if (in_ <= 0.0) {
    float under = 0.0;
    float j = clamp(floor((p.x - 9.0) / kw), 0.0, 11.0);
    bar(p - vec2(9.0, 12.0), j, under);
    col *= 1.0 - 0.6 * smoothstep(-8.0, 5.0, under);
  } else {
    vec2 g = vec2(p.x / 9.0 + i * 37.0, p.y / 210.0 + i * 5.0);
    float grain = fbm(g + fbm(g * 0.5) * 2.4), fine = noise(vec2(p.x * 0.9 + i * 11.0, p.y / 34.0));
    vec3 wood = mix(vec3(0.27, 0.085, 0.045), vec3(0.70, 0.31, 0.15), smoothstep(0.22, 0.78, grain));
    wood = mix(wood, vec3(0.86, 0.52, 0.27), 0.35 * i / 11.0) * (0.86 + 0.24 * fine);
    vec3 r = reflect(vec3(0, 0, -1), n);
    vec3 w = wood * (0.42 + 0.78 * max(0.0, dot(n, SUN)));
    // one tall window reflected the length of the bars, and the strip lamp
    float win = smoothstep(0.10, 0.0, abs(r.x + 0.34)) * smoothstep(0.02, 0.12, fract(p.y / uRes.y * 1.0 + 0.92)) * smoothstep(uRes.y * 0.62, uRes.y * 0.2, p.y);
    w += win * vec3(0.55, 0.53, 0.5) + studio(r) * (0.03 + 0.25 * pow(1.0 - n.z, 3.0));
    w += wood * ring * 0.9 + vec3(1.0, 0.75, 0.42) * ring * 0.16;
    for (float k = 0.0; k < 2.0; k++) {                   // a brass pin over each rail
      vec2 a = span(0.0), b = span(11.0);
      float y = mix(mix(a.x, a.y, 0.2 + 0.6 * k), mix(b.x, b.y, 0.2 + 0.6 * k), cx / uRes.x), rad = min(6.5, kw * 0.12);
      vec2 d = (p - vec2(cx, y)) / rad;
      if (length(d) < 1.5) w *= 0.6 + 0.4 * smoothstep(1.0, 1.5, length(d));
      if (length(d) < 1.0) { vec3 pn = normalize(vec3(d, 0.7)); w = vec3(0.86, 0.64, 0.30) * (0.3 + 0.8 * max(0.0, dot(pn, SUN))) + pow(max(0.0, dot(pn, SUN)), 14.0) * 0.6; }
    }
    col = mix(col, w, smoothstep(0.0, 1.2, in_));
  }
  frag = vec4(finish(col, p), 1.0);
}`;

const SAND = /* glsl */ `
uniform vec4 uStone[3]; // the pebbles: middle, half width, half height
float height(vec2 p) { return field(p) * 8.0 + (fbm(p / 260.0) - 0.5) * 60.0; }
void main() {
  vec2 p = at();
  float e = 1.6, h = height(p);
  vec2 g = vec2(height(p + vec2(e, 0)) - h, height(p + vec2(0, e)) - h) / e;
  vec2 px = floor(p * uScale);
  vec2 rough = hash2(px) - 0.5;
  vec3 n = normalize(vec3(-g + rough * 0.42, 1.0));
  vec3 low = normalize(vec3(-0.74, -0.52, 0.42));        // the sun is nearly down, so every line shows
  float lit = max(0.0, dot(n, low));
  float speck = hash(px + 7.0);
  vec3 grain = mix(vec3(0.80, 0.68, 0.55), vec3(0.97, 0.90, 0.80), speck);
  grain = mix(grain, vec3(0.52, 0.40, 0.33), step(0.955, hash(px + 19.0)) * 0.6);
  vec3 col = grain * (lit * vec3(1.62, 1.40, 1.16) + vec3(0.25, 0.28, 0.38));
  col += step(0.9975, hash(px + 31.0)) * pow(lit, 2.0) * 0.7;
  for (int i = 0; i < 3; i++) {
    vec4 s = uStone[i];
    vec2 d = (p - s.xy) / s.zw, away = (p - s.xy - s.zw * vec2(0.42, 0.34)) / (s.zw * 1.12);
    col *= 1.0 - 0.55 * smoothstep(1.12, 0.62, length(away));
    float r = length(d) * (1.0 + 0.05 * sin(atan(d.y, d.x) * 3.0 + float(i) * 2.0));
    if (r < 1.0) {
      vec3 sn = normalize(vec3(d * 1.05, sqrt(max(0.0, 1.0 - r * r)) + 0.12));
      vec3 rr = reflect(vec3(0, 0, -1), sn);
      vec3 rock = mix(vec3(0.16, 0.17, 0.20), vec3(0.30, 0.31, 0.35), fbm(p / 13.0 + float(i) * 8.0));
      float vein = smoothstep(0.035, 0.0, abs(fbm(p / 70.0 + float(i) * 3.3) - 0.5));
      rock = mix(rock, vec3(0.75, 0.74, 0.72), vein * 0.5);
      vec3 st = rock * (0.35 + 1.1 * max(0.0, dot(sn, low))) + studio(rr) * 0.05 + max(0.0, lamps(rr)) * 0.13;
      st += vec3(0.8, 0.66, 0.5) * 0.16 * smoothstep(0.55, 1.0, r) * smoothstep(-0.2, 0.8, dot(normalize(d), vec2(0.5, 0.7)));
      col = mix(col, st, smoothstep(1.0, 0.98, r));
    }
  }
  frag = vec4(finish(col, p), 1.0);
}`;

export const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

export const FRAGMENTS: Record<SceneId, string> = {
  slime: HEAD + SLIME,
  rain: HEAD + RAIN,
  bubbles: HEAD + BUBBLES,
  paper: HEAD + PAPER,
  keys: HEAD + KEYS,
  sand: HEAD + SAND,
};
