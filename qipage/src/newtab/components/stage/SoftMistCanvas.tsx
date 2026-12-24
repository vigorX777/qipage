import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RgbTuple, SoftMistFlowDirection, SoftMistPreset } from '../../soft-mist-presets';
import type { EffectiveTheme } from '../../types-ui';

export interface SoftMistCanvasProps {
  preset: SoftMistPreset;
  effectiveTheme: EffectiveTheme;
  breathing: boolean;
  pointerFollow: boolean;
  readingLayoutActive: boolean;
}

export const MIST_MAX_BUFFER_EDGE = 128;
export const MIST_MIN_BUFFER_EDGE = 64;
export const MIST_WAKE_TRAIL_LENGTH = 4;

export const BREATH_INTERVAL_MS = 33; // ~30 fps: silky fluid flow (~0.6ms/frame, <2% single-core CPU)
export const ACTIVE_POINTER_INTERVAL_MS = 16; // ~60 fps while cursor stirs mist and wake settles
export const READING_POINTER_INTERVAL_MS = 33; // ~30 fps while moving cursor in reading layout
export const READING_INTERVAL_MS = 84; // ~12 fps while reading multi-engine answers
export const BLURRED_INTERVAL_MS = 125; // 8 fps when browser window is unfocused
const POINTER_BOOST_MS = 720;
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

/**
 * Pure frame-budget decision for the mist canvas loop.
 * Returns `null` when the loop must fully stop (hidden tab, both switches off, or cursor-only settled).
 */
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

export function computeMistBufferSize(viewportWidth: number, viewportHeight: number): [number, number] {
  const safeWidth = Math.max(1, viewportWidth || 1280);
  const safeHeight = Math.max(1, viewportHeight || 800);
  if (safeWidth >= safeHeight) {
    const width = MIST_MAX_BUFFER_EDGE;
    const height = Math.max(
      MIST_MIN_BUFFER_EDGE,
      Math.round((safeHeight / safeWidth) * MIST_MAX_BUFFER_EDGE)
    );
    return [width, height];
  }
  const height = MIST_MAX_BUFFER_EDGE;
  const width = Math.max(
    MIST_MIN_BUFFER_EDGE,
    Math.round((safeWidth / safeHeight) * MIST_MAX_BUFFER_EDGE)
  );
  return [width, height];
}

function parseHexRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ] as const;
}

function flowBasis(flow: SoftMistFlowDirection): readonly [number, number] {
  if (flow === 'bottom-left-to-top-right') {
    return [0.766, -0.643] as const; // ~ -40 deg (bottom-left -> top-right)
  }
  if (flow === 'top-left-to-bottom-right') {
    return [0.766, 0.643] as const; // ~ +40 deg (top-left -> bottom-right)
  }
  return [0.966, -0.259] as const; // ~ -15 deg sweeping left -> right
}

function deterministicNoise(x: number, y: number): number {
  let hash = (x * 374761393 + y * 668265263) | 0;
  hash = ((hash ^ (hash >>> 13)) * 1274126177) | 0;
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295;
}

interface FluidBufferCache {
  width: number;
  height: number;
  imageData: ImageData;
  xs: Float32Array;
  ys: Float32Array;
  dither: Float32Array;
}

function createFluidBufferCache(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): FluidBufferCache {
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;
  for (let i = 3; i < data.length; i += 4) {
    data[i] = 255;
  }
  const xs = new Float32Array(width);
  const ys = new Float32Array(height);
  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;
  for (let x = 0; x < width; x++) xs[x] = x * invW;
  for (let y = 0; y < height; y++) ys[y] = y * invH;

  const dither = new Float32Array(width * height);
  let idx = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Triangular dithering in [-0.75, +0.75] out of 255 eliminates pastel gradient banding
      dither[idx++] = (deterministicNoise(x, y) - deterministicNoise(x + 31, y + 17)) * 0.75;
    }
  }

  return { width, height, imageData, xs, ys, dither };
}

interface WakeNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  energy: number;
}

interface MistRuntimeState {
  preset: SoftMistPreset;
  isDark: boolean;
  baseRgb: RgbTuple;
  flowCos: number;
  flowSin: number;
  breathing: boolean;
  pointerFollow: boolean;
  readingLayoutActive: boolean;
  width: number;
  height: number;
  phaseSec: number;
  stirPhase: number;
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
  rafId: number;
  sleepTimerId: number;
}

function createWakeTrail(): WakeNode[] {
  return Array.from({ length: MIST_WAKE_TRAIL_LENGTH }, () => ({
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    energy: 0
  }));
}

/**
 * Renders a full-viewport 2-octave domain-warped fluid mist frame into the pre-allocated
 * low-res ImageData buffer (≤128px long edge, ~40KB). Hardware bilinear scaling turns the
 * continuous fluid field into butter-smooth atmospheric mist with zero blur-filter cost.
 */
function paintFluidMistFrame(
  ctx: CanvasRenderingContext2D | null,
  cache: FluidBufferCache | null,
  state: MistRuntimeState
): void {
  if (!ctx || !cache) return;

  const {
    width,
    height,
    isDark,
    preset,
    baseRgb,
    flowCos,
    flowSin,
    pointerFollow: followOn,
    readingLayoutActive: reading,
    wake
  } = state;

  const data = cache.imageData.data;
  const xs = cache.xs;
  const ys = cache.ys;
  const dither = cache.dither;

  const colors = isDark ? preset.colorsDark : preset.colorsLight;
  const [c0r, c0g, c0b] = colors[0];
  const [c1r, c1g, c1b] = colors[1];
  const [c2r, c2g, c2b] = colors[2];
  const [curR, curG, curB] = isDark ? preset.cursorDark : preset.cursorLight;
  const [baseR, baseG, baseB] = baseRgb;

  const sin = Math.sin;
  const cos = Math.cos;
  const t = state.phaseSec;
  const stirT = state.stirPhase;
  const seed = preset.phaseSeed * 1.37 + 0.45;
  const readingAtten = reading ? 0.82 : 1;

  // Two coupled macro breathing rhythms expand and relax the entire screen smoothly
  const macroBreath = 0.5 + 0.5 * sin(t * 0.56 + seed * 0.7);
  const tideBreath = 0.5 + 0.5 * cos(t * 0.34 - seed * 0.4);
  const stirBoost = followOn ? state.pointerStir : 0;
  const breathLift = macroBreath * 0.18 + tideBreath * 0.1 + stirBoost * 0.08;
  const warpAmp = 0.4 + macroBreath * 0.12 + stirBoost * 0.1;

  // Pre-extract active pointer wake nodes for fast inner-loop fluid advection & breathing coupling
  const activeWake = followOn && (state.pointerPresence > 0.004 || state.pointerStir > 0.004);
  const w0 = wake[0];
  const w1 = wake[1];
  const w2 = wake[2];
  const w3 = wake[3];
  const w0e = activeWake ? w0.energy : 0;
  const w1e = activeWake ? w1.energy : 0;
  const w2e = activeWake ? w2.energy : 0;
  const w3e = activeWake ? w3.energy : 0;
  const presence = activeWake ? state.pointerPresence : 0;
  const pointerX = state.pointerX;
  const pointerY = state.pointerY;
  const stirLevel = activeWake ? state.pointerStir : 0;

  const aspect = width / Math.max(1, height);
  const aspectSq = aspect * aspect;

  // Precompute slow time offsets outside the pixel loop
  const tWarp1 = t * 0.42;
  const tWarp2 = t * 0.31;
  const tWarp3 = t * 0.49;
  const tFlow1 = t * 0.38;
  const tFlow2 = t * 0.3;
  const tFlow3 = t * 0.26;
  const tBreathWave = t * 0.84;

  let p = 0;
  let dIdx = 0;

  for (let y = 0; y < height; y++) {
    const ny = ys[y];
    const cy = ny - 0.5;

    const dyP = ny - pointerY;
    const dyP2 = dyP * dyP;
    const dy0 = ny - w0.y;
    const dy02 = dy0 * dy0;
    const dy1 = ny - w1.y;
    const dy12 = dy1 * dy1;
    const dy2 = ny - w2.y;
    const dy22 = dy2 * dy2;
    const dy3 = ny - w3.y;
    const dy32 = dy3 * dy3;

    for (let x = 0; x < width; x++) {
      const nx = xs[x];
      const cx = nx - 0.5;

      // Pointer fluid advection, vortex curl, and localized breathing excitation
      let advX = 0;
      let advY = 0;
      let wakeEnergy = 0;
      let cursorGlow = 0;

      if (activeWake) {
        const dxP = nx - pointerX;
        const distP2 = dxP * dxP * aspectSq + dyP2;
        const nearPointer = presence / (1 + distP2 * 6.2);
        cursorGlow = nearPointer;

        if (w0e > 0.003) {
          const dx0 = nx - w0.x;
          const d0 = w0e / (1 + (dx0 * dx0 * aspectSq + dy02) * 6.8);
          // Push mist along cursor velocity + curl it tangentially like silk smoke
          advX -= w0.vx * d0 * 2.25 + dy0 * d0 * 0.36;
          advY -= w0.vy * d0 * 2.25 - dx0 * d0 * 0.36;
          wakeEnergy += d0;
        }
        if (w1e > 0.003) {
          const dx1 = nx - w1.x;
          const d1 = w1e / (1 + (dx1 * dx1 * aspectSq + dy12) * 5.2);
          advX -= w1.vx * d1 * 1.75 - dy1 * d1 * 0.24;
          advY -= w1.vy * d1 * 1.75 + dx1 * d1 * 0.24;
          wakeEnergy += d1 * 0.8;
        }
        if (w2e > 0.003) {
          const dx2 = nx - w2.x;
          const d2 = w2e / (1 + (dx2 * dx2 * aspectSq + dy22) * 4.0);
          advX -= w2.vx * d2 * 1.3;
          advY -= w2.vy * d2 * 1.3;
          wakeEnergy += d2 * 0.6;
        }
        if (w3e > 0.003) {
          const dx3 = nx - w3.x;
          const d3 = w3e / (1 + (dx3 * dx3 * aspectSq + dy32) * 3.1);
          advX -= w3.vx * d3 * 0.9;
          advY -= w3.vy * d3 * 0.9;
          wakeEnergy += d3 * 0.42;
        }

        // Gentle radial breathing ripple emanating from the cursor while stirring
        if (stirLevel > 0.004) {
          const ripple = sin(Math.sqrt(distP2) * 9.0 - stirT * 4.4) * nearPointer * stirLevel * 0.13;
          advX += dxP * ripple;
          advY += dyP * ripple;
        }
      }

      // Rotate viewport space along the preset's signature flow axis so mist streams corner-to-corner
      const sx = (cx + advX) * aspect * 0.86;
      const sy = cy + advY;
      const rx = sx * flowCos - sy * flowSin;
      const ry = sx * flowSin + sy * flowCos;

      // Local breathing modulation: pointer wake accelerates & deepens local cloud undulation
      const localPhase = wakeEnergy * 1.95 + cursorGlow * 0.55;

      // First-octave broad fluid currents sweeping across the whole viewport
      const qx =
        sin(ry * 2.55 + tWarp1 + seed + localPhase * 0.7) * warpAmp +
        cos(rx * 1.85 - tWarp2 + seed * 1.3) * (warpAmp * 0.68);
      const qy =
        cos(rx * 2.35 - tWarp1 * 0.88 + seed * 0.8 - localPhase * 0.6) * warpAmp +
        sin(ry * 1.95 + tWarp2 * 1.12 - seed * 0.6) * (warpAmp * 0.68);

      // Second-octave domain fold produces flowing silky ribbons rather than circular blobs
      const ux = rx + qx * 0.92 + sin((ry + qy) * 3.15 - tWarp3 + seed + localPhase) * 0.17;
      const uy = ry + qy * 0.92 + cos((rx + qx) * 2.85 + tWarp3 * 0.86 - seed) * 0.17;

      // Three broad, organically interwoven mist currents spanning the full canvas
      const s0 = 0.5 + 0.5 * sin(ux * 1.95 + uy * 0.82 - tFlow1 + seed + 0.25);
      const s1 = 0.5 + 0.5 * cos(ux * 1.45 - uy * 2.05 + tFlow2 + seed * 1.65 + qx * 1.25);
      const s2 = 0.5 + 0.5 * sin(-ux * 1.85 + uy * 1.15 - tFlow3 + seed * 2.3 + qy * 1.35);

      // Bias the three colors gently along the flowing axis so the palette keeps clear harmony
      const axisPos = Math.max(-1, Math.min(1, rx * 0.88 + qx * 0.55));
      const w0c = s0 * s0 * (0.95 - axisPos * 0.42);
      const w1c = s1 * s1 * (0.92 + (1 - Math.abs(axisPos)) * 0.34);
      const w2c = s2 * s2 * (0.95 + axisPos * 0.42);
      const wSum = w0c + w1c + w2c + 0.0001;
      const invSum = 1 / wSum;

      let mr = (c0r * w0c + c1r * w1c + c2r * w2c) * invSum;
      let mg = (c0g * w0c + c1g * w1c + c2g * w2c) * invSum;
      let mb = (c0b * w0c + c1b * w1c + c2b * w2c) * invSum;

      // Flowing veil density: reaches all edges while leaving moving luminous air pockets
      const veilWave =
        0.5 +
        0.5 * sin((ux * 0.92 + uy * 0.76) * 2.05 + tBreathWave * 0.55 + seed * 0.9 + localPhase * 0.95);
      const secondaryVeil =
        0.5 + 0.5 * cos((ux * 0.95 - uy * 1.42) * 1.78 - tBreathWave * 0.4 + qx * 1.35);
      // Smoothly carve moving luminous air pockets (light) / velvety quiet troughs (dark)
      // so flowing ribbons clearly breathe and drift across the whole canvas
      const rawVeil = veilWave * 0.62 + secondaryVeil * 0.38;
      const shapedVeil = rawVeil * rawVeil * (3 - 2 * rawVeil); // smoothstep S-curve
      const airRibbon = (isDark ? 0.14 : 0.1) + shapedVeil * 0.68 + breathLift * shapedVeil;

      // Cursor wake blooms the local mist and shifts its breathing crest visibly
      const localBloom = Math.min(
        0.48,
        wakeEnergy * 0.42 + cursorGlow * (0.12 + stirLevel * 0.22)
      );
      let coverage = (airRibbon + localBloom) * readingAtten;
      if (coverage > 0.92) coverage = 0.92;
      else if (coverage < 0) coverage = 0;

      // Blend a subtle luminous whisper tint right inside the cursor wake
      if (cursorGlow > 0.01) {
        const tintMix = Math.min(0.45, cursorGlow * (0.24 + stirLevel * 0.22));
        mr += (curR - mr) * tintMix;
        mg += (curG - mg) * tintMix;
        mb += (curB - mb) * tintMix;
      }

      const noise = dither[dIdx++];
      let r: number;
      let g: number;
      let b: number;

      if (isDark) {
        // Soft screen-like lift over velvety night canvas keeps dark mode deep yet atmospheric
        const lift = coverage * 0.74;
        r = baseR + (mr - baseR * 0.48) * lift + noise;
        g = baseG + (mg - baseG * 0.48) * lift + noise;
        b = baseB + (mb - baseB * 0.48) * lift + noise;
      } else {
        // Airy pigment veil over snow-white canvas preserves Air Bloom transparency
        const veil = coverage * 0.86;
        r = baseR + (mr - baseR) * veil + noise;
        g = baseG + (mg - baseG) * veil + noise;
        b = baseB + (mb - baseB) * veil + noise;
      }

      data[p++] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
      data[p++] = g < 0 ? 0 : g > 255 ? 255 : g | 0;
      data[p++] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
      p++; // alpha already initialized to 255
    }
  }

  ctx.putImageData(cache.imageData, 0, 0);
}

/**
 * 超低分 Canvas 2D 连续域扭曲流体柔雾舞台（≤ 128px 长边 + GPU 双线性上采样 + 自适应休眠帧率）
 *
 * - 全域蔓延流动：二阶域扭曲流体场横跨整个视口流淌与呼吸，无孤立圆斑边界；
 * - 真实流体鼠标互动：4 节点惯性尾流对雾场施加平流推涌、切向旋涡与局部呼吸共振；
 * - 极致低内存低耗时：单页缓冲约 40 KB（< 0.1 MB）、单帧 ~0.6 ms、运行期零堆分配；
 * - 兼容 dom-snapshot.ts：无 CSS animation/transform/filter，液态玻璃可直接低开销采样当前画布帧。
 */
export function SoftMistCanvas({
  preset,
  effectiveTheme,
  breathing,
  pointerFollow,
  readingLayoutActive
}: SoftMistCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const bufferCacheRef = useRef<FluidBufferCache | null>(null);

  const initialBasis = flowBasis(preset.flow);
  const stateRef = useRef<MistRuntimeState>({
    preset,
    isDark: effectiveTheme === 'dark',
    baseRgb: parseHexRgb(effectiveTheme === 'dark' ? preset.baseDark : preset.baseLight),
    flowCos: initialBasis[0],
    flowSin: initialBasis[1],
    breathing,
    pointerFollow,
    readingLayoutActive,
    width: MIST_MAX_BUFFER_EDGE,
    height: 80,
    phaseSec: 0,
    stirPhase: 0,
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
    rafId: 0,
    sleepTimerId: 0
  });

  const scheduleRef = useRef<(immediate?: boolean) => void>(() => {});

  // Keep latest reactive props synced into the mutable loop state without recreating listeners
  const isDarkNow = effectiveTheme === 'dark';
  const [flowCosNow, flowSinNow] = flowBasis(preset.flow);
  stateRef.current.preset = preset;
  stateRef.current.isDark = isDarkNow;
  stateRef.current.baseRgb = parseHexRgb(isDarkNow ? preset.baseDark : preset.baseLight);
  stateRef.current.flowCos = flowCosNow;
  stateRef.current.flowSin = flowSinNow;
  stateRef.current.breathing = breathing;
  stateRef.current.pointerFollow = pointerFollow;
  stateRef.current.readingLayoutActive = readingLayoutActive;

  // Synchronously ensure buffer & paint frame 0 on mount / preset / theme switch
  // (runs inside flushSync during View Transition theme sweep so no stale frame flashes)
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!ctxRef.current) {
      ctxRef.current = canvas.getContext('2d', { alpha: false });
    }
    const ctx = ctxRef.current;
    if (!ctx) return;

    const [bufW, bufH] = computeMistBufferSize(window.innerWidth, window.innerHeight);
    if (canvas.width !== bufW || canvas.height !== bufH) {
      canvas.width = bufW;
      canvas.height = bufH;
    }
    stateRef.current.width = bufW;
    stateRef.current.height = bufH;

    if (
      !bufferCacheRef.current ||
      bufferCacheRef.current.width !== bufW ||
      bufferCacheRef.current.height !== bufH
    ) {
      bufferCacheRef.current = createFluidBufferCache(ctx, bufW, bufH);
    }

    if (!pointerFollow) {
      stateRef.current.pointerTargetPresence = 0;
      stateRef.current.pointerPresence = 0;
      stateRef.current.pointerStir = 0;
      stateRef.current.pointerVelX = 0;
      stateRef.current.pointerVelY = 0;
      for (let i = 0; i < stateRef.current.wake.length; i++) {
        stateRef.current.wake[i].vx = 0;
        stateRef.current.wake[i].vy = 0;
        stateRef.current.wake[i].energy = 0;
      }
    }

    paintFluidMistFrame(ctx, bufferCacheRef.current, stateRef.current);
    scheduleRef.current(true);
  }, [preset, effectiveTheme, breathing, pointerFollow, readingLayoutActive]);

  // Core animation loop, adaptive frame scheduler, visibility/focus/resize lifecycle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!ctxRef.current) {
      ctxRef.current = canvas.getContext('2d', { alpha: false });
    }

    const state = stateRef.current;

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
      paintFluidMistFrame(ctxRef.current, bufferCacheRef.current, state);
    };

    const isPointerSettling = (): boolean => {
      if (!state.pointerFollow) return false;
      if (
        Math.abs(state.pointerTargetX - state.pointerX) > 0.0004 ||
        Math.abs(state.pointerTargetY - state.pointerY) > 0.0004 ||
        Math.abs(state.pointerTargetPresence - state.pointerPresence) > 0.002 ||
        state.pointerStir > 0.008 ||
        Math.abs(state.pointerVelX) > 0.002 ||
        Math.abs(state.pointerVelY) > 0.002
      ) {
        return true;
      }
      for (let i = 0; i < state.wake.length; i++) {
        if (state.wake[i].energy > 0.008) return true;
      }
      return false;
    };

    const getTargetIntervalMs = (now: number, settling: boolean): number | null => {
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
          state.lastTickMs = 0;
          state.rafId = window.requestAnimationFrame(tick);
        }
        return;
      }
      if (state.rafId || state.sleepTimerId) return;

      const elapsed = now - state.lastDrawMs;
      const remaining = intervalMs - elapsed;

      if (intervalMs <= ACTIVE_POINTER_INTERVAL_MS || remaining <= 16) {
        state.rafId = window.requestAnimationFrame(tick);
      } else {
        // Truly sleep main thread between slow-breathing frames (saves ~83% wakeups on 120Hz displays)
        state.sleepTimerId = window.setTimeout(() => {
          state.sleepTimerId = 0;
          if (typeof document !== 'undefined' && document.hidden) return;
          state.rafId = window.requestAnimationFrame(tick);
        }, Math.max(4, remaining - 14));
      }
    };

    const tick = (now: number) => {
      state.rafId = 0;
      if (typeof document !== 'undefined' && document.hidden) return;

      const prevTick = state.lastTickMs || now;
      const dt = Math.min(0.1, Math.max(0.001, (now - prevTick) / 1000));
      state.lastTickMs = now;

      const settlingBefore = isPointerSettling();
      const intervalMs = getTargetIntervalMs(now, settlingBefore);
      if (intervalMs === null) {
        cancelScheduled();
        return;
      }
      if (state.lastDrawMs > 0 && now - state.lastDrawMs < intervalMs - 4) {
        scheduleNext(false);
        return;
      }

      const drawDt = state.lastDrawMs > 0
        ? Math.min(0.16, Math.max(0.001, (now - state.lastDrawMs) / 1000))
        : dt;
      state.lastDrawMs = now;

      if (state.breathing) {
        // Stirring the mist with the pointer gently accelerates the global breath tide
        const stirSpeedBoost = state.pointerFollow ? 1 + state.pointerStir * 0.75 : 1;
        state.phaseSec += drawDt * stirSpeedBoost;
      }

      if (state.pointerFollow) {
        // Frame-rate independent exponential damping (identical feel on 60Hz & 120Hz displays)
        const posFactor = 1 - Math.exp(-drawDt * 7.8);
        const fadeSpeed = state.pointerTargetPresence > state.pointerPresence ? 5.2 : 2.1;
        const fadeFactor = 1 - Math.exp(-drawDt * fadeSpeed);
        const velDecay = Math.exp(-drawDt * 5.2);
        const stirDecay = Math.exp(-drawDt * 3.8);

        const prevX = state.pointerX;
        const prevY = state.pointerY;

        state.pointerX += (state.pointerTargetX - state.pointerX) * posFactor;
        state.pointerY += (state.pointerTargetY - state.pointerY) * posFactor;
        state.pointerPresence += (state.pointerTargetPresence - state.pointerPresence) * fadeFactor;

        // Derive smooth fluid velocity from cursor travel and decay smoothly after stop
        const stepVx = Math.max(-0.32, Math.min(0.32, (state.pointerX - prevX) / Math.max(0.012, drawDt) * 0.16));
        const stepVy = Math.max(-0.32, Math.min(0.32, (state.pointerY - prevY) / Math.max(0.012, drawDt) * 0.16));
        state.pointerVelX = state.pointerVelX * velDecay + stepVx * (1 - velDecay);
        state.pointerVelY = state.pointerVelY * velDecay + stepVy * (1 - velDecay);

        const speedMag = Math.hypot(state.pointerVelX, state.pointerVelY);
        const targetStir = Math.min(1, speedMag * 7.5);
        if (targetStir > state.pointerStir) {
          state.pointerStir += (targetStir - state.pointerStir) * (1 - Math.exp(-drawDt * 12));
        } else {
          state.pointerStir *= stirDecay;
        }

        if (state.pointerStir > 0.008) {
          state.stirPhase += drawDt * (1.1 + state.pointerStir * 2.4);
        }

        // Propagate fluid wake chain (each trailing node follows the previous with silky lag)
        const head = state.wake[0];
        head.x = state.pointerX;
        head.y = state.pointerY;
        head.vx = state.pointerVelX;
        head.vy = state.pointerVelY;
        const headTargetEnergy = state.pointerStir;
        head.energy += (headTargetEnergy - head.energy) * (1 - Math.exp(-drawDt * (headTargetEnergy > head.energy ? 12 : 4.4)));

        const directWakeDecay = Math.exp(-drawDt * 4.8);
        for (let i = 1; i < state.wake.length; i++) {
          const prevNode = state.wake[i - 1];
          const node = state.wake[i];
          const lagRate = 5.4 - i * 1.05;
          const follow = 1 - Math.exp(-drawDt * Math.max(1.8, lagRate));
          node.x += (prevNode.x - node.x) * follow;
          node.y += (prevNode.y - node.y) * follow;
          node.vx += (prevNode.vx * 0.86 - node.vx) * follow;
          node.vy += (prevNode.vy * 0.86 - node.vy) * follow;
          if (state.pointerStir <= 0.025) {
            node.energy *= directWakeDecay;
          } else {
            node.energy += (prevNode.energy * 0.84 - node.energy) * (1 - Math.exp(-drawDt * 3.6));
          }
          if (node.energy <= 0.008) node.energy = 0;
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
        if (Math.abs(state.pointerVelX) <= 0.002) state.pointerVelX = 0;
        if (Math.abs(state.pointerVelY) <= 0.002) state.pointerVelY = 0;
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
        const [nextW, nextH] = computeMistBufferSize(window.innerWidth, window.innerHeight);
        if (el.width !== nextW || el.height !== nextH) {
          el.width = nextW;
          el.height = nextH;
          state.width = nextW;
          state.height = nextH;
          if (ctxRef.current) {
            bufferCacheRef.current = createFluidBufferCache(ctxRef.current, nextW, nextH);
          }
        }
        renderFrame();
      }, RESIZE_DEBOUNCE_MS);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelScheduled();
        state.lastTickMs = 0;
        state.lastDrawMs = 0;
      } else {
        state.lastTickMs = 0;
        state.lastDrawMs = 0;
        renderFrame();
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

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus, { passive: true });
    window.addEventListener('blur', handleBlur, { passive: true });

    return () => {
      cancelScheduled();
      if (resizeTimer) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);

      // Release GPU/RAM backing stores immediately upon unmount or disable
      bufferCacheRef.current = null;
      ctxRef.current = null;
      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }
    };
  }, []);

  // Bind pointer listeners ONLY when pointerFollow is enabled (zero overhead when disabled)
  useEffect(() => {
    if (!pointerFollow) return;

    const state = stateRef.current;

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const nx = Math.max(0, Math.min(1, event.clientX / vw));
      const ny = Math.max(0, Math.min(1, event.clientY / vh));

      // On first pointer entry from rest, seed position close to cursor to avoid flying across screen
      if (state.pointerPresence < 0.02 && state.pointerTargetPresence === 0) {
        state.pointerX = nx;
        state.pointerY = ny;
        for (let i = 0; i < state.wake.length; i++) {
          state.wake[i].x = nx;
          state.wake[i].y = ny;
        }
      }

      state.pointerTargetX = nx;
      state.pointerTargetY = ny;
      state.pointerTargetPresence = 1;
      state.pointerStir = Math.min(1, state.pointerStir + 0.22);
      state.pointerBoostUntilMs = performance.now() + POINTER_BOOST_MS;
      scheduleRef.current(true);
    };

    const handlePointerLeave = () => {
      state.pointerTargetPresence = 0;
      state.pointerBoostUntilMs = performance.now() + POINTER_BOOST_MS;
      scheduleRef.current(true);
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
