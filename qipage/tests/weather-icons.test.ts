import { describe, it, expect } from 'vitest';
import {
  resolveBasmiliusIconName,
  getBasmiliusIconUrl,
  renderBasmiliusIconHtml
} from '../src/utils/weather-icons';

describe('weather-icons mapper', () => {
  it('resolves clear weather for day and night', () => {
    expect(resolveBasmiliusIconName('clear', true)).toBe('clear-day');
    expect(resolveBasmiliusIconName('clear', false)).toBe('clear-night');
    expect(resolveBasmiliusIconName('sunny', true)).toBe('clear-day');
    expect(resolveBasmiliusIconName('clear-night', false)).toBe('clear-night');
  });

  it('resolves cloudy and overcast conditions', () => {
    expect(resolveBasmiliusIconName('cloudy', true)).toBe('partly-cloudy-day');
    expect(resolveBasmiliusIconName('cloudy', false)).toBe('partly-cloudy-night');
    expect(resolveBasmiliusIconName('partlycloudy', true)).toBe('partly-cloudy-day');
    expect(resolveBasmiliusIconName('overcast', true)).toBe('cloudy');
  });

  it('resolves rain conditions', () => {
    expect(resolveBasmiliusIconName('rain', true)).toBe('partly-cloudy-day-rain');
    expect(resolveBasmiliusIconName('rain', false)).toBe('partly-cloudy-night-rain');
    expect(resolveBasmiliusIconName('pouring', true)).toBe('rain');
    expect(resolveBasmiliusIconName('raindrop', true)).toBe('raindrop');
    expect(resolveBasmiliusIconName('raindrops', true)).toBe('raindrops');
  });

  it('resolves snow, fog, and thunderstorms', () => {
    expect(resolveBasmiliusIconName('snow', true)).toBe('snow');
    expect(resolveBasmiliusIconName('fog', true)).toBe('fog-day');
    expect(resolveBasmiliusIconName('fog', false)).toBe('fog-night');
    expect(resolveBasmiliusIconName('thunderstorm', true)).toBe('thunderstorms-day');
    expect(resolveBasmiliusIconName('thunderstorm', false)).toBe('thunderstorms-night');
  });

  it('generates correct icon URLs', () => {
    expect(getBasmiliusIconUrl('clear', true, true)).toBe('/weather-icons/fill/svg/clear-day.svg');
    expect(getBasmiliusIconUrl('clear', true, false)).toBe('/weather-icons/fill/svg-static/clear-day.svg');
    expect(getBasmiliusIconUrl('rain', false, true)).toBe('/weather-icons/fill/svg/partly-cloudy-night-rain.svg');
  });

  it('renders correct HTML img tag', () => {
    const html = renderBasmiliusIconHtml('clear', true, true, 'test-icon', '晴朗');
    expect(html).toContain('src="/weather-icons/fill/svg/clear-day.svg"');
    expect(html).toContain('class="test-icon"');
    expect(html).toContain('alt="晴朗"');
  });
});
