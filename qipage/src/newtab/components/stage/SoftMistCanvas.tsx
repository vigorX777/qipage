import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  MIST_DARK_RADIUS_SCALE,
  type RgbTuple,
  type SoftMistFlowDirection,
  type SoftMistPreset
} from '../../soft-mist-presets';
import type { EffectiveTheme } from '../../types-ui';

export interface SoftMistCanvasProps {
  preset: SoftMistPreset;
  effectiveTheme: EffectiveTheme;
  breathing: boolean;
  pointerFollow: boolean;
  readingLayoutActive: boolean;
}

export const MIST_MAX_BUFFER_EDGE = 240;
export const MIST_FALLBACK_MAX_BUFFER_EDGE = 128;
export const MIST_MIN_BUFFER_EDGE = 64;
export const MIST_WAKE_TRAIL_LENGTH = 6;

export const BREATH_INTERVAL_MS = 16;
export const ACTIVE_POINTER_INTERVAL_MS = 16;
export const READING_POINTER_INTERVAL_MS = 16;
export const READING_INTERVAL_MS = 50;
export const BLURRED_INTERVAL_MS = 100;
export const MIN_60FPS_DRAW_GAP_MS = 11.5;

const POINTER_BOOST_MS = 1600;
const RESIZE_DEBOUNCE_MS = 120;

export interface MistScheduleInput {
  hidden: boolean;
  breathing: boolean;
  pointerFollow: boolean;
  pointerSettling: boolean;
  pointerBoostActive: boolean;
  windowFocused: boolean;
  readingLayoutActive: boolean;
}

export function computeMistFrameIntervalMs(input: MistScheduleInput): number | null {
  if (input.hidden) return null;
  if (!input.breathing && !input.pointerSettling) return null;
  if (input.pointerSettling || (input.pointerFollow && input.pointerBoostActive)) {
    return input.readingLayoutActive ? READING_POINTER_INTERVAL_MS : ACTIVE_POINTER_INTERVAL_MS;
  }
  if (!input.windowFocused) return BLURRED_INTERVAL_MS;
  if (input.readingLayoutActive) return READING_INTERVAL_MS;
  return BREATH_INTERVAL_MS;
}

export function computeMistBufferSize(
  viewportWidth: number,
  viewportHeight: number,
  maxEdge: number = MIST_MAX_BUFFER_EDGE
): [number, number] {
  const safeWidth = Math.max(1, viewportWidth || 1280);
  const safeHeight = Math.max(1, viewportHeight || 800);
  const cappedEdge = Math.max(MIST_MIN_BUFFER_EDGE, Math.round(maxEdge));
  if (safeWidth >= safeHeight) {
    const width = cappedEdge;
    const height = Math.max(
      MIST_MIN_BUFFER_EDGE,
      Math.round((safeHeight / safeWidth) * cappedEdge)
    );
    return [width, height];
  }
  const height = cappedEdge;
  const width = Math.max(
    MIST_MIN_BUFFER_EDGE,
    Math.round((safeWidth / safeHeight) * cappedEdge)
  );
  return [width, height];
}

export const MIST_VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = vec2(pos.x * 0.5 + 0.5, 0.5 - pos.y * 0.5);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const MIST_FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uSeed;
uniform float uAspect;
uniform float uIsDark;
uniform float uReadingAtten;
uniform vec2 uFlowDir;
uniform vec3 uBaseLin;
uniform vec3 uColor0Lin;
uniform vec3 uColor1Lin;
uniform vec3 uColor2Lin;
uniform vec3 uColor3Lin;
uniform vec3 uCursorLin;
uniform vec4 uLobePosRad[4];
uniform float uLobeAlpha[4];
uniform vec4 uWakePos[6];
uniform vec2 uWakeVel[6];
uniform vec3 uPointer;

vec3 mod289(vec3 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec2 mod289(vec2 x) {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec3 permute(vec3 x) {
  return mod289(((x * 34.0) + 1.0) * x);
}

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 uv = vUv;
  vec2 aspectVec = vec2(uAspect, 1.0);

  float primaryBreath = 0.5 + 0.5 * sin(uTime * 0.27 + uSeed * 0.7);
  float slowTide = 0.5 + 0.5 * cos(uTime * 0.165 - uSeed * 0.45);
  float breathMod = 0.94 + primaryBreath * 0.08 + slowTide * 0.04;

  vec2 advect = vec2(0.0);
  float parting = 0.0;
  float wakeRim = 0.0;

  for (int i = 0; i < 6; i++) {
    vec4 wp = uWakePos[i];
    float energy = wp.w;
    if (energy <= 0.002) continue;

    vec2 d = (uv - wp.xy) * aspectVec;
    float r = max(0.06, wp.z);
    float invR2 = 1.0 / (r * r);
    float r2Norm = dot(d, d) * invR2;
    if (r2Norm > 8.0) continue;

    float g = exp(-r2Norm);
    vec2 vel = uWakeVel[i] * aspectVec;
    float spd = length(vel);
    float boundedSpd = spd / (1.0 + spd * 3.0);
    vec2 dir = spd > 0.0004 ? (vel / spd) : uFlowDir;
    vec2 side = vec2(-dir.y, dir.x);

    float along = dot(d, dir);
    float lateral = dot(d, side);
    float speedWeight = smoothstep(0.002, 0.055, spd);

    float vAlong = (1.0 - 1.65 * (lateral * lateral) * invR2) * g;
    float vLateral = (1.85 * along * lateral * invR2) * g;
    vec2 dipoleFlow = (dir * vAlong + side * vLateral) * boundedSpd * energy * 2.15;

    float sideNorm = lateral / r;
    vec2 sidePush = side * sideNorm * g * energy * speedWeight * 0.145;

    advect -= (dipoleFlow + sidePush) / aspectVec;

    float gCore = exp(-r2Norm * 2.15);
    parting += gCore * energy * (0.28 + speedWeight * 0.52);
    wakeRim += max(0.0, g - gCore * 0.82) * energy * (0.35 + speedWeight * 0.65);
  }

  float presence = uPointer.z;
  if (presence > 0.003) {
    vec2 dp = (uv - uPointer.xy) * aspectVec;
    float dp2 = dot(dp, dp);
    float gNear = exp(-dp2 / 0.032);
    advect -= (dp * gNear * presence * 0.055) / aspectVec;
    parting += gNear * presence * 0.095;
    wakeRim += exp(-dp2 / 0.078) * (1.0 - gNear) * presence * 0.095;
  }

  float advLen = length(advect * aspectVec);
  if (advLen > 0.29) {
    advect *= 0.29 / advLen;
  }
  parting = min(0.95, parting);
  wakeRim = min(0.95, wakeRim);

  vec2 pBase = (uv - 0.5) * aspectVec;
  vec2 flowDrift = uFlowDir * (uTime * 0.044);
  vec2 seedOff = vec2(uSeed * 3.17, uSeed * 1.93);
  vec2 pFlow = pBase * 1.26 - flowDrift + seedOff;

  vec2 q = vec2(
    snoise(pFlow + vec2(0.0, uTime * 0.031)),
    snoise(pFlow + vec2(5.2, -uTime * 0.027 + 1.3))
  );

  vec2 rWarp = vec2(
    snoise(pFlow * 1.62 + q * 0.82 + vec2(1.7, -uTime * 0.044)),
    snoise(pFlow * 1.62 + q * 0.82 + vec2(8.3, uTime * 0.039))
  );

  vec2 warpUv = (q * 0.068 + rWarp * 0.033) / aspectVec;
  vec2 sampleUv = uv + warpUv + advect;

  vec2 d0 = (sampleUv - uLobePosRad[0].xy) / uLobePosRad[0].zw;
  vec2 d1 = (sampleUv - uLobePosRad[1].xy) / uLobePosRad[1].zw;
  vec2 d2 = (sampleUv - uLobePosRad[2].xy) / uLobePosRad[2].zw;
  vec2 d3 = (sampleUv - uLobePosRad[3].xy) / uLobePosRad[3].zw;

  float w0 = exp(-dot(d0, d0) * 4.05) * uLobeAlpha[0];
  float w1 = exp(-dot(d1, d1) * 4.05) * uLobeAlpha[1];
  float w2 = exp(-dot(d2, d2) * 4.05) * uLobeAlpha[2];
  float w3 = exp(-dot(d3, d3) * 4.05) * uLobeAlpha[3];

  float wSum = w0 + w1 + w2 + w3 + 0.0001;
  vec3 mistLin = (uColor0Lin * w0 + uColor1Lin * w1 + uColor2Lin * w2 + uColor3Lin * w3) / wSum;

  float rawAlpha = 1.0 - (1.0 - w0) * (1.0 - w1) * (1.0 - w2) * (1.0 - w3);

  vec2 envUv = uv + warpUv * 0.52 + advect * 0.58;
  vec2 edgeCoord = (envUv - 0.5) * 2.0;
  float edgeDist = length(edgeCoord * vec2(0.96, 1.02));
  float edgeMargin = 1.0 - smoothstep(0.56, 1.04, edgeDist);
  float marginFactor = mix(edgeMargin, mix(0.06, 1.0, edgeMargin), uIsDark);

  float wispNoise = 0.5 + 0.5 * snoise(pFlow * 1.85 + rWarp * 0.72 + advect * aspectVec * 2.1 - flowDrift * 0.55);
  float wispMod = 0.89 + 0.16 * wispNoise;
  float lightBoost = mix(1.08, 0.86, uIsDark);
  float coverage = rawAlpha * marginFactor * breathMod * wispMod * uReadingAtten * lightBoost;

  float partedCoverage = coverage * (1.0 - parting * 0.42);
  float rimLift = wakeRim * (0.045 + rawAlpha * 0.135) * marginFactor * uReadingAtten;
  float finalCoverage = clamp(partedCoverage + rimLift, 0.0, 0.92);

  float rimTint = clamp(wakeRim * 0.24, 0.0, 0.28);
  mistLin = mix(mistLin, uCursorLin, rimTint);

  vec3 outLin = mix(uBaseLin, mistLin, finalCoverage);
  vec3 col = pow(max(outLin, vec3(0.0)), vec3(1.0 / 2.2));

  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (ign - 0.5) * (1.35 / 255.0);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function parseHexRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ] as const;
}

function srgbChannelToLinear(channel: number): number {
  return Math.pow(Math.max(0, Math.min(255, channel)) / 255, 2.2);
}

function rgbToLinearTuple(rgb: RgbTuple): readonly [number, number, number] {
  return [
    srgbChannelToLinear(rgb[0]),
    srgbChannelToLinear(rgb[1]),
    srgbChannelToLinear(rgb[2])
  ] as const;
}

function mixRgb(first: RgbTuple, second: RgbTuple, ratio: number): RgbTuple {
  return [
    Math.round(first[0] + (second[0] - first[0]) * ratio),
    Math.round(first[1] + (second[1] - first[1]) * ratio),
    Math.round(first[2] + (second[2] - first[2]) * ratio)
  ] as const;
}

function flowBasis(flow: SoftMistFlowDirection): readonly [number, number] {
  if (flow === 'bottom-left-to-top-right') {
    return [0.766, -0.643] as const;
  }
  if (flow === 'top-left-to-bottom-right') {
    return [0.766, 0.643] as const;
  }
  return [0.966, -0.259] as const;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const clamped = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return clamped * clamped * (3 - 2 * clamped);
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function interleavedGradientNoise(x: number, y: number): number {
  return fract(52.9829189 * fract(x * 0.06711056 + y * 0.00583715));
}

interface WakeNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  energy: number;
}

function createWakeTrail(): WakeNode[] {
  return Array.from({ length: MIST_WAKE_TRAIL_LENGTH }, (_, idx) => ({
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    radius: 0.115 + idx * 0.026,
    energy: 0
  }));
}

interface PaletteLinearCache {
  baseRgb: RgbTuple;
  whisperRgb: RgbTuple;
  baseLin: readonly [number, number, number];
  color0Lin: readonly [number, number, number];
  color1Lin: readonly [number, number, number];
  color2Lin: readonly [number, number, number];
  color3Lin: readonly [number, number, number];
  cursorLin: readonly [number, number, number];
}

function buildPaletteLinearCache(preset: SoftMistPreset, isDark: boolean): PaletteLinearCache {
  const baseRgb = parseHexRgb(isDark ? preset.baseDark : preset.baseLight);
  const colors = isDark ? preset.colorsDark : preset.colorsLight;
  const whisperRgb = mixRgb(colors[0], colors[1], 0.45);
  const cursorRgb = isDark ? preset.cursorDark : preset.cursorLight;
  return {
    baseRgb,
    whisperRgb,
    baseLin: rgbToLinearTuple(baseRgb),
    color0Lin: rgbToLinearTuple(colors[0]),
    color1Lin: rgbToLinearTuple(colors[1]),
    color2Lin: rgbToLinearTuple(colors[2]),
    color3Lin: rgbToLinearTuple(whisperRgb),
    cursorLin: rgbToLinearTuple(cursorRgb)
  };
}

interface WebGL2MistBackend {
  kind: 'webgl2';
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vertShader: WebGLShader;
  fragShader: WebGLShader;
  uniforms: {
    uTime: WebGLUniformLocation | null;
    uSeed: WebGLUniformLocation | null;
    uAspect: WebGLUniformLocation | null;
    uIsDark: WebGLUniformLocation | null;
    uReadingAtten: WebGLUniformLocation | null;
    uFlowDir: WebGLUniformLocation | null;
    uBaseLin: WebGLUniformLocation | null;
    uColor0Lin: WebGLUniformLocation | null;
    uColor1Lin: WebGLUniformLocation | null;
    uColor2Lin: WebGLUniformLocation | null;
    uColor3Lin: WebGLUniformLocation | null;
    uCursorLin: WebGLUniformLocation | null;
    uLobePosRad: WebGLUniformLocation | null;
    uLobeAlpha: WebGLUniformLocation | null;
    uWakePos: WebGLUniformLocation | null;
    uWakeVel: WebGLUniformLocation | null;
    uPointer: WebGLUniformLocation | null;
  };
  lobePosRadData: Float32Array;
  lobeAlphaData: Float32Array;
  wakePosData: Float32Array;
  wakeVelData: Float32Array;
}

interface Canvas2DMistBackend {
  kind: '2d';
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  imageData: ImageData;
  xs: Float32Array;
  ys: Float32Array;
  dither: Float32Array;
  lobePosRadData: Float32Array;
  lobeAlphaData: Float32Array;
}

type MistBackend = WebGL2MistBackend | Canvas2DMistBackend;

interface MistRuntimeState {
  preset: SoftMistPreset;
  isDark: boolean;
  palette: PaletteLinearCache;
  flowCos: number;
  flowSin: number;
  breathing: boolean;
  pointerFollow: boolean;
  readingLayoutActive: boolean;
  width: number;
  height: number;
  phaseSec: number;
  lastTickMs: number;
  lastDrawMs: number;
  pointerTargetX: number;
  pointerTargetY: number;
  pointerX: number;
  pointerY: number;
  pointerVelX: number;
  pointerVelY: number;
  pointerTargetPresence: number;
  pointerPresence: number;
  pointerStir: number;
  wake: WakeNode[];
  pointerBoostUntilMs: number;
  windowFocused: boolean;
  contextLost: boolean;
  rafId: number;
  sleepTimerId: number;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function tryCreateWebGL2Backend(canvas: HTMLCanvasElement): WebGL2MistBackend | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true
    });
  } catch {
    return null;
  }
  if (!gl || gl.isContextLost()) return null;

  const vertShader = compileShader(gl, gl.VERTEX_SHADER, MIST_VERTEX_SHADER_SOURCE);
  if (!vertShader) return null;
  const fragShader = compileShader(gl, gl.FRAGMENT_SHADER, MIST_FRAGMENT_SHADER_SOURCE);
  if (!fragShader) {
    gl.deleteShader(vertShader);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertShader);
    gl.deleteShader(fragShader);
    return null;
  }
  gl.attachShader(program, vertShader);
  gl.attachShader(program, fragShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vertShader);
    gl.deleteShader(fragShader);
    return null;
  }

  gl.useProgram(program);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);

  return {
    kind: 'webgl2',
    gl,
    program,
    vertShader,
    fragShader,
    uniforms: {
      uTime: gl.getUniformLocation(program, 'uTime'),
      uSeed: gl.getUniformLocation(program, 'uSeed'),
      uAspect: gl.getUniformLocation(program, 'uAspect'),
      uIsDark: gl.getUniformLocation(program, 'uIsDark'),
      uReadingAtten: gl.getUniformLocation(program, 'uReadingAtten'),
      uFlowDir: gl.getUniformLocation(program, 'uFlowDir'),
      uBaseLin: gl.getUniformLocation(program, 'uBaseLin'),
      uColor0Lin: gl.getUniformLocation(program, 'uColor0Lin'),
      uColor1Lin: gl.getUniformLocation(program, 'uColor1Lin'),
      uColor2Lin: gl.getUniformLocation(program, 'uColor2Lin'),
      uColor3Lin: gl.getUniformLocation(program, 'uColor3Lin'),
      uCursorLin: gl.getUniformLocation(program, 'uCursorLin'),
      uLobePosRad: gl.getUniformLocation(program, 'uLobePosRad[0]'),
      uLobeAlpha: gl.getUniformLocation(program, 'uLobeAlpha[0]'),
      uWakePos: gl.getUniformLocation(program, 'uWakePos[0]'),
      uWakeVel: gl.getUniformLocation(program, 'uWakeVel[0]'),
      uPointer: gl.getUniformLocation(program, 'uPointer')
    },
    lobePosRadData: new Float32Array(16),
    lobeAlphaData: new Float32Array(4),
    wakePosData: new Float32Array(MIST_WAKE_TRAIL_LENGTH * 4),
    wakeVelData: new Float32Array(MIST_WAKE_TRAIL_LENGTH * 2)
  };
}

function resizeCanvas2DBuffers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): Pick<Canvas2DMistBackend, 'width' | 'height' | 'imageData' | 'xs' | 'ys' | 'dither'> {
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;
  for (let idx = 3; idx < data.length; idx += 4) {
    data[idx] = 255;
  }
  const xs = new Float32Array(width);
  const ys = new Float32Array(height);
  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;
  for (let x = 0; x < width; x++) xs[x] = x * invW;
  for (let y = 0; y < height; y++) ys[y] = y * invH;

  const dither = new Float32Array(width * height);
  let cursor = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      dither[cursor++] = (interleavedGradientNoise(x + 0.5, y + 0.5) - 0.5) * 1.35;
    }
  }
  return { width, height, imageData, xs, ys, dither };
}

function tryCreateCanvas2DBackend(
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): Canvas2DMistBackend | null {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  return {
    kind: '2d',
    ctx,
    ...resizeCanvas2DBuffers(ctx, width, height),
    lobePosRadData: new Float32Array(16),
    lobeAlphaData: new Float32Array(4)
  };
}

function disposeMistBackend(backend: MistBackend | null, releaseContext: boolean): void {
  if (!backend) return;
  if (backend.kind === 'webgl2') {
    const { gl, program, vertShader, fragShader } = backend;
    if (!gl.isContextLost()) {
      gl.useProgram(null);
      gl.deleteProgram(program);
      gl.deleteShader(vertShader);
      gl.deleteShader(fragShader);
      if (releaseContext) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }
  }
}

function computeDynamicLobes(
  state: MistRuntimeState,
  lobePosRadOut: Float32Array,
  lobeAlphaOut: Float32Array
): void {
  const { preset, isDark, phaseSec, pointerFollow, pointerX, pointerY, pointerPresence } = state;
  const radiusScale = isDark ? MIST_DARK_RADIUS_SCALE : 1;
  const parallaxAmp = pointerFollow ? pointerPresence * 0.32 : 0;
  const offsetX = pointerX - 0.5;
  const offsetY = pointerY - 0.5;

  for (let idx = 0; idx < 4; idx++) {
    const lobe = preset.lobes[idx];
    const breathPulse = Math.sin(phaseSec * 0.27 + lobe.phase * 0.65);
    const secondarySwell = Math.cos(phaseSec * 0.165 - lobe.phase * 0.4);
    const scale = 1 + lobe.breathScale * (breathPulse * 0.72 + secondarySwell * 0.28);
    const cx =
      lobe.x +
      Math.sin(phaseSec * lobe.freqX + lobe.phase) * lobe.driftX +
      offsetX * lobe.parallax * parallaxAmp;
    const cy =
      lobe.y +
      Math.cos(phaseSec * lobe.freqY + lobe.phase * 0.85) * lobe.driftY +
      offsetY * lobe.parallax * parallaxAmp;
    const rx = Math.max(0.14, lobe.rx * radiusScale * scale);
    const ry = Math.max(0.14, lobe.ry * radiusScale * scale);
    const baseAlpha = isDark ? lobe.alphaDark : lobe.alphaLight;
    const dynamicAlpha = baseAlpha * (0.95 + 0.08 * (0.5 + 0.5 * breathPulse));

    const base = idx * 4;
    lobePosRadOut[base] = cx;
    lobePosRadOut[base + 1] = cy;
    lobePosRadOut[base + 2] = rx;
    lobePosRadOut[base + 3] = ry;
    lobeAlphaOut[idx] = dynamicAlpha;
  }
}

function paintWebGL2MistFrame(backend: WebGL2MistBackend, state: MistRuntimeState): void {
  const { gl, uniforms } = backend;
  if (state.contextLost || gl.isContextLost()) return;

  computeDynamicLobes(state, backend.lobePosRadData, backend.lobeAlphaData);

  const wakeActive = state.pointerFollow && (state.pointerPresence > 0.003 || state.pointerStir > 0.003);
  for (let idx = 0; idx < MIST_WAKE_TRAIL_LENGTH; idx++) {
    const node = state.wake[idx];
    const posBase = idx * 4;
    const velBase = idx * 2;
    backend.wakePosData[posBase] = node.x;
    backend.wakePosData[posBase + 1] = node.y;
    backend.wakePosData[posBase + 2] = node.radius;
    backend.wakePosData[posBase + 3] = wakeActive ? node.energy : 0;
    backend.wakeVelData[velBase] = wakeActive ? node.vx : 0;
    backend.wakeVelData[velBase + 1] = wakeActive ? node.vy : 0;
  }

  const { palette } = state;
  const aspect = state.width / Math.max(1, state.height);

  gl.viewport(0, 0, state.width, state.height);
  gl.useProgram(backend.program);
  gl.uniform1f(uniforms.uTime, state.phaseSec);
  gl.uniform1f(uniforms.uSeed, state.preset.phaseSeed);
  gl.uniform1f(uniforms.uAspect, aspect);
  gl.uniform1f(uniforms.uIsDark, state.isDark ? 1 : 0);
  gl.uniform1f(uniforms.uReadingAtten, state.readingLayoutActive ? 0.84 : 1);
  gl.uniform2f(uniforms.uFlowDir, state.flowCos, state.flowSin);
  gl.uniform3f(uniforms.uBaseLin, palette.baseLin[0], palette.baseLin[1], palette.baseLin[2]);
  gl.uniform3f(uniforms.uColor0Lin, palette.color0Lin[0], palette.color0Lin[1], palette.color0Lin[2]);
  gl.uniform3f(uniforms.uColor1Lin, palette.color1Lin[0], palette.color1Lin[1], palette.color1Lin[2]);
  gl.uniform3f(uniforms.uColor2Lin, palette.color2Lin[0], palette.color2Lin[1], palette.color2Lin[2]);
  gl.uniform3f(uniforms.uColor3Lin, palette.color3Lin[0], palette.color3Lin[1], palette.color3Lin[2]);
  gl.uniform3f(uniforms.uCursorLin, palette.cursorLin[0], palette.cursorLin[1], palette.cursorLin[2]);
  gl.uniform4fv(uniforms.uLobePosRad, backend.lobePosRadData);
  gl.uniform1fv(uniforms.uLobeAlpha, backend.lobeAlphaData);
  gl.uniform4fv(uniforms.uWakePos, backend.wakePosData);
  gl.uniform2fv(uniforms.uWakeVel, backend.wakeVelData);
  gl.uniform3f(
    uniforms.uPointer,
    state.pointerX,
    state.pointerY,
    state.pointerFollow ? state.pointerPresence : 0
  );

  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function fallbackOrganicNoise(px: number, py: number): number {
  const angle1 = px * 1.18 + py * 0.67;
  const angle2 = -px * 0.74 + py * 1.31;
  const angle3 = px * 1.72 - py * 1.49;
  return (
    Math.sin(angle1) * Math.cos(angle2) * 0.62 +
    Math.sin(angle3 + Math.cos(angle1 * 0.7)) * 0.38
  );
}

function paintFallback2DMistFrame(backend: Canvas2DMistBackend, state: MistRuntimeState): void {
  computeDynamicLobes(state, backend.lobePosRadData, backend.lobeAlphaData);

  const { width, height, xs, ys, dither, imageData, lobePosRadData, lobeAlphaData } = backend;
  const data = imageData.data;
  const { preset, isDark, palette, phaseSec, flowCos, flowSin, readingLayoutActive, wake } = state;
  const colors = isDark ? preset.colorsDark : preset.colorsLight;
  const [c0r, c0g, c0b] = colors[0];
  const [c1r, c1g, c1b] = colors[1];
  const [c2r, c2g, c2b] = colors[2];
  const [c3r, c3g, c3b] = palette.whisperRgb;
  const [curR, curG, curB] = isDark ? preset.cursorDark : preset.cursorLight;
  const [baseR, baseG, baseB] = palette.baseRgb;

  const aspect = width / Math.max(1, height);
  const invAspect = 1 / Math.max(0.1, aspect);
  const seed = preset.phaseSeed;
  const primaryBreath = 0.5 + 0.5 * Math.sin(phaseSec * 0.27 + seed * 0.7);
  const slowTide = 0.5 + 0.5 * Math.cos(phaseSec * 0.165 - seed * 0.45);
  const breathMod = 0.94 + primaryBreath * 0.08 + slowTide * 0.04;
  const readingAtten = readingLayoutActive ? 0.84 : 1;
  const lightBoost = isDark ? 0.9 : 1.04;

  const l0x = lobePosRadData[0];
  const l0y = lobePosRadData[1];
  const l0irx = 1 / lobePosRadData[2];
  const l0iry = 1 / lobePosRadData[3];
  const l1x = lobePosRadData[4];
  const l1y = lobePosRadData[5];
  const l1irx = 1 / lobePosRadData[6];
  const l1iry = 1 / lobePosRadData[7];
  const l2x = lobePosRadData[8];
  const l2y = lobePosRadData[9];
  const l2irx = 1 / lobePosRadData[10];
  const l2iry = 1 / lobePosRadData[11];
  const l3x = lobePosRadData[12];
  const l3y = lobePosRadData[13];
  const l3irx = 1 / lobePosRadData[14];
  const l3iry = 1 / lobePosRadData[15];
  const a0 = lobeAlphaData[0];
  const a1 = lobeAlphaData[1];
  const a2 = lobeAlphaData[2];
  const a3 = lobeAlphaData[3];

  const wakeActive = state.pointerFollow && (state.pointerPresence > 0.003 || state.pointerStir > 0.003);
  const presence = wakeActive ? state.pointerPresence : 0;
  const ptrX = state.pointerX;
  const ptrY = state.pointerY;
  const flowDriftX = flowCos * phaseSec * 0.044;
  const flowDriftY = flowSin * phaseSec * 0.044;
  const seedX = seed * 3.17;
  const seedY = seed * 1.93;

  let pixelOffset = 0;
  let ditherIdx = 0;

  for (let y = 0; y < height; y++) {
    const ny = ys[y];
    const pyBase = ny - 0.5;
    for (let x = 0; x < width; x++) {
      const nx = xs[x];
      const pxBase = (nx - 0.5) * aspect;

      let advX = 0;
      let advY = 0;
      let parting = 0;
      let wakeRim = 0;

      if (wakeActive) {
        for (let idx = 0; idx < MIST_WAKE_TRAIL_LENGTH; idx++) {
          const node = wake[idx];
          const energy = node.energy;
          if (energy <= 0.002) continue;
          const dx = (nx - node.x) * aspect;
          const dy = ny - node.y;
          const radius = Math.max(0.06, node.radius);
          const invR2 = 1 / (radius * radius);
          const r2Norm = (dx * dx + dy * dy) * invR2;
          if (r2Norm > 7.5) continue;

          const g = Math.exp(-r2Norm);
          const vx = node.vx * aspect;
          const vy = node.vy;
          const spd = Math.hypot(vx, vy);
          const boundedSpd = spd / (1 + spd * 3);
          const dirX = spd > 0.0004 ? vx / spd : flowCos;
          const dirY = spd > 0.0004 ? vy / spd : flowSin;
          const sideX = -dirY;
          const sideY = dirX;

          const along = dx * dirX + dy * dirY;
          const lateral = dx * sideX + dy * sideY;
          const speedWeight = smoothstep(0.002, 0.055, spd);

          const vAlong = (1 - 1.65 * lateral * lateral * invR2) * g;
          const vLateral = 1.85 * along * lateral * invR2 * g;
          const dipoleAmp = boundedSpd * energy * 2.15;
          const sideAmp = (lateral / radius) * g * energy * speedWeight * 0.145;

          advX -= ((dirX * vAlong + sideX * vLateral) * dipoleAmp + sideX * sideAmp) * invAspect;
          advY -= (dirY * vAlong + sideY * vLateral) * dipoleAmp + sideY * sideAmp;

          const gCore = Math.exp(-r2Norm * 2.15);
          parting += gCore * energy * (0.28 + speedWeight * 0.52);
          const rimPart = g - gCore * 0.82;
          if (rimPart > 0) wakeRim += rimPart * energy * (0.35 + speedWeight * 0.65);
        }

        if (presence > 0.003) {
          const dpx = (nx - ptrX) * aspect;
          const dpy = ny - ptrY;
          const dp2 = dpx * dpx + dpy * dpy;
          const gNear = Math.exp(-dp2 / 0.032);
          advX -= dpx * gNear * presence * 0.055 * invAspect;
          advY -= dpy * gNear * presence * 0.055;
          parting += gNear * presence * 0.095;
          wakeRim += Math.exp(-dp2 / 0.078) * (1 - gNear) * presence * 0.095;
        }

        const advLen = Math.hypot(advX * aspect, advY);
        if (advLen > 0.29) {
          const clampScale = 0.29 / advLen;
          advX *= clampScale;
          advY *= clampScale;
        }
        if (parting > 0.95) parting = 0.95;
        if (wakeRim > 0.95) wakeRim = 0.95;
      }

      const pfx = pxBase * 1.26 - flowDriftX + seedX;
      const pfy = pyBase * 1.26 - flowDriftY + seedY;
      const qx = fallbackOrganicNoise(pfx, pfy + phaseSec * 0.031);
      const qy = fallbackOrganicNoise(pfx + 5.2, pfy - phaseSec * 0.027 + 1.3);
      const warpX = qx * 0.064 * invAspect;
      const warpY = qy * 0.064;

      const su = nx + warpX + advX;
      const sv = ny + warpY + advY;

      const d0x = (su - l0x) * l0irx;
      const d0y = (sv - l0y) * l0iry;
      const d1x = (su - l1x) * l1irx;
      const d1y = (sv - l1y) * l1iry;
      const d2x = (su - l2x) * l2irx;
      const d2y = (sv - l2y) * l2iry;
      const d3x = (su - l3x) * l3irx;
      const d3y = (sv - l3y) * l3iry;

      const w0 = Math.exp(-(d0x * d0x + d0y * d0y) * 4.05) * a0;
      const w1 = Math.exp(-(d1x * d1x + d1y * d1y) * 4.05) * a1;
      const w2 = Math.exp(-(d2x * d2x + d2y * d2y) * 4.05) * a2;
      const w3 = Math.exp(-(d3x * d3x + d3y * d3y) * 4.05) * a3;
      const invSum = 1 / (w0 + w1 + w2 + w3 + 0.0001);

      let mr = (c0r * w0 + c1r * w1 + c2r * w2 + c3r * w3) * invSum;
      let mg = (c0g * w0 + c1g * w1 + c2g * w2 + c3g * w3) * invSum;
      let mb = (c0b * w0 + c1b * w1 + c2b * w2 + c3b * w3) * invSum;

      const rawAlpha = 1 - (1 - w0) * (1 - w1) * (1 - w2) * (1 - w3);

      const envX = (nx + warpX * 0.52 + advX * 0.58 - 0.5) * 1.92;
      const envY = (ny + warpY * 0.52 + advY * 0.58 - 0.5) * 2.04;
      const edgeMargin = 1 - smoothstep(0.56, 1.04, Math.hypot(envX, envY));
      const marginFactor = isDark ? 0.06 + edgeMargin * 0.94 : edgeMargin;

      const coverage = rawAlpha * marginFactor * breathMod * readingAtten * lightBoost;
      const parted = coverage * (1 - parting * 0.42);
      const rimLift = wakeRim * (0.045 + rawAlpha * 0.135) * marginFactor * readingAtten;
      const finalCoverage = Math.min(0.92, Math.max(0, parted + rimLift));

      if (wakeRim > 0.01) {
        const rimTint = Math.min(0.28, wakeRim * 0.24);
        mr += (curR - mr) * rimTint;
        mg += (curG - mg) * rimTint;
        mb += (curB - mb) * rimTint;
      }

      const noise = dither[ditherIdx++];
      const outR = baseR + (mr - baseR) * finalCoverage + noise;
      const outG = baseG + (mg - baseG) * finalCoverage + noise;
      const outB = baseB + (mb - baseB) * finalCoverage + noise;

      data[pixelOffset++] = outR < 0 ? 0 : outR > 255 ? 255 : outR | 0;
      data[pixelOffset++] = outG < 0 ? 0 : outG > 255 ? 255 : outG | 0;
      data[pixelOffset++] = outB < 0 ? 0 : outB > 255 ? 255 : outB | 0;
      pixelOffset++;
    }
  }

  backend.ctx.putImageData(imageData, 0, 0);
}

function paintMistFrame(backend: MistBackend | null, state: MistRuntimeState): void {
  if (!backend) return;
  if (backend.kind === 'webgl2') {
    paintWebGL2MistFrame(backend, state);
  } else {
    paintFallback2DMistFrame(backend, state);
  }
}

/**
 * Air Bloom 柔雾呼吸舞台（WebGL2 GPU 片元着色器主渲染 + Canvas 2D 同构兜底）
 *
 * - 稳帧零拍频：前台纯 rAF 锁 60fps（120Hz 屏隔帧稳 60fps），切后台与静止收敛完全停表；
 * - 四周雪白留白：4 瓣 Air Bloom 高斯柔雾云团 + 柔羽化边缘留白包络，首屏 CSS 构图无缝衔接；
 * - 慢呼吸自然流动：Ashima 2D Simplex Noise 二阶域扭曲 + ~23s 呼吸周期 + 线性光混色 + IGN 抖动；
 * - 手指轻拨气流：6 节点扩散惯性尾迹 + 无散度 Kelvin 偶极推开与拖尾气流，绝不扰乱全局呼吸节奏；
 * - 兼容 dom-snapshot.ts：WebGL2 preserveDrawingBuffer 保证液态玻璃可直接低开销采样当前帧。
 */
export function SoftMistCanvas({
  preset,
  effectiveTheme,
  breathing,
  pointerFollow,
  readingLayoutActive
}: SoftMistCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backendRef = useRef<MistBackend | null>(null);

  const initialDark = effectiveTheme === 'dark';
  const initialBasis = flowBasis(preset.flow);
  const stateRef = useRef<MistRuntimeState>({
    preset,
    isDark: initialDark,
    palette: buildPaletteLinearCache(preset, initialDark),
    flowCos: initialBasis[0],
    flowSin: initialBasis[1],
    breathing,
    pointerFollow,
    readingLayoutActive,
    width: MIST_MAX_BUFFER_EDGE,
    height: 150,
    phaseSec: 0,
    lastTickMs: 0,
    lastDrawMs: 0,
    pointerTargetX: 0.5,
    pointerTargetY: 0.5,
    pointerX: 0.5,
    pointerY: 0.5,
    pointerVelX: 0,
    pointerVelY: 0,
    pointerTargetPresence: 0,
    pointerPresence: 0,
    pointerStir: 0,
    wake: createWakeTrail(),
    pointerBoostUntilMs: 0,
    windowFocused: typeof document !== 'undefined' ? document.hasFocus() : true,
    contextLost: false,
    rafId: 0,
    sleepTimerId: 0
  });

  const scheduleRef = useRef<(immediate?: boolean) => void>(() => {});

  const isDarkNow = effectiveTheme === 'dark';
  if (stateRef.current.preset !== preset || stateRef.current.isDark !== isDarkNow) {
    const [flowCosNow, flowSinNow] = flowBasis(preset.flow);
    stateRef.current.preset = preset;
    stateRef.current.isDark = isDarkNow;
    stateRef.current.palette = buildPaletteLinearCache(preset, isDarkNow);
    stateRef.current.flowCos = flowCosNow;
    stateRef.current.flowSin = flowSinNow;
  }
  stateRef.current.breathing = breathing;
  stateRef.current.pointerFollow = pointerFollow;
  stateRef.current.readingLayoutActive = readingLayoutActive;

  const ensureBackendAndSize = (canvas: HTMLCanvasElement): MistBackend | null => {
    let backend = backendRef.current;
    if (!backend) {
      const glBackend = tryCreateWebGL2Backend(canvas);
      if (glBackend) {
        backend = glBackend;
      } else {
        const [fallbackW, fallbackH] = computeMistBufferSize(
          window.innerWidth,
          window.innerHeight,
          MIST_FALLBACK_MAX_BUFFER_EDGE
        );
        canvas.width = fallbackW;
        canvas.height = fallbackH;
        backend = tryCreateCanvas2DBackend(canvas, fallbackW, fallbackH);
      }
      backendRef.current = backend;
    }
    if (!backend) return null;

    canvas.dataset.mistBackend = backend.kind;
    const maxEdge = backend.kind === 'webgl2' ? MIST_MAX_BUFFER_EDGE : MIST_FALLBACK_MAX_BUFFER_EDGE;
    const [bufW, bufH] = computeMistBufferSize(window.innerWidth, window.innerHeight, maxEdge);
    if (canvas.width !== bufW || canvas.height !== bufH) {
      canvas.width = bufW;
      canvas.height = bufH;
    }
    stateRef.current.width = bufW;
    stateRef.current.height = bufH;

    if (backend.kind === '2d' && (backend.width !== bufW || backend.height !== bufH)) {
      Object.assign(backend, resizeCanvas2DBuffers(backend.ctx, bufW, bufH));
    }
    return backend;
  };

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const backend = ensureBackendAndSize(canvas);
    if (!backend) return;

    if (!pointerFollow) {
      stateRef.current.pointerTargetPresence = 0;
      stateRef.current.pointerPresence = 0;
      stateRef.current.pointerStir = 0;
      stateRef.current.pointerVelX = 0;
      stateRef.current.pointerVelY = 0;
      for (let idx = 0; idx < stateRef.current.wake.length; idx++) {
        stateRef.current.wake[idx].vx = 0;
        stateRef.current.wake[idx].vy = 0;
        stateRef.current.wake[idx].energy = 0;
        stateRef.current.wake[idx].radius = 0.115 + idx * 0.026;
      }
    }

    paintMistFrame(backend, stateRef.current);
    scheduleRef.current(false);
  }, [preset, effectiveTheme, breathing, pointerFollow, readingLayoutActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const state = stateRef.current;
    ensureBackendAndSize(canvas);

    const cancelScheduled = () => {
      if (state.rafId) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      if (state.sleepTimerId) {
        window.clearTimeout(state.sleepTimerId);
        state.sleepTimerId = 0;
      }
    };

    const renderFrame = () => {
      paintMistFrame(backendRef.current, state);
    };

    const isPointerSettling = (): boolean => {
      if (!state.pointerFollow) return false;
      if (
        Math.abs(state.pointerTargetX - state.pointerX) > 0.0004 ||
        Math.abs(state.pointerTargetY - state.pointerY) > 0.0004 ||
        Math.abs(state.pointerTargetPresence - state.pointerPresence) > 0.002 ||
        state.pointerStir > 0.008 ||
        Math.abs(state.pointerVelX) > 0.0015 ||
        Math.abs(state.pointerVelY) > 0.0015
      ) {
        return true;
      }
      for (let idx = 0; idx < state.wake.length; idx++) {
        if (state.wake[idx].energy > 0.008) return true;
      }
      return false;
    };

    const getTargetIntervalMs = (now: number, settling: boolean): number | null => {
      if (state.contextLost) return null;
      return computeMistFrameIntervalMs({
        hidden: typeof document !== 'undefined' && document.hidden,
        breathing: state.breathing,
        pointerFollow: state.pointerFollow,
        pointerSettling: settling,
        pointerBoostActive: now < state.pointerBoostUntilMs,
        windowFocused: state.windowFocused,
        readingLayoutActive: state.readingLayoutActive
      });
    };

    const scheduleNext = (immediate = false) => {
      const now = performance.now();
      const settling = isPointerSettling();
      const intervalMs = getTargetIntervalMs(now, settling);
      if (intervalMs === null) {
        cancelScheduled();
        return;
      }

      if (immediate) {
        if (state.sleepTimerId) {
          window.clearTimeout(state.sleepTimerId);
          state.sleepTimerId = 0;
        }
        if (!state.rafId) {
          state.rafId = window.requestAnimationFrame(tick);
        }
        return;
      }

      if (state.rafId || state.sleepTimerId) return;

      if (intervalMs < BLURRED_INTERVAL_MS) {
        state.rafId = window.requestAnimationFrame(tick);
        return;
      }

      const elapsed = state.lastDrawMs > 0 ? now - state.lastDrawMs : intervalMs;
      const remaining = intervalMs - elapsed;
      if (remaining <= 16) {
        state.rafId = window.requestAnimationFrame(tick);
      } else {
        state.sleepTimerId = window.setTimeout(() => {
          state.sleepTimerId = 0;
          if ((typeof document !== 'undefined' && document.hidden) || state.contextLost) return;
          if (!state.rafId) {
            state.rafId = window.requestAnimationFrame(tick);
          }
        }, Math.max(8, remaining - 14));
      }
    };

    const tick = (now: number) => {
      state.rafId = 0;
      if ((typeof document !== 'undefined' && document.hidden) || state.contextLost) return;

      const settlingBefore = isPointerSettling();
      const intervalMs = getTargetIntervalMs(now, settlingBefore);
      if (intervalMs === null) {
        cancelScheduled();
        return;
      }

      if (state.lastDrawMs > 0) {
        const gapMs = now - state.lastDrawMs;
        const minGapMs =
          intervalMs <= ACTIVE_POINTER_INTERVAL_MS ? MIN_60FPS_DRAW_GAP_MS : intervalMs - 4;
        if (gapMs < minGapMs) {
          scheduleNext(false);
          return;
        }
      }

      const drawDt =
        state.lastDrawMs > 0
          ? Math.min(0.06, Math.max(0.001, (now - state.lastDrawMs) / 1000))
          : state.lastTickMs > 0
            ? Math.min(0.06, Math.max(0.001, (now - state.lastTickMs) / 1000))
            : 1 / 60;
      state.lastTickMs = now;
      state.lastDrawMs = now;

      if (state.breathing) {
        state.phaseSec += drawDt;
      }

      if (state.pointerFollow) {
        const posFactor = 1 - Math.exp(-drawDt * 11.5);
        const fadeSpeed = state.pointerTargetPresence > state.pointerPresence ? 4.8 : 1.7;
        const fadeFactor = 1 - Math.exp(-drawDt * fadeSpeed);
        const velDecay = Math.exp(-drawDt * 3.8);
        const stirDecay = Math.exp(-drawDt * 2.75);

        const prevX = state.pointerX;
        const prevY = state.pointerY;

        state.pointerX += (state.pointerTargetX - state.pointerX) * posFactor;
        state.pointerY += (state.pointerTargetY - state.pointerY) * posFactor;
        state.pointerPresence += (state.pointerTargetPresence - state.pointerPresence) * fadeFactor;

        const safeDt = Math.max(0.008, drawDt);
        const rawVx = ((state.pointerX - prevX) / safeDt) * 0.19;
        const rawVy = ((state.pointerY - prevY) / safeDt) * 0.19;
        const clampedVx = Math.max(-0.34, Math.min(0.34, rawVx));
        const clampedVy = Math.max(-0.34, Math.min(0.34, rawVy));
        state.pointerVelX = state.pointerVelX * velDecay + clampedVx * (1 - velDecay);
        state.pointerVelY = state.pointerVelY * velDecay + clampedVy * (1 - velDecay);

        const speedMag = Math.hypot(state.pointerVelX, state.pointerVelY);
        const targetStir = Math.min(1, speedMag * 8.2);
        if (targetStir > state.pointerStir) {
          state.pointerStir += (targetStir - state.pointerStir) * (1 - Math.exp(-drawDt * 13));
        } else {
          state.pointerStir *= stirDecay;
        }

        const head = state.wake[0];
        const headTrack = 1 - Math.exp(-drawDt * 14);
        head.x += (state.pointerX - head.x) * headTrack;
        head.y += (state.pointerY - head.y) * headTrack;
        head.vx = state.pointerVelX;
        head.vy = state.pointerVelY;
        const headTargetEnergy = state.pointerStir;
        head.energy +=
          (headTargetEnergy - head.energy) *
          (1 - Math.exp(-drawDt * (headTargetEnergy > head.energy ? 13 : 3.1)));
        head.radius = 0.115 + (1 - head.energy) * 0.035;

        const motionDrive = Math.min(1, speedMag * 12);
        for (let idx = 1; idx < state.wake.length; idx++) {
          const prevNode = state.wake[idx - 1];
          const node = state.wake[idx];
          const baseRadius = 0.115 + idx * 0.026;
          const followRate = (0.45 + motionDrive * 7.2) / (1 + idx * 0.34);
          const follow = 1 - Math.exp(-drawDt * followRate);
          const inertiaCoast = 0.24 * drawDt;

          node.x += (prevNode.x - node.x) * follow + node.vx * inertiaCoast;
          node.y += (prevNode.y - node.y) * follow + node.vy * inertiaCoast;

          const velFollow = 1 - Math.exp(-drawDt * (2.6 + motionDrive * 5.8) / (1 + idx * 0.25));
          const nodeVelDecay = Math.exp(-drawDt * (2.2 + idx * 0.2));
          const targetVx = state.pointerStir <= 0.04 ? 0 : prevNode.vx * 0.88;
          const targetVy = state.pointerStir <= 0.04 ? 0 : prevNode.vy * 0.88;
          node.vx = (node.vx + (targetVx - node.vx) * velFollow) * nodeVelDecay;
          node.vy = (node.vy + (targetVy - node.vy) * velFollow) * nodeVelDecay;

          if (state.pointerStir <= 0.04) {
            node.energy *= Math.exp(-drawDt * (2.55 + idx * 0.22));
          } else {
            const targetEnergy = prevNode.energy * 0.87;
            const energyRate = targetEnergy > node.energy ? 5.2 : 2.35 + idx * 0.16;
            node.energy += (targetEnergy - node.energy) * (1 - Math.exp(-drawDt * energyRate));
          }
          node.radius = baseRadius + (1 - node.energy) * 0.055;
          if (node.energy <= 0.008) {
            node.energy = 0;
            node.vx = 0;
            node.vy = 0;
          }
        }

        if (Math.abs(state.pointerTargetX - state.pointerX) <= 0.0004) {
          state.pointerX = state.pointerTargetX;
        }
        if (Math.abs(state.pointerTargetY - state.pointerY) <= 0.0004) {
          state.pointerY = state.pointerTargetY;
        }
        if (Math.abs(state.pointerTargetPresence - state.pointerPresence) <= 0.002) {
          state.pointerPresence = state.pointerTargetPresence;
        }
        if (state.pointerStir <= 0.008) state.pointerStir = 0;
        if (Math.abs(state.pointerVelX) <= 0.0015) state.pointerVelX = 0;
        if (Math.abs(state.pointerVelY) <= 0.0015) state.pointerVelY = 0;
        if (head.energy <= 0.008) head.energy = 0;
      }

      renderFrame();
      scheduleNext(false);
    };

    scheduleRef.current = scheduleNext;
    scheduleNext(true);

    let resizeTimer = 0;
    const handleResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = 0;
        const el = canvasRef.current;
        if (!el) return;
        ensureBackendAndSize(el);
        renderFrame();
      }, RESIZE_DEBOUNCE_MS);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelScheduled();
        state.lastTickMs = 0;
        state.lastDrawMs = 0;
      } else {
        renderFrame();
        const resumedAt = performance.now();
        state.lastTickMs = resumedAt;
        state.lastDrawMs = resumedAt;
        scheduleNext(true);
      }
    };

    const handleFocus = () => {
      state.windowFocused = true;
      state.lastDrawMs = 0;
      scheduleNext(true);
    };

    const handleBlur = () => {
      state.windowFocused = false;
      if (state.pointerFollow) {
        state.pointerTargetPresence = 0;
        state.pointerBoostUntilMs = performance.now() + POINTER_BOOST_MS;
        scheduleNext(true);
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      state.contextLost = true;
      cancelScheduled();
      backendRef.current = null;
    };

    const handleContextRestored = () => {
      state.contextLost = false;
      const el = canvasRef.current;
      if (!el) return;
      ensureBackendAndSize(el);
      state.lastTickMs = 0;
      state.lastDrawMs = 0;
      renderFrame();
      scheduleNext(true);
    };

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus, { passive: true });
    window.addEventListener('blur', handleBlur, { passive: true });
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    return () => {
      cancelScheduled();
      if (resizeTimer) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      const backendToDispose = backendRef.current;
      backendRef.current = null;
      if (backendToDispose?.kind === 'webgl2') {
        disposeMistBackend(backendToDispose, false);
        const glRef = backendToDispose.gl;
        queueMicrotask(() => {
          if (!canvas.isConnected && !glRef.isContextLost()) {
            glRef.getExtension('WEBGL_lose_context')?.loseContext();
          }
        });
      }
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  useEffect(() => {
    if (!pointerFollow) return;

    const state = stateRef.current;

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const nx = Math.max(0, Math.min(1, event.clientX / vw));
      const ny = Math.max(0, Math.min(1, event.clientY / vh));

      if (state.pointerPresence < 0.02 && state.pointerTargetPresence === 0) {
        state.pointerX = nx;
        state.pointerY = ny;
        for (let idx = 0; idx < state.wake.length; idx++) {
          state.wake[idx].x = nx;
          state.wake[idx].y = ny;
          state.wake[idx].vx = 0;
          state.wake[idx].vy = 0;
          state.wake[idx].energy = 0;
          state.wake[idx].radius = 0.115 + idx * 0.026;
        }
      }

      const aspect = vw / vh;
      const moveDist = Math.hypot((nx - state.pointerTargetX) * aspect, ny - state.pointerTargetY);
      if (moveDist > 0.0005) {
        state.pointerStir = Math.min(1, state.pointerStir + Math.min(0.24, moveDist * 3.8));
      }

      state.pointerTargetX = nx;
      state.pointerTargetY = ny;
      state.pointerTargetPresence = 1;
      state.pointerBoostUntilMs = performance.now() + POINTER_BOOST_MS;
      if (!state.rafId) {
        scheduleRef.current(true);
      }
    };

    const handlePointerLeave = () => {
      state.pointerTargetPresence = 0;
      state.pointerBoostUntilMs = performance.now() + POINTER_BOOST_MS;
      if (!state.rafId) {
        scheduleRef.current(true);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [pointerFollow]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-qipage-soft-mist=""
      data-mist-preset={preset.id}
      data-mist-breathing={breathing ? 'on' : 'off'}
      data-mist-pointer={pointerFollow ? 'on' : 'off'}
      className="pointer-events-none fixed inset-0 -z-50 size-full select-none"
    />
  );
}

export default SoftMistCanvas;
