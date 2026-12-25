import * as THREE from 'three';
import { lamplit } from './lamplight.ts';
import { SURFACE_GLSL, surfaces } from './materials.ts';
import { billows } from './noise.ts';

/**
 * Which rooms are lit, from any distance. Close up it's one room at a time. Further off, where a room
 * is smaller than a pixel, neighbours join into groups that are always a few pixels wide, so towns
 * twinkle without crawling and the same building looks the same however it's drawn.
 */
export const LIT_ROOMS = `
  float wHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float litGroup(vec2 room, vec2 level, float seed, float chance) {
    float id = wHash(vec3(floor(room / exp2(level)), seed + dot(level, vec2(7.0, 3.0))));
    return level.x + level.y < 0.5 ? step(1.0 - chance, id) : chance * mix(0.45, pow(id, 4.0) * 5.0, 0.8);
  }
  float litRooms(vec2 room, vec2 size, float seed, float chance) {
    // Across and up are grouped apart, since a wall seen side-on squeezes only one of them.
    vec2 level = clamp(log2(size * 2.4), 0.0, 9.0); vec2 at = floor(level); vec2 t = smoothstep(0.55, 1.0, fract(level));
    return mix(
      mix(litGroup(room, at, seed, chance), litGroup(room, at + vec2(1.0, 0.0), seed, chance), t.x),
      mix(litGroup(room, at + vec2(0.0, 1.0), seed, chance), litGroup(room, at + 1.0, seed, chance), t.x), t.y);
  }`;

export interface FacadeUniforms {
  night: { value: number };
  /** Share of rooms still lit, 0 to 1. */
  awake: { value: number };
  top: { value: THREE.Color };
  horizon: { value: THREE.Color };
}

/**
 * Everything on a wall is drawn here rather than modelled. The `wall` attribute
 * carries bay, floor, seed (negative without shops) and style + 4 * era + 24 * floors.
 * A bay of -1 is plain, and -2 is a roof. Plain with no seed is a wall shared with next door.
 */
export function facadeMaterial(u: FacadeUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    lamplit(s);
    Object.assign(s.uniforms, { uNight: u.night, uAwake: u.awake, uTop: u.top, uHorizon: u.horizon, uNoise: { value: billows() }, ...surfaces });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 wall; varying vec4 vWall; varying vec3 vSpot; varying vec3 vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall; vSpot = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vWall; varying vec3 vSpot; varying vec3 vOut;
        uniform float uNight, uAwake; uniform vec3 uTop, uHorizon; uniform sampler2D uNoise;
        ${SURFACE_GLSL}
        ${LIT_ROOMS}
        float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
        float line(float x, float at, float half_, float w) { return 1.0 - smoothstep(half_, half_ + w * 1.5, abs(x - at)); }

        /** Looks through the glass into a box-shaped room. p is where the eye enters, d the way it looks. */
        vec3 roomSeen(vec2 p, vec3 d, float id, float lit, vec3 warmth, out float glow) {
          vec3 inv = 1.0 / max(abs(d), vec3(0.0001));
          float tx = (d.x > 0.0 ? 1.0 - p.x : p.x) * inv.x;
          float ty = (d.y > 0.0 ? 1.0 - p.y : p.y) * inv.y;
          float t = min(min(tx, ty), inv.z);
          vec3 h = vec3(p, 0.0) + d * t;
          float tone = 0.55 + 0.4 * wHash(vec3(id, 3.0, 7.0));
          vec3 c = vec3(tone, tone * 0.97, tone * 0.91);
          glow = 0.0;
          if (t == ty && d.y > 0.0) {
            c *= 0.9;
            glow = band(fract(h.x * 3.0), 0.3, 0.7, 0.04) * band(fract(h.z * 2.0), 0.2, 0.8, 0.04);
          } else if (t == ty) {
            c = vec3(0.30, 0.25, 0.21) * (0.7 + 0.5 * tone);
          } else {
            float along = t == tx ? h.z : h.x;
            float furniture = step(h.y, 0.18 + 0.32 * wHash(vec3(floor(along * 5.0), id, 1.0)));
            c = mix(c * (t == tx ? 0.8 : 1.0), vec3(0.20, 0.18, 0.17), furniture * 0.75);
          }
          return c * warmth * lit * (1.0 - 0.45 * h.z) * (0.62 + 0.38 * h.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 bump = vec3(0.0, 0.0, 0.86);
        float pane = 0.0; vec3 inside = vec3(0.0); vec2 tilt = vec2(0.0); vec3 glassTint = vec3(1.0); float coated = 0.0;
        vec3 outward = normalize(vOut) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 along3 = vec3(outward.z, 0.0, -outward.x);
        float along = dot(vSpot, along3);
        float grime = texture2D(uNoise, vec2(along / 38.0, vSpot.y / 90.0)).r - 0.5;
        float streak = texture2D(uNoise, vec2(along / 5.0, vSpot.y / 70.0)).r - 0.5;
        if (vWall.x < -2.5) {
          // Pitched roofs: rows of shingles, or of clay barrel tiles that stand up enough to catch the light.
          vec2 down = normalize(outward.xz + 1e-5);
          float across = dot(vSpot.xz, vec2(-down.y, down.x));
          float up = vSpot.y / max(0.2, length(outward.xz));
          bool tile = vWall.w > 0.5;
          vec2 q = tile ? vec2(across / 0.26, up / 0.4) : vec2(across / 0.34, up / 0.2);
          vec2 qw = fwidth(q);
          float fine = 1.0 - smoothstep(0.25, 0.8, max(qw.x, qw.y));
          float rowOf = floor(q.y);
          vec2 one = vec2(floor(q.x + (tile ? 0.0 : 0.5 * mod(rowOf, 2.0))), rowOf);
          float tone = wHash(vec3(one, 3.0)) - 0.5;
          float worn = texture2D(uNoise, vec2(across, up) / 19.0).r - 0.5;
          diffuseColor.rgb *= 1.0 + tone * (tile ? 0.34 : 0.2) * fine + worn * 0.45;
          diffuseColor.rgb *= 1.0 - fine * 0.34 * (1.0 - smoothstep(0.0, 0.24, fract(q.y)));
          if (tile) diffuseColor.rgb *= 1.0 - fine * 0.4 * pow(abs(fract(q.x) - 0.5) * 2.0, 3.0);
          bump = vec3(tile ? sin(fract(q.x) * 6.2832) * 0.5 * fine : 0.0, 0.0, 0.82);
        } else if (vWall.x < -1.5) {
          float patchy = texture2D(uNoise, vSpot.xz / 23.0).r - 0.5;
          float seam = line(fract(vSpot.x / 2.4), 0.5, 0.012, fwidth(vSpot.x / 2.4)) * (1.0 - smoothstep(0.1, 0.4, fwidth(vSpot.x / 2.4)));
          diffuseColor.rgb *= mix(vec3(1.0), mix(matColour(5.0, vSpot.xz / 3.7), matColour(5.0, vSpot.zx / 13.1), 0.55), 0.6) * (1.0 + patchy * 0.6 - seam * 0.16);
          bump = matSurface(5.0, vSpot.xz / 3.7) * vec3(0.5, 0.5, 1.0);
        } else if (vWall.x < 0.0 || !gl_FrontFacing) {
          vec2 q = abs(outward.y) > 0.6 ? vSpot.xz : vec2(along, vSpot.y);
          // Two sizes at once, turned against each other, so the eye finds no repeat.
          diffuseColor.rgb *= mix(vec3(1.0), mix(matColour(5.0, q / 2.6), matColour(5.0, q.yx / 9.7), 0.6), 0.45) * (1.0 + grime * 0.4 + streak * 0.2);
          vec2 slab = q / vec2(3.6, 3.2); vec2 sw = fwidth(slab) + 0.0005;
          float cut = max(line(fract(slab.x), 0.5, 0.004, sw.x), line(fract(slab.y), 0.5, 0.004, sw.y)) * (1.0 - smoothstep(0.05, 0.25, max(sw.x, sw.y)));
          bump = matSurface(5.0, q / 2.6) * vec3(0.35, 0.35, 1.0);
          if (abs(vWall.z) < 0.5 && vWall.w > 0.5) {
            // Boards or bare render, and never the good paint.
            float boards = 4.0; float lap = vSpot.y / 0.19; float lapW = fwidth(lap);
            cut = 0.0;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))), 0.45) * mix(vec3(1.0), matColour(boards, q / 2.2), 0.7) * 0.92;
            bump = matSurface(boards, q / 2.2) * vec3(0.4, 0.4, 1.0);
            diffuseColor.rgb *= 1.0 - step(vWall.w, 1.5) * 0.26 * line(fract(lap), 0.04, 0.05, lapW) * (1.0 - smoothstep(0.25, 0.7, lapW));
          }
          diffuseColor.rgb *= 1.0 - cut * 0.3;
          // The end of a brick house is brick right up to the ridge.
          if (diffuseColor.r > diffuseColor.b * 3.2 && abs(outward.y) < 0.5) { diffuseColor.rgb *= matColour(3.0, vec2(along, vSpot.y) / 2.6); bump = matSurface(3.0, vec2(along, vSpot.y) / 2.6); }
        } else {
          vec2 g = vWall.xy; vec2 f = fract(g); vec2 cell = floor(g + 0.0001); vec2 w = fwidth(g) + 0.0005;
          float seed = abs(vWall.z);
          float packed = floor(vWall.w + 0.5);
          float style = mod(packed, 4.0);
          float era = mod(floor(packed / 4.0), 6.0);
          float floors = floor(packed / 24.0);
          float shown = 1.0 - smoothstep(0.30, 0.95, max(w.x, w.y));
          float near = 1.0 - smoothstep(0.02, 0.09, max(w.x, w.y));
          float pick = wHash(vec3(seed, 5.0, 2.0));
          vec3 trimColor = mix(diffuseColor.rgb, vec3(0.80, 0.77, 0.71), era > 3.5 ? 0.1 : era > 2.5 ? 0.35 : 0.6);

          // The wall itself: brick where the colour is red enough, otherwise plaster, boards, concrete or stone.
          float red = step(2.3, diffuseColor.r / (diffuseColor.b + 0.001)) * step(2.2, diffuseColor.r / (diffuseColor.g + 0.001));
          float stuff = red > 0.5 ? 3.0 : floors < 5.5 ? (pick < (era < 0.5 ? 0.42 : era < 2.5 ? 0.8 : era < 4.5 ? 0.06 : 0.3) ? 7.0 : 4.0) : (pick < 0.5 ? 6.0 : 5.0);
          float size = stuff == 3.0 ? 2.6 : stuff == 6.0 ? 4.6 : stuff == 5.0 ? 3.6 : 2.2;
          vec2 onWall = vec2(along, vSpot.y) / size + seed * 0.37;
          vec3 grain = matColour(stuff, onWall);
          bump = matSurface(stuff, onWall);
          // Painted boards, each one's lower edge throwing a thin line of shade.
          float timber = step(6.5, stuff);
          if (timber > 0.5) { stuff = 4.0; grain = matColour(4.0, onWall); bump = matSurface(4.0, onWall); }
          float lap = vSpot.y / 0.19; float lapW = fwidth(lap);
          float laps = timber * (1.0 - smoothstep(0.25, 0.7, lapW));
          if (red < 0.5) {
            // A second, larger copy hides the repeats, and plain plaster stays plain.
            float calm = stuff == 4.0 ? 0.22 : 0.6;
            grain = mix(vec3(1.0), mix(grain, matColour(stuff, onWall * 0.31 + 0.37), 0.5), calm);
            bump.xy *= calm;
          }
          vec3 wallColor = diffuseColor.rgb * mix(vec3(dot(grain, vec3(0.333))), grain, red) * (1.0 + grime * 0.5 + streak * 0.34);
          wallColor *= 1.0 - laps * (0.30 * line(fract(lap), 0.04, 0.05, lapW) + 0.07 * (1.0 - fract(lap)));
          // Rain leaves its mark under ledges and near the pavement.
          wallColor *= 1.0 - 0.22 * smoothstep(0.05, 0.4, streak) * smoothstep(floors - 3.0, floors, g.y);
          float joint = max(line(f.y, 0.0, 0.006, w.y), line(f.x, 0.0, 0.006, w.x)) * step(4.5, stuff) * step(stuff, 6.5);
          wallColor *= 1.0 - joint * 0.4 * near;

          vec3 look = normalize(vSpot - cameraPosition);
          vec3 ray = vec3(dot(look, along3), look.y, max(0.02, -dot(look, outward)));
          // Towers of offices have a tall lobby where others have shops, and a floor of louvres under the roof.
          float office = step(11.5, floors) * step(0.5, style);
          float lobby = office * step(0.0, vWall.z) * step(cell.y, 1.5);
          float shopFloor = step(cell.y, 0.5) * step(0.0, vWall.z) * (1.0 - lobby);
          float louvre = office * band(g.y, floors - 1.55, floors - 0.5, w.y);
          // Glass is tinted by the batch: clear, green, blue, bronze or silver.
          float batch = wHash(vec3(seed, 13.0, 6.0));
          vec3 tinted = style < 0.5 ? vec3(1.0) : batch < 0.25 ? vec3(1.0) : batch < 0.45 ? vec3(0.72, 0.96, 0.88) : batch < 0.7 ? vec3(0.70, 0.88, 1.08) : batch < 0.85 ? vec3(1.02, 0.82, 0.62) : vec3(1.12, 1.14, 1.16);
          float crown = smoothstep(floors - 0.34 - w.y, floors - 0.34, g.y) * step(2.5, floors) * (1.0 - step(0.5, abs(style - 1.0)) * 0.0);
          vec2 span = vec2(3.0, 1.0);
          // Glass sits back in the wall, so looking sideways shows the side of the opening.
          vec2 sideways = clamp(ray.xy / ray.z, -3.0, 3.0) / vec2(3.1, 3.6) * near;
          vec2 deep = f + sideways * 0.2; float hole = 0.0;
          float frame = 0.0; float reveal = 0.0; vec3 frameColor = vec3(0.12, 0.13, 0.14);
          float average;
          glassTint = tinted; coated = step(0.5, style) * step(style, 1.5) * (1.0 - lobby);

          if (lobby > 0.5) {
            float pier = line(fract(g.x / 2.0), 0.0, 0.07, w.x / 2.0) + line(fract(g.x / 2.0), 1.0, 0.07, w.x / 2.0);
            pane = band(g.y, 0.05, 1.78, w.y) * (1.0 - clamp(pier, 0.0, 1.0));
            frame = max(line(f.x, 0.0, 0.012, w.x), max(line(f.x, 1.0, 0.012, w.x), line(g.y, 0.82, 0.014, w.y)));
            frameColor = vec3(0.30, 0.30, 0.30); average = 0.75;
          } else if (shopFloor > 0.5) {
            float unit = floor(cell.x / 3.0);
            float door = step(0.8, wHash(vec3(cell.x, 9.0, seed)));
            float pier = line(fract(g.x / 3.0), 0.0, 0.035, w.x / 3.0) + line(fract(g.x / 3.0), 1.0, 0.035, w.x / 3.0);
            pane = band(f.y, mix(0.13, 0.015, door), 0.74, w.y) * (1.0 - clamp(pier, 0.0, 1.0));
            frame = max(line(f.x, 0.0, 0.014, w.x), line(f.x, 1.0, 0.014, w.x));
            frame = max(frame, max(line(f.y, 0.58, 0.012, w.y), door * line(f.x, 0.5, 0.014, w.x)));
            vec3 cloth = 0.42 + 0.38 * cos(6.283 * (wHash(vec3(unit, 4.0, seed)) + vec3(0.0, 0.12, 0.28)));
            cloth = mix(vec3(dot(cloth, vec3(0.33))), cloth, 0.55) * 0.55;
            float sign = band(f.y, 0.78, 0.93, w.y) * (1.0 - clamp(pier, 0.0, 1.0));
            wallColor = mix(wallColor * 0.82, cloth, sign * step(0.35, wHash(vec3(unit, 6.0, seed))) * 0.9);
            average = 0.55;
          } else if (style < 0.5) {
            // Punched windows with a frame, a sash bar and a stone sill.
            vec4 e = pick < 0.5 ? vec4(0.29, 0.71, 0.20, 0.78) : vec4(0.18, 0.82, 0.24, 0.80);
            // Tall and narrow at first, then wider, then the low sliders of the fifties.
            if (era > 0.5) e = era < 1.5 ? vec4(0.30, 0.70, 0.13, 0.83) : era < 2.5 ? vec4(0.24, 0.76, 0.19, 0.80) : era < 3.5 ? vec4(0.17, 0.83, 0.25, 0.77) : era < 4.5 ? vec4(0.11, 0.89, 0.34, 0.79) : vec4(0.15, 0.85, 0.10, 0.84);
            float slack = wHash(vec3(seed, 21.0, 4.0)) - 0.5;
            e += vec4(-slack, slack, slack * 0.6, slack * 0.5) * 0.08;
            // Newer flats set some of their windows back behind a balcony.
            float balcony = step(4.5, era) * step(0.68, wHash(vec3(cell.x, seed, 31.0))) * step(0.5, cell.y) * step(3.5, floors);
            e = mix(e, vec4(0.05, 0.95, 0.03, 0.88), balcony);
            // The odd one is bricked up or was never there.
            float lost = step(0.965, wHash(vec3(cell, seed + 17.0))) * step(era, 3.5) * step(0.5, era);
            hole = band(f.x, e.x, e.y, w.x) * band(f.y, e.z, e.w, w.y) * (1.0 - lost);
            pane = hole * band(deep.x, e.x, e.y, w.x) * band(deep.y, e.z, e.w, w.y);
            float outer = band(f.x, e.x - 0.05, e.y + 0.05, w.x) * band(f.y, e.z - 0.03, e.w + 0.05, w.y);
            wallColor = mix(wallColor, trimColor, (outer - hole) * (1.0 - lost) * shown * (era > 3.5 ? 0.0 : era > 2.5 ? 0.25 : pick < 0.7 ? 0.85 : 0.15));
            float sill = band(f.x, e.x - 0.08, e.y + 0.08, w.x) * band(f.y, e.z - 0.055, e.z - 0.015, w.y) * (1.0 - lost) * step(era, 4.5);
            wallColor = mix(wallColor, trimColor * 1.1, sill * shown);
            wallColor *= 1.0 - band(f.x, e.x - 0.08, e.y + 0.08, w.x) * band(f.y, e.z - 0.13, e.z - 0.055, w.y) * (1.0 - lost) * step(era, 4.5) * 0.28 * shown;
            // A lintel over the window, on houses that were proud of them.
            float hood = band(f.x, e.x - 0.07, e.y + 0.07, w.x) * band(f.y, e.w + 0.05, e.w + 0.10, w.y) * step(0.5, era) * step(era, 2.5) * (1.0 - lost);
            wallColor = mix(wallColor, trimColor * 1.12, hood * shown);
            frame = era > 3.5 ? line(deep.x, balcony > 0.5 ? 0.5 : 0.42 + 0.16 * step(0.5, pick), 0.012, w.x) : max(line(deep.y, (e.z + e.w) * 0.5, 0.010, w.y), pick < 0.5 ? 0.0 : line(deep.x, 0.5, 0.010, w.x));
            if (era > 2.5 && era < 3.5) frame = max(frame, max(line(deep.x, mix(e.x, e.y, 0.27), 0.009, w.x), line(deep.x, mix(e.x, e.y, 0.73), 0.009, w.x)));
            frame = max(frame, 1.0 - band(deep.x, e.x + 0.02, e.y - 0.02, w.x) * band(deep.y, e.z + 0.018, e.w - 0.018, w.y));
            frameColor = era > 4.5 ? vec3(0.07, 0.075, 0.08) : era > 3.5 ? vec3(0.50, 0.51, 0.51) : pick < (era > 0.5 ? 0.12 : 0.35) ? vec3(0.13, 0.15, 0.15) : vec3(0.72, 0.70, 0.66);
            float rail = balcony * max(line(f.y, 0.30, 0.012, w.y), band(f.y, 0.03, 0.30, w.y) * step(0.55, fract(f.x * 22.0)) * near) * band(f.x, 0.03, 0.97, w.x);
            reveal = 0.09; span = vec2(1.0, 1.0);
            pane *= 1.0 - rail; wallColor = mix(wallColor, vec3(0.05), rail * shown);
            average = (e.y - e.x) * (e.w - e.z);
          } else if (style < 1.5) {
            // Curtain wall: glass edge to edge, thin fins, an opaque strip hiding each floor slab.
            float slab = band(f.y, 0.0, 0.17, w.y);
            pane = 1.0;
            frame = max(line(f.x, 0.0, 0.016, w.x), line(f.x, 1.0, 0.016, w.x));
            if (pick < 0.6) frame = max(frame, line(f.x, 0.5, 0.012, w.x));
            frame = max(frame, max(line(f.y, 0.17, 0.010, w.y), line(f.y, 0.99, 0.010, w.y)));
            frameColor = pick < 0.5 ? vec3(0.42, 0.44, 0.46) : vec3(0.10, 0.11, 0.12);
            inside = vec3(0.0);
            pane = mix(1.0, 0.72, slab);
            average = 0.88;
          } else if (style > 2.5) {
            // Workshops: wide steel windows of many small panes, for the light.
            hole = band(f.x, 0.07, 0.93, w.x) * band(f.y, 0.24, 0.86, w.y);
            pane = hole * band(deep.x, 0.07, 0.93, w.x) * band(deep.y, 0.24, 0.86, w.y);
            vec2 small = vec2(deep.x * 5.8, deep.y * 6.4); vec2 sw2 = vec2(w.x * 5.8, w.y * 6.4);
            float fine = 1.0 - smoothstep(0.2, 0.6, max(sw2.x, sw2.y));
            frame = max(line(fract(small.x), 0.5, 0.045, sw2.x), line(fract(small.y), 0.5, 0.045, sw2.y)) * fine;
            frameColor = pick < 0.6 ? vec3(0.10, 0.13, 0.12) : vec3(0.36, 0.40, 0.38);
            wallColor = mix(wallColor, vec3(0.55, 0.53, 0.49), band(f.x, 0.04, 0.96, w.x) * (band(f.y, 0.19, 0.24, w.y) + band(f.y, 0.86, 0.92, w.y)) * 0.7 * shown);
            reveal = 0.08; average = 0.5;
          } else if (pick < 0.5) {
            // Long ribbons of glass between solid bands.
            hole = band(f.y, 0.34, 0.84, w.y);
            pane = hole * band(deep.y, 0.34, 0.84, w.y);
            float dx = fract(deep.x);
            frame = max(line(dx, 0.0, 0.016, w.x), max(line(dx, 1.0, 0.016, w.x), line(dx, 0.5, 0.010, w.x)));
            reveal = 0.07; average = 0.5;
          } else {
            // Tall piers with recessed panels between the windows.
            float gap = band(f.x, 0.17, 0.83, w.x);
            deep = f + sideways * 0.34;
            float back = gap * band(deep.x, 0.17, 0.83, w.x);
            hole = gap;
            pane = back * band(deep.y, 0.26, 0.90, w.y);
            wallColor = mix(wallColor, wallColor * 0.6, (gap - pane) * shown);
            frame = line(deep.x, 0.5, 0.012, w.x);
            reveal = 0.08; average = 0.42;
          }
          if (louvre > 0.0) {
            float slats = fract(g.y * 11.0); float fine = 1.0 - smoothstep(0.25, 0.7, w.y * 11.0);
            pane *= 1.0 - louvre; hole *= 1.0 - louvre; frame *= 1.0 - louvre; average *= 1.0 - louvre;
            wallColor = mix(wallColor, wallColor * mix(0.52, 0.28 + 0.5 * slats, fine), louvre);
          }
          // The sides of an opening: bright underneath and on the lit side, dark at the top.
          wallColor *= 1.0 - (hole - min(hole, pane)) * shown * near * mix(0.3, 0.62, step(0.0, sideways.y)) * step(style, 2.5) * step(0.5, 1.0 - max(shopFloor, lobby));
          hole *= 1.0 - crown;
          pane *= 1.0 - crown;
          wallColor = mix(wallColor, trimColor * (1.0 - 0.35 * line(g.y, floors - 0.34, 0.03, w.y)), crown * 0.8);
          wallColor *= 1.0 - 0.18 * line(f.y, 0.0, 0.02, w.y) * shown * (1.0 - shopFloor);

          // Rooms: a few bays wide in offices, one window in homes.
          vec2 roomPos = vec2(g.x / span.x, g.y);
          vec2 room = floor(roomPos + 0.0001);
          float id = wHash(vec3(room, seed));
          float tenant = wHash(vec3(floor(room.y / 2.0), seed, 11.0));
          float chance = style < 0.5 ? 0.42 : mix(0.10, 0.78, step(0.74, tenant));
          chance = mix(chance, 0.8, shopFloor) * uAwake;
          float lit = step(1.0 - chance, id) * (0.45 + 0.55 * wHash(vec3(room.yx, seed + 3.0)));
          vec3 lampColor = mix(vec3(1.0, 0.60, 0.28), vec3(1.0, 0.80, 0.54), style < 0.5 ? wHash(vec3(id, 1.0, 1.0)) * 0.7 : 0.55 + 0.45 * pick);
          float day = 1.0 - uNight;
          float glow;
          vec3 d = normalize(vec3(ray.x / (3.1 * span.x), ray.y / 3.6, ray.z / 5.5));
          vec3 seen = roomSeen(fract(roomPos), d, id, 1.0, vec3(1.0), glow);
          float drop = wHash(vec3(cell, seed + 8.0)); drop = drop < 0.55 ? 0.0 : (drop - 0.55) * 1.2;
          // Offices keep theirs down only here and there, a few windows together, and mostly part of the way.
          if (style > 0.5) { drop = wHash(vec3(floor(cell.x / 2.0), cell.y, seed + 8.0)); drop = drop < 0.8 ? 0.0 : 0.12 + (drop - 0.8) * 1.6; drop *= 1.0 - lobby; }
          float blind = smoothstep(0.86 - drop - w.y, 0.86 - drop, f.y) * step(0.01, drop) * (1.0 - shopFloor) * shown;
          vec3 blindColor = (style < 0.5 ? vec3(0.70, 0.67, 0.61) : vec3(0.44, 0.43, 0.41)) * (0.86 + 0.14 * step(0.5, fract(f.y * 26.0)));
          inside = seen * day * 0.16 + (seen * 1.3 + glow * 1.3) * lit * lampColor * uNight;
          inside = mix(inside, blindColor * (day * 0.42 + lit * lampColor * uNight * 0.95), blind);
          if (lobby > 0.5) {
            // A hall two floors high: lights in the ceiling, doors at the back and a polished floor.
            vec2 p = vec2(g.x * 0.69, g.y * 0.5); vec3 e = vec3(ray.x / 4.5, ray.y / 7.2, ray.z / 9.0);
            float ty = (e.y > 0.0 ? 0.9 - p.y : p.y) / max(abs(e.y), 0.0001); float t = min(ty, 1.0 / e.z);
            vec3 h = vec3(p, 0.0) + e * max(t, 0.0);
            float spot = smoothstep(0.17, 0.11, length(fract(vec2(h.x * 1.6, h.z * 4.0)) - 0.5));
            float door = step(0.62, wHash(vec3(floor(h.x * 0.8), seed, 3.0))) * step(h.y, 0.42) * step(abs(fract(h.x * 0.8) - 0.5), 0.3);
            float part = t < ty ? (0.42 + 0.5 * h.y) * (1.0 - 0.7 * door) : e.y > 0.0 ? 0.36 + 1.4 * spot : 0.24 + 0.3 * h.z;
            inside = mix(vec3(0.95, 0.88, 0.78), vec3(1.0, 0.80, 0.55), uNight) * part * mix(0.16, 0.5 * step(0.05, uAwake), uNight);
          }
          vec3 far = vec3(0.06) * day + lampColor * litRooms(roomPos + 0.0001, fwidth(roomPos), seed, chance) * 1.25 * uNight;
          inside = mix(far, inside, lobby > 0.5 ? 1.0 : shown);
          if (style > 0.5 && style < 1.5 && shopFloor < 0.5 && lobby < 0.5) inside *= mix(1.0, 0.12, band(f.y, 0.0, 0.17, w.y));

          // Glass sits back from the wall, so the edge above throws a shadow on it.
          if (reveal > 0.0) inside *= 1.0 - 0.6 * smoothstep(1.0 - reveal * 3.0, 1.0, f.y / 0.86) * shown;
          tilt = (vec2(wHash(vec3(cell, seed + 1.0)), wHash(vec3(cell, seed + 2.0))) - 0.5) * (style < 1.5 && style > 0.5 ? 0.022 : 0.04);
          float bars = frame * pane * shown;
          pane = mix(average * (1.0 - crown), pane * (1.0 - frame), shown);
          diffuseColor.rgb = mix(wallColor, frameColor, clamp(bars, 0.0, 1.0));
          // Streets gather shade: walls darken gently towards the pavement.
          diffuseColor.rgb *= 0.74 + 0.26 * smoothstep(0.0, 2.2, g.y + step(vWall.z, 0.0) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.016, 0.02), pane);
          bump.xy *= 1.0 - clamp(pane + bars + hole * 0.7, 0.0, 1.0);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(bump.z * 0.9 + 0.1, 0.3, 1.0), 0.12, pane);')
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 side = abs(outward.y) > 0.6 ? vec3(1.0, 0.0, 0.0) : along3;
        vec3 upward = abs(outward.y) > 0.6 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
        normal = normalize((viewMatrix * vec4(normalize(outward + side * bump.x * 0.9 + upward * bump.y * 0.9), 0.0)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// The moon gives glass and painted frames a soft gleam. At full strength it would outshine every lamp.
        vec3 gleam = reflectedLight.directSpecular;
        float brightest = 40.0 * pow(0.004, uNight);
        gleam *= brightest / (brightest + max(gleam.r, max(gleam.g, gleam.b)));
        outgoingLight += gleam - reflectedLight.directSpecular;
        if (pane > 0.001) {
          vec3 away = normalize(vSpot - cameraPosition);
          vec3 n = normalize(outward + along3 * tilt.x + vec3(0.0, tilt.y, 0.0));
          vec3 r = reflect(away, n);
          float up = clamp(r.y, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uTop, pow(up, 0.55));
          float cloudy = texture2D(uNoise, r.xz / (abs(r.y) + 0.25) * 0.16).r;
          sky = mix(sky, uHorizon * 1.12, smoothstep(0.5, 0.8, cloudy) * smoothstep(0.02, 0.3, r.y) * 0.5);
          // The street opposite, standing in the lower part of the reflection.
          float around = atan(r.z, r.x) * 9.0 + (vSpot.x + vSpot.z) / 46.0;
          float block_ = floor(around);
          float roofline = 0.10 + 0.42 * wHash(vec3(block_, 2.0, 5.0)) - vSpot.y / 420.0;
          vec3 opposite = mix(uHorizon, vec3(0.30, 0.29, 0.28) * (0.3 + 0.7 * (1.0 - uNight)), 0.72) * (0.55 + 0.4 * wHash(vec3(block_, 8.0, 1.0)));
          opposite *= 0.86 + 0.14 * step(0.5, fract(r.y * 46.0));
          float edge = fwidth(r.y) + 0.004;
          sky = mix(sky, opposite, 1.0 - smoothstep(roofline - edge, roofline + edge, r.y));
          float facing = max(dot(-away, n), 0.0);
          float mirror = 0.17 + 0.80 * pow(1.0 - facing, 4.0);
          if (coated > 0.5) mirror = min(1.0, mirror + 0.10);
          vec3 glassLight = inside * (1.0 - mirror) + sky * glassTint * mirror * mix(1.0, 0.8, uNight) + gleam;
          outgoingLight = mix(outgoingLight, glassLight, pane);
        }
        #include <opaque_fragment>`,
      );
  };
  return material;
}
