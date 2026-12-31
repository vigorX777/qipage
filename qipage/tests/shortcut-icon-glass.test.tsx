import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ShortcutIconView } from '../src/newtab/components/shortcuts/ShortcutIconView';

describe('ShortcutIconView glass surface', () => {
  it('uses translucent frosted glass on light and dark mist backdrops', () => {
    const light = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        effectiveTheme="light"
        bgType="mist"
      />
    );
    const dark = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        effectiveTheme="dark"
        bgType="mist"
      />
    );
    expect(light).toContain('rgba(255, 255, 255, 0.36)');
    expect(light).toContain('blur(8px) saturate(1.7)');
    expect(dark).toContain('rgba(255, 255, 255, 0.08)');
    expect(dark).toContain('blur(8px) saturate(1.65)');
  });

  it('tightens glass opacity and blur on image wallpapers', () => {
    const lightWall = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        effectiveTheme="light"
        bgType="image"
      />
    );
    const darkWall = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        effectiveTheme="dark"
        bgType="image"
      />
    );
    expect(lightWall).toContain('rgba(255, 255, 255, 0.72)');
    expect(lightWall).toContain('blur(12px) saturate(1.4)');
    expect(darkWall).toContain('rgba(24, 32, 48, 0.48)');
    expect(darkWall).toContain('blur(12px) saturate(1.4)');
  });

  it('suspends backdrop-filter during drag and preserves custom bgColor overrides', () => {
    const dragging = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        effectiveTheme="light"
        bgType="mist"
        suspendBlur
      />
    );
    const customSolid = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        bgColor="#fef3c7"
        effectiveTheme="light"
        bgType="mist"
      />
    );
    const transparent = renderToStaticMarkup(
      <ShortcutIconView
        url="https://github.com"
        name="GitHub"
        bgColor="transparent"
        effectiveTheme="light"
        bgType="mist"
      />
    );
    expect(dragging).not.toContain('backdrop-filter');
    expect(customSolid).toContain('background-color:#fef3c7');
    expect(customSolid).not.toContain('backdrop-filter');
    expect(transparent).toContain('bg-transparent');
    expect(transparent).not.toContain('backdrop-filter');
  });
});
