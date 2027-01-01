"use client";

import { ShaderMount } from "@paper-design/shaders-react";
import { useReducedMotion } from "motion/react";

/* Marrow's one gradient: an arc of crimson light with a bone core, silk strands and film grain.
   The Mac app draws the same arc from the same colour stops. */
const ARC = `#version 300 es
precision highp float;

uniform float u_time;
// Paper's vertex shader reads these two at medium precision, and both sides must agree.
uniform mediump vec2 u_resolution;
uniform mediump float u_pixelRatio;
uniform vec2 u_center;
uniform float u_radius;
uniform float u_width;
uniform float u_silk;
out vec4 fragColor;

const vec3 OBSIDIAN = vec3(12., 10., 10.) / 255.;
const vec3 OXBLOOD = vec3(74., 14., 18.) / 255.;
const vec3 CRIMSON = vec3(217., 56., 58.) / 255.;
const vec3 EMBER = vec3(240., 150., 138.) / 255.;
const vec3 BONE = vec3(242., 236., 234.) / 255.;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

vec3 light(float t) {
  vec3 c = mix(OBSIDIAN, OXBLOOD, smoothstep(0., .16, t));
  c = mix(c, CRIMSON, smoothstep(.1, .32, t));
  c = mix(c, EMBER, smoothstep(.3, .41, t));
  c = mix(c, BONE, smoothstep(.37, .48, t));
  c = mix(c, EMBER, smoothstep(.52, .63, t));
  c = mix(c, CRIMSON, smoothstep(.58, .72, t));
  c = mix(c, OXBLOOD, smoothstep(.68, .88, t));
  return mix(c, OBSIDIAN, smoothstep(.84, 1., t));
}

void main() {
  // Height is 1, so the arc keeps its shape at any width.
  vec2 p = gl_FragCoord.xy / u_resolution.y;
  // The centre is measured from the bottom right, so a wider surface only gains dark space on the left.
  vec2 c = vec2(u_resolution.x / u_resolution.y + u_center.x, u_center.y);
  float time = u_time * .05;

  vec2 d = p - c;
  float along = atan(d.y, d.x) * u_radius;
  float across = (length(d) - u_radius) / u_width;

  // Two slow folds bend the whole sheet, then fine strands run along it.
  float fold = noise(vec2(along * 1.3 + time, across * .9 - time * .6)) - .5;
  float curl = noise(vec2(along * 2.6 - time * .8, across * 2.2 + fold * 3. + 7.)) - .5;
  float bent = across + (fold * .34 + curl * .16) * u_silk;
  float lane = bent + curl * .2;
  float strand = noise(vec2(along * .9 + time, lane * 17.)) * .5 + noise(vec2(along * 1.4 - time, lane * 41. + 3.)) * .32 + noise(vec2(along * 2., lane * 90.)) * .18 - .5;

  float t = bent + strand * .17 * u_silk;
  vec3 color = light(clamp(t, 0., 1.));
  float lit = max(color.r - OBSIDIAN.r, 0.);
  // Shaded strands turn redder instead of grey.
  color *= 1. + strand * lit * u_silk * vec3(.3, .75, .75);
  color = min(color, BONE);
  float grain = hash(floor(gl_FragCoord.xy / max(u_pixelRatio * .75, 1.))) - .5;
  color += grain * (.012 + .06 * lit);
  fragColor = vec4(color, 1.);
}`;

/** Sharp enough for the strands on a 4K screen without drawing every pixel of it. */
const MAX_PIXELS = 1920 * 1080 * 2;
/** Where the drift starts, in milliseconds. At this point the arc is at its cleanest. */
const START_FRAME = 30_000;
/** The same arc standing still, for browsers without WebGL: the ramps of the shader, as a gradient. */
const STILL_ARC = "radial-gradient(130% 170% at 100% 55%, #f2968a 0%, #d9383a 9%, #4a0e12 32%, #0c0a0a 62%)";

/** Whether this browser can run the shader at all. WebGL can be absent, blocked or refused. */
let canShader: boolean | undefined;
function webglAvailable(): boolean {
  if (canShader === undefined) {
    try {
      canShader = typeof document !== "undefined" && !!document.createElement("canvas").getContext("webgl2");
    } catch {
      canShader = false;
    }
  }
  return canShader;
}

export type Arc = { center: [number, number]; radius: number; width: number; silk?: number };

/** Lengths are in heights of the box. The centre is measured from the bottom right corner. */
export function Light({ center, radius, width, silk = 0.6, speed = 0, className = "" }: Arc & { speed?: number; className?: string }) {
  const still = useReducedMotion();
  if (!webglAvailable()) {
    // The page still reads and drafts without a GPU program; the arc just stands still.
    return <div aria-hidden="true" className={`light pointer-events-none absolute inset-0 -z-10 ${className}`} style={{ background: STILL_ARC }} />;
  }
  return (
    <ShaderMount
      aria-hidden="true"
      className={`light pointer-events-none absolute inset-0 -z-10 ${className}`}
      fragmentShader={ARC}
      uniforms={{ u_center: center, u_radius: radius, u_width: width, u_silk: silk }}
      speed={still ? 0 : speed}
      frame={START_FRAME}
      minPixelRatio={1}
      maxPixelCount={MAX_PIXELS}
    />
  );
}
