import { describe, it, expect } from 'vitest';
import { catalogDataUrl, matchesIcon, type CatalogIcon } from '../src/utils/icon-catalog';
const icon: CatalogIcon = { name: 'house-duotone', width: 24, height: 24, style: 'duotone', body: '<path fill="currentColor" opacity=".2" d="M0 0h24v24H0z"/><path fill="#ff0000" stroke="none" d="M0 0h12v12H0z"/>' };
function svg(url: string) { return atob(url.split(',')[1]); }
describe('offline icon rendering', () => {
  it('preserves original multicolor and duotone opacity', () => {
    const result = svg(catalogDataUrl(icon));
    expect(result).toContain('#ff0000'); expect(result).toContain('opacity=".2"'); expect(result).toContain('stroke="none"');
  });
  it('applies custom color to all drawable fills while preserving empty strokes', () => {
    const result = svg(catalogDataUrl(icon, '#22c55e'));
    expect(result).not.toContain('#ff0000'); expect(result).toContain('fill="#22c55e"'); expect(result).toContain('stroke="none"');
  });
  it('matches Chinese and multiple English terms without changing style', () => {
    expect(matchesIcon(icon, '主页')).toBe(true); expect(matchesIcon(icon, 'house duo')).toBe(true); expect(matchesIcon(icon, '邮件')).toBe(false);
  });
});
