/**
 * One shader paints every kind of world. Surfaces are cut into a few flat tones rather than blended,
 * to match the printed look of the charts. The star always stands at the origin of its system.
 */
export const PLANET_VERT = /* glsl */ `
out vec3 vObj; out vec3 vNor; out vec3 vWorld;
void main() {
  vObj = normalize(position);
  vNor = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const PLANET_FRAG = /* glsl */ `
precision highp float;
in vec3 vObj; in vec3 vNor; in vec3 vWorld;
uniform vec3 uCenter, uA, uB, uC, uD, uInk, uDark, uGround, uLamp, uWar;
uniform float uType, uSeed, uCity, uRuin, uBlight, uTime, uFine;
out vec4 o;

float h(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= .5; } return s; }
float ridge(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * (1. - abs(vn(p) * 2. - 1.)); p = p * 2.1 + 5.3; a *= .5; } return s; }
/** Distance to the nearest scattered point, and a random number belonging to it. */
vec2 cell(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 9., id = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z);
    vec3 q = g + vec3(h(i + g), h(i + g + 7.7), h(i + g + 3.1)) - f;
    float k = dot(q, q);
    if (k < d) { d = k; id = h(i + g + 19.3); }
  }
  return vec2(sqrt(d), id);
}
float cut(float v, float at) { float w = fwidth(v) * .8 + 1e-5; return smoothstep(at - w, at + w, v); }

void main() {
  vec3 n = normalize(vObj), wn = normalize(vNor);
  vec3 s = n + uSeed * 37.;
  vec3 col = uA, glow = vec3(0.);
  float land = 1., wet = 0., cloud = 0.;
  float lat = abs(n.y);

  if (uType < .5) {                       // molten
    float k = ridge(s * 2.6), q = fbm(s * 3.);
    col = mix(uA, uD, cut(q, .5));
    float crack = cut(k, .70), hot = cut(k, .78);
    col = mix(col, uB, crack);
    glow = mix(uB * crack, uC, hot) * crack;
    land = 1. - crack;
  } else if (uType < 1.5) {               // bare rock
    float q = fbm(s * 2.2);
    col = mix(uA, uB, cut(q, .52));
    col = mix(col, uC, cut(fbm(s * 5. + 4.), .62) * .8);
    for (int i = 0; i < 3; i++) {
      float f = i == 0 ? 2.1 : i == 1 ? 4.3 : 8.5;
      vec2 c = cell(s * f + float(i) * 9.);
      float r = .16 + .2 * c.y;
      col = mix(col, uD, (1. - cut(c.x, r)) * step(.35, c.y));
      col = mix(col, uC, (cut(c.x, r) - cut(c.x, r + .07)) * step(.35, c.y));
    }
  } else if (uType < 2.5) {               // desert
    float w = fbm(s * 2.);
    float b = sin((n.y * 9. + w * 7.)) * .5 + .5;
    col = mix(uA, uC, cut(b, .62));
    col = mix(col, uB, 1. - cut(b, .26));
    col = mix(col, uD, cut(ridge(s * 3.1), .74));
    col = mix(col, vec3(.96, .97, 1.), cut(lat + w * .12, .97));
    cloud = cut(fbm(s * vec3(2., 4., 2.) + uTime * .02), .66) * .5;
  } else if (uType < 4.5) {               // ocean and garden
    float sea = uType < 3.5 ? .615 : .47 + .07 * sin(uSeed * 40.);
    float e = fbm(s * 1.7) + .28 * (fbm(s * 5.) - .5);
    wet = 1. - cut(e, sea);
    land = 1. - wet;
    col = mix(uA, uB, 1. - cut(e, sea - .1));
    vec3 g = mix(uC, uD, cut(fbm(s * 3.3 + 8.) + (.35 - lat) * .35, .60));
    g = mix(g, mix(uD, uDark, .35), cut(e, sea + .15) * cut(ridge(s * 4.), .6));
    col = mix(col, g, land);
    float cap = cut(lat + (fbm(s * 4.) - .5) * .22, uType < 3.5 ? .95 : .87);
    col = mix(col, vec3(.95, .97, 1.), cap);
    land *= 1. - cap;
    cloud = cut(fbm(s * vec3(1.8, 3.6, 1.8) + vec3(uTime * .025, 0., uTime * .012)), .60);
  } else if (uType < 5.5) {               // ice
    float q = fbm(s * 2.);
    col = mix(uA, uB, cut(q, .54));
    col = mix(col, uC, cut(ridge(s * 2.4), .80));
    col = mix(col, uD, cut(q, .66));
  } else {                                // gas
    float w = fbm(s * vec3(1.6, .9, 1.6) + uTime * .012);
    float y = n.y * (5.5 + 3. * fract(uSeed * 7.)) + (w - .5) * 1.7;
    float b = vn(vec3(y * 1.35, uSeed * 90., 1.));
    col = mix(uB, uA, cut(b, .36));
    col = mix(col, uC, cut(b, .58));
    col = mix(col, uD, cut(vn(vec3(y * 3.1, 4., uSeed * 50.)), .76) * .8);
    vec3 at = normalize(vec3(sin(uSeed * 50.), -.32 + .2 * sin(uSeed * 90.), cos(uSeed * 50.)));
    vec3 t = n - at; t.y *= 2.1;
    float sp = length(t) + (w - .5) * .12;
    col = mix(col, uD, 1. - cut(sp, .30));
    col = mix(col, uC, 1. - cut(sp, .21));
    land = .0;
  }

  // ---- what people have made of it
  float where = fbm(s * 3.7 + 2.) * .75 + .25 * vn(s * 9.);
  float edge = .78 - uCity * .28 - step(.93, uCity) * .08;
  float dry = max(land, uCity > .93 ? .85 : 0.);
  float town = uCity > .01 ? cut(where, edge) * dry : 0.;
  float lamps = 0.;
  if (town > .01 && uBlight < .5) {
    // Cities are built from what the world is made of, and painted in the owner's ink.
    vec3 stone = mix(mix(vec3(.80, .82, .90), uA, .42), uInk, .26);
    vec2 blocks = cell(s * 17.);
    vec3 built = mix(stone, mix(stone, uB, .45), step(.5, blocks.y));
    built = mix(built, uDark, (1. - uFine * .4) * .22 * cut(blocks.x, .5));
    col = mix(col, built, town * (.55 + .4 * uCity));
    vec2 a = cell(s * 23.), b = cell(s * 47.);
    lamps = (1. - smoothstep(.10, .34, a.x)) * step(a.y, .30 + uCity * .7) + .8 * (1. - smoothstep(.08, .32, b.x)) * step(b.y, .2 + uCity * .7);
    lamps *= town;
  }
  if (uRuin > .02) {
    float burn = cut(fbm(s * 2.9 + 5.), .72 - uRuin * .3);
    col = mix(col, mix(uDark, vec3(.36, .22, .2), .55), burn * .85);
    lamps *= 1. - burn;
    glow *= 1. - burn * .5;
  }
  if (uBlight > .5) {
    vec3 v = vec3(.028, .04, .11);
    if (uBlight < 1.5) {                  // the Swarm grows over things
      float k = ridge(s * 2.2 + uTime * .01);
      col = mix(col * .4, v, cut(k, .46));
      glow = uWar * cut(k, .83) * .9;
    } else if (uBlight < 2.5) {           // machines build plates
      vec2 k = cell(s * 4.);
      col = mix(v, v * 2.3, step(.5, k.y));
      glow = uWar * cut(k.x, .60) * .85;
    } else {                              // the Breach unmakes them
      float k = sin(fbm(s * 1.6) * 26. + uTime * .4);
      col = mix(v, uWar * .28, cut(k, .3));
      glow = uWar * cut(k, .92);
    }
    lamps = 0.; cloud = 0.; land = 0.;
  }
  col = mix(col, vec3(.96, .97, 1.), cloud * (uType < 2.5 ? 1. : .86) * (1. - .6 * uRuin));

  // ---- light from the star, in three tones
  vec3 L = normalize(-uCenter);
  float d = dot(wn, L);
  float tone = mix(.62, .82, cut(d, .22));
  tone = mix(tone, 1., cut(d, .62));
  float day = cut(d, .0);
  vec3 lit = col * tone;
  // Never quite black: the galaxy itself gives a little light.
  vec3 night = mix(uGround * .42, col * .46, .55);
  vec3 c = mix(night, lit, day);
  c += glow * mix(1., .35, day);
  c = mix(c, uLamp, clamp(lamps, 0., 1.) * (1. - day) * (1. - cloud * .7));
  // A thin edge of air.
  vec3 V = normalize(cameraPosition - vWorld);
  float rim = 1. - max(dot(wn, V), 0.);
  if (uType > 1.5) c = mix(c, mix(uA, vec3(1.), .45), cut(rim, .80) * .5 * smoothstep(-.35, .3, d));
  o = vec4(c, 1.);
}`;

export const SUN_FRAG = /* glsl */ `
precision highp float;
in vec3 vObj; in vec3 vNor; in vec3 vWorld;
uniform vec3 uA; uniform float uTime;
out vec4 o;
float h(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float cut(float v, float at) { float w = fwidth(v) * .8 + 1e-5; return smoothstep(at - w, at + w, v); }
void main() {
  vec3 n = normalize(vObj);
  float k = vn(n * 5. + uTime * .12) * .6 + vn(n * 11. - uTime * .2) * .4;
  vec3 c = mix(uA, mix(uA, vec3(1.), .55), cut(k, .52));
  c = mix(c, uA * vec3(.93, .82, .72), 1. - cut(k, .33));
  float rim = dot(normalize(vNor), normalize(cameraPosition - vWorld));
  c = mix(uA * vec3(.98, .86, .74), c, cut(rim, .34));
  o = vec4(c, 1.);
}`;
