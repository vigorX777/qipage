import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { BackgroundType, LibrarySelection } from '@/types';
import type { EffectiveTheme } from '../../types-ui';
import {
  resolveLibraryIconDataUrl,
  resolveShortcutIconDisplay,
  type ResolvedShortcutIconCandidate,
} from '../../lib/shortcut-helpers';

export interface ShortcutIconViewProps {
  url: string;
  name: string;
  customIcon?: string | null;
  libraryIcon?: LibrarySelection;
  bgColor?: string;
  effectiveTheme: EffectiveTheme;
  bgType?: BackgroundType;
  suspendBlur?: boolean;
  /** 图标底座尺寸（px），默认 52 */
  size?: number;
  /** 图标圆角百分比（0..50），默认 33 */
  radiusPercent?: number;
  /** 是否开启悬浮微棱高光与内部品牌图标悬停放大（配合父级 group/tile） */
  interactive?: boolean;
  className?: string;
}

const libraryHydrationCache = new Map<string, string>();

function libraryKey(selection?: LibrarySelection): string {
  if (!selection) return '';
  return `${selection.collection}:${selection.name}:${selection.color ?? ''}`;
}

export function ShortcutIconView({
  url,
  name,
  customIcon,
  libraryIcon,
  bgColor,
  effectiveTheme,
  bgType = 'mist',
  suspendBlur = false,
  size = 52,
  radiusPercent = 33,
  interactive = false,
  className = '',
}: ShortcutIconViewProps) {
  const faviconSize = Math.max(64, Math.min(256, Math.round(size * 2)));
  const plan = useMemo(
    () =>
      resolveShortcutIconDisplay(
        { url, name, customIcon, libraryIcon, bgColor },
        { faviconSize },
      ),
    [url, name, customIcon, libraryIcon, bgColor, faviconSize],
  );

  const libCacheKey = libraryKey(plan.needsLibraryHydration ? plan.libraryIcon : undefined);
  const [hydratedSrc, setHydratedSrc] = useState<string | null>(() =>
    libCacheKey ? libraryHydrationCache.get(libCacheKey) ?? null : null,
  );

  useEffect(() => {
    if (!plan.needsLibraryHydration || !plan.libraryIcon || !libCacheKey) {
      setHydratedSrc(null);
      return;
    }
    const cached = libraryHydrationCache.get(libCacheKey);
    if (cached) {
      setHydratedSrc(cached);
      return;
    }
    let cancelled = false;
    void resolveLibraryIconDataUrl(plan.libraryIcon).then((dataUrl) => {
      if (cancelled || !dataUrl) return;
      libraryHydrationCache.set(libCacheKey, dataUrl);
      setHydratedSrc(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [plan.needsLibraryHydration, plan.libraryIcon, libCacheKey]);

  const candidates = useMemo<ResolvedShortcutIconCandidate[]>(() => {
    if (!hydratedSrc) return plan.candidates;
    const hydrated: ResolvedShortcutIconCandidate = {
      kind: 'library',
      src: hydratedSrc,
      invertOnDark: false,
      glassSkip: false,
    };
    return [hydrated, ...plan.candidates.filter((item) => item.src !== hydratedSrc)];
  }, [hydratedSrc, plan.candidates]);

  const candidateSignature = useMemo(
    () => candidates.map((item) => `${item.kind}:${item.src}`).join('|'),
    [candidates],
  );

  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidateSignature]);

  const activeCandidate = candidates[candidateIndex] ?? null;
  const tileRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || plan.isTransparentBg || !tileRef.current) return;
    const rect = tileRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(8, Math.min(92, ((event.clientX - rect.left) / rect.width) * 100));
    tileRef.current.style.setProperty('--tile-specular-x', `${pct.toFixed(1)}%`);
  };

  const handlePointerLeave = () => {
    if (!interactive || !tileRef.current) return;
    tileRef.current.style.setProperty('--tile-specular-x', '18%');
  };

  const shouldInvert = effectiveTheme === 'dark' && Boolean(activeCandidate?.invertOnDark);

  const scaleClasses = useMemo(() => {
    if (plan.scaleRule.variant === 'compact') {
      return interactive ? 'scale-[0.9] group-hover/tile:scale-[0.945]' : 'scale-[0.9]';
    }
    if (plan.scaleRule.variant === 'expanded') {
      return interactive ? 'scale-[1.04] group-hover/tile:scale-[1.092]' : 'scale-[1.04]';
    }
    return interactive ? 'scale-100 group-hover/tile:scale-[1.05]' : 'scale-100';
  }, [plan.scaleRule.variant, interactive]);

  const isImageBackdrop = bgType === 'image';

  const boxStyle = useMemo<CSSProperties>(() => {
    const base: CSSProperties = {
      width: size,
      height: size,
      borderRadius: `${radiusPercent}%`,
    };
    if (plan.isTransparentBg) {
      return base;
    }
    if (plan.hasCustomSolidBg && plan.bgColorValue) {
      return {
        ...base,
        backgroundColor: plan.bgColorValue,
      };
    }
    const isDark = effectiveTheme === 'dark';
    const reflection = isDark
      ? isImageBackdrop
        ? 'rgba(255, 255, 255, 0.20)'
        : 'rgba(255, 255, 255, 0.28)'
      : isImageBackdrop
        ? 'rgba(255, 255, 255, 0.86)'
        : 'rgba(255, 255, 255, 0.78)';
    const sheen = isDark
      ? isImageBackdrop
        ? 'linear-gradient(160deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.03) 52%, rgba(255, 255, 255, 0.08) 100%)'
        : 'linear-gradient(155deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.04) 44%, rgba(255, 255, 255, 0.02) 68%, rgba(255, 255, 255, 0.12) 100%)'
      : isImageBackdrop
        ? 'linear-gradient(160deg, rgba(255, 255, 255, 0.52) 0%, rgba(255, 255, 255, 0.08) 52%, rgba(255, 255, 255, 0.24) 100%)'
        : 'linear-gradient(155deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.10) 46%, rgba(255, 255, 255, 0.04) 70%, rgba(255, 255, 255, 0.38) 100%)';
    const surface = isDark
      ? isImageBackdrop
        ? 'rgba(24, 32, 48, 0.48)'
        : 'rgba(255, 255, 255, 0.08)'
      : isImageBackdrop
        ? 'rgba(255, 255, 255, 0.72)'
        : 'rgba(255, 255, 255, 0.36)';
    const backdrop = suspendBlur
      ? undefined
      : isImageBackdrop
        ? 'blur(12px) saturate(1.4)'
        : isDark
          ? 'blur(8px) saturate(1.65)'
          : 'blur(8px) saturate(1.7)';
    return {
      ...base,
      ['--tile-specular-x' as string]: '18%',
      backgroundImage: `radial-gradient(ellipse 80% 52% at var(--tile-specular-x, 18%) 0%, ${reflection}, transparent 72%), ${sheen}`,
      backgroundColor: surface,
      backdropFilter: backdrop,
      WebkitBackdropFilter: backdrop,
    };
  }, [size, radiusPercent, plan.isTransparentBg, plan.hasCustomSolidBg, plan.bgColorValue, effectiveTheme, isImageBackdrop, suspendBlur]);

  const boxSurfaceClass = plan.isTransparentBg
    ? 'border border-transparent bg-transparent shadow-none'
    : plan.hasCustomSolidBg
      ? 'border border-black/[0.06] shadow-[0_2px_8px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.42)] dark:border-white/[0.12] dark:shadow-[0_4px_12px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.12)]'
      : isImageBackdrop
        ? 'border border-white/[0.82] shadow-[0_4px_14px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(15,23,42,0.05)] dark:border-white/[0.22] dark:shadow-[0_4px_14px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.24),inset_0_-1px_1px_rgba(255,255,255,0.08)]'
        : 'border border-white/[0.78] shadow-[0_4px_14px_rgba(15,23,42,0.065),0_1px_2px_rgba(15,23,42,0.04),inset_0_1.2px_0_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(15,23,42,0.06)] dark:border-white/[0.24] dark:shadow-[0_4px_14px_rgba(0,0,0,0.24),inset_0_1px_0.5px_rgba(255,255,255,0.34),inset_0_-1px_1px_rgba(255,255,255,0.10)]';

  const interactiveBoxClass = interactive
    ? plan.isTransparentBg
      ? 'qipage-shortcut-tile'
      : plan.hasCustomSolidBg
        ? 'qipage-shortcut-tile group-hover/tile:border-black/[0.11] group-hover/tile:shadow-[0_6px_16px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.48)] dark:group-hover/tile:border-white/[0.22] dark:group-hover/tile:shadow-[0_8px_20px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.22)]'
        : 'qipage-shortcut-tile group-hover/tile:border-white group-hover/tile:shadow-[0_8px_20px_rgba(15,23,42,0.10),inset_0_1.2px_0_rgba(255,255,255,1),inset_0_-1px_1px_rgba(15,23,42,0.07)] dark:group-hover/tile:border-white/[0.34] dark:group-hover/tile:shadow-[0_8px_22px_rgba(0,0,0,0.34),inset_0_1px_0.5px_rgba(255,255,255,0.42),inset_0_-1px_1px_rgba(255,255,255,0.14)]'
    : '';

  const imgSizeClass = plan.isTransparentBg ? 'h-[82%] w-[82%]' : 'h-[62%] w-[62%]';

  return (
    <div
      ref={tileRef}
      style={boxStyle}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden select-none ${boxSurfaceClass} ${interactiveBoxClass} ${className}`}
    >
      {activeCandidate ? (
        <img
          key={`${activeCandidate.kind}:${activeCandidate.src}`}
          src={activeCandidate.src}
          alt=""
          draggable={false}
          decoding="sync"
          data-glass-skip={activeCandidate.glassSkip ? '' : undefined}
          onError={() => {
            setCandidateIndex((prev) => prev + 1);
          }}
          style={shouldInvert ? { filter: 'invert(1) brightness(1.08)' } : undefined}
          className={`pointer-events-none object-contain transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${imgSizeClass} ${scaleClasses}`}
        />
      ) : (
        <span
          aria-hidden="true"
          style={{
            backgroundColor: plan.hasCustomSolidBg ? 'transparent' : plan.fallbackColor,
            fontSize: `${Math.max(14, Math.round(size * 0.42))}px`,
          }}
          className={`flex size-full items-center justify-center font-semibold tracking-tight transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            plan.hasCustomSolidBg
              ? 'text-neutral-800 dark:text-white'
              : 'text-white'
          } ${interactive ? 'group-hover/tile:scale-[1.05]' : ''}`}
        >
          {plan.fallbackLetter}
        </span>
      )}
    </div>
  );
}

export default ShortcutIconView;
