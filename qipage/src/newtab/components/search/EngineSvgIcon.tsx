import { useId } from 'react';
import type { SearchEngine } from '../../../types';
import { ENGINE_METADATA, type EngineSvgData } from '../../lib/search-actions';

export interface EngineSvgIconProps {
  engine: SearchEngine;
  /** `'icon'` 用于选项卡、历史、结果卡与列表；`'hero'` 用于品牌景深舞台彩色渐变图标 */
  variant?: 'icon' | 'hero';
  /** 可选固定像素宽高；省略时由外层 CSS（如 GlassTabs `[&_svg]:size-4`）统一控制 */
  size?: number;
  className?: string;
  'aria-label'?: string;
}

/**
 * 基于 `ENGINE_METADATA` 的五引擎内联 SVG 渲染器。
 *
 * 为每个挂载实例生成唯一 `<linearGradient>` ID，避免同页多处渲染（选项卡、
 * 历史列表、下拉浮层、结果工作区）时发生 SVG 渐变 ID 冲突，同时完全兼容
 * Liquid Glass `dom-snapshot.ts` 的 Canvas2D SVG 采样链路。
 */
export function EngineSvgIcon({
  engine,
  variant = 'icon',
  size,
  className = '',
  'aria-label': ariaLabel
}: EngineSvgIconProps) {
  const rawId = useId();
  const meta = ENGINE_METADATA[engine];
  const svgData: EngineSvgData = variant === 'hero' && meta.heroIcon ? meta.heroIcon : meta.icon;
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradient = svgData.gradient;
  const uniqueGradientId = gradient ? `${gradient.id}-${uid}` : null;
  const originalGradientRef = gradient ? `url(#${gradient.id})` : null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={svgData.viewBox}
      width={size}
      height={size}
      fill="none"
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={className}
    >
      {gradient && uniqueGradientId && (
        <defs>
          <linearGradient
            id={uniqueGradientId}
            x1={gradient.x1}
            y1={gradient.y1}
            x2={gradient.x2}
            y2={gradient.y2}
          >
            {gradient.stops.map((stop, index) => (
              <stop key={`${stop.offset}-${index}`} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
      )}
      {svgData.paths.map((path, index) => {
        const resolvedFill =
          originalGradientRef && uniqueGradientId && path.fill === originalGradientRef
            ? `url(#${uniqueGradientId})`
            : path.fill;
        return <path key={index} d={path.d} fill={resolvedFill} />;
      })}
    </svg>
  );
}

export default EngineSvgIcon;
